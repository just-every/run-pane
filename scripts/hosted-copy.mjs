#!/usr/bin/env node
// Works on the SQL files that `wrangler d1 export` writes. It reads and writes
// files only and never contacts a provider.
import { createHash } from 'node:crypto';
import { open, readdir, readFile } from 'node:fs/promises';

const usage = `Usage:
  node scripts/hosted-copy.mjs prepare COPY.sql RESTORE.sql   write a file D1 accepts, with the same rows
      --replace   the file first deletes those tables where it is loaded: only for a new, still unused installation
  node scripts/hosted-copy.mjs compare COPY.sql OTHER.sql     compare every row of two copies; exit 1 when they differ`;
// D1 refuses a statement over 100,000 bytes. A site version or a kept original
// of a moved website is often longer, so its text travels in pieces.
const limit = 90000, piece = 30000;
const name = value => `"${value.replaceAll('"', '""')}"`;
const literal = value => value === null ? 'NULL'
 : value instanceof Uint8Array ? `X'${Buffer.from(value).toString('hex')}'`
 : typeof value === 'string' ? `'${value.replaceAll("'", "''")}'`
 // Whole numbers are read as bigint, so a number here is a stored fraction and stays one.
 : typeof value === 'bigint' ? String(value) : Number.isFinite(value) ? value.toExponential() : fail('A row holds a number that SQL cannot carry.');
function fail(message) { throw new Error(message); }

async function load(path) {
 const { DatabaseSync } = await import('node:sqlite');
 // Rows arrive before the rows they point to; load() checks the references once all are in.
 const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
 try { db.exec(await readFile(path, 'utf8')); }
 catch (error) { throw new Error(`${path} is not a complete copy: ${error.message}`); }
 if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' || db.prepare('PRAGMA foreign_key_check').all().length) fail(`${path} is damaged: its rows do not fit together.`);
 const schema = db.prepare("SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY rowid").all();
 const tables = schema.filter(item => item.type === 'table').map(item => {
  const columns = db.prepare(`PRAGMA table_xinfo(${name(item.name)})`).all().filter(column => column.hidden === 0).map(column => column.name);
  return { ...item, columns, rows: () => { const all = db.prepare(`SELECT ${columns.map(name).join(',')} FROM ${name(item.name)}`); all.setReadBigInts(true); return all.iterate(); } };
 });
 if (!tables.some(table => table.name === 'pane_state')) fail(`${path} is not a copy of a Pane database.`);
 const counters = db.prepare("SELECT 1 FROM sqlite_master WHERE name='sqlite_sequence'").get() ? db.prepare('SELECT name,seq FROM sqlite_sequence').all() : [];
 return { schema, tables, counters };
}

/** An export that broke off is still valid SQL. It then lacks tables, or the indexes and rules that come last. */
async function whole(path, copy) {
 const { DatabaseSync } = await import('node:sqlite');
 const folder = new URL('../migrations/core/', import.meta.url), files = (await readdir(folder)).filter(file => file.endsWith('.sql')).sort();
 const ledger = copy.tables.find(table => table.name === 'd1_migrations'), recorded = ledger ? Array.from(ledger.rows(), row => row.name) : [];
 if (!recorded.length) fail(`${path} is not whole: it has no record of its migrations. Export again.`);
 const unknown = recorded.filter(file => !files.includes(file));
 if (unknown.length) fail(`${path} was made by another release: this checkout has no ${unknown.join(', ')}. Use the commit that made it.`);
 const fresh = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
 for (const file of files.filter(file => recorded.includes(file))) fresh.exec(await readFile(new URL(file, folder), 'utf8'));
 const held = new Set(copy.schema.map(item => item.name));
 const missing = fresh.prepare("SELECT name FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'").all().map(item => item.name).filter(item => !held.has(item));
 if (missing.length) fail(`${path} is not whole: ${missing.length} tables, indexes or rules of this release are missing, such as ${missing.slice(0, 3).join(', ')}. The export broke off. Export again.`);
}

async function prepare(from, to, replace) {
 const copy = await load(from);
 await whole(from, copy);
 const file = await open(to, 'wx', 0o600);
 const write = statement => file.write(statement + ';\n');
 let rows = 0, split = 0;
 try {
  await write('PRAGMA defer_foreign_keys=TRUE');
  // Views first and tables in reverse, so nothing that is dropped is still used by something that stays.
  if (replace) for (const item of [...copy.schema.filter(item => item.type === 'view').reverse(), ...copy.tables.toReversed()]) await write(`DROP ${item.type.toUpperCase()} IF EXISTS ${name(item.name)}`);
  await write('CREATE TABLE pane_restore_pieces(value INTEGER NOT NULL,part INTEGER NOT NULL,text TEXT NOT NULL,PRIMARY KEY(value,part))');
  // Indexes before rows: some rows point to a pair of columns that only an index makes unique.
  for (const item of [...copy.tables, ...copy.schema.filter(item => item.type === 'index')]) await write(item.sql);
  for (const table of copy.tables) {
   const insert = `INSERT INTO ${name(table.name)}(${table.columns.map(name).join(',')}) `;
   for (const row of table.rows()) {
    rows++;
    const values = table.columns.map(column => literal(row[column]));
    if (Buffer.byteLength(insert + values.join()) < limit) { await write(`${insert}VALUES(${values.join()})`); continue; }
    split++;
    for (const [index, column] of table.columns.entries()) {
     const value = row[column];
     if (Buffer.byteLength(values[index]) < 1000) continue;
     if (typeof value !== 'string') fail(`${table.name} holds a value that cannot be split.`);
     const characters = Array.from(value), id = `${split * 1000 + index}`;
     for (let start = 0; start < characters.length; start += piece / 2) await write(`INSERT INTO pane_restore_pieces VALUES(${id},${start},${literal(characters.slice(start, start + piece / 2).join(''))})`);
     values[index] = `(SELECT group_concat(text,'') FROM (SELECT text FROM pane_restore_pieces WHERE value=${id} ORDER BY part))`;
    }
    await write(`${insert}SELECT ${values.join()}`);
   }
  }
  await write('DROP TABLE pane_restore_pieces');
  if (copy.counters.length) await write('DELETE FROM sqlite_sequence');
  for (const counter of copy.counters) await write(`INSERT INTO sqlite_sequence(name,seq) VALUES(${literal(counter.name)},${counter.seq})`);
  // Last, so that no rule of the running site acts on rows that are only being put back.
  for (const item of copy.schema.filter(item => !['table', 'index'].includes(item.type))) await write(item.sql);
 } finally { await file.close(); }
 await same(from, to);
 return { restore: to, tables: copy.tables.length, rows, splitRows: split, ...(replace ? { replaces: true } : {}) };
}

const digest = table => {
 const lines = [];
 for (const row of table.rows()) lines.push(createHash('sha256').update(table.columns.map(column => literal(row[column])).join()).digest('hex'));
 return { rows: lines.length, hash: createHash('sha256').update(lines.sort().join()).digest('hex') };
};
async function differences(first, second) {
 const [a, b] = [await load(first), await load(second)], left = new Map(a.tables.map(table => [table.name, table])), right = new Map(b.tables.map(table => [table.name, table]));
 const found = [];
 let rows = 0;
 for (const table of new Set([...left.keys(), ...right.keys()])) {
  const one = left.has(table) ? digest(left.get(table)) : null, two = right.has(table) ? digest(right.get(table)) : null;
  rows += one?.rows ?? 0;
  if (one?.hash !== two?.hash) found.push({ table, [first]: one?.rows ?? 'missing', [second]: two?.rows ?? 'missing' });
 }
 const rules = copy => copy.schema.filter(item => item.type !== 'table').map(item => item.sql).sort().join('\n');
 if (rules(a) !== rules(b)) found.push({ table: 'indexes and triggers' });
 return { rows, tables: left.size, found };
}
async function same(first, second) {
 const result = await differences(first, second);
 if (result.found.length) fail(`${second} does not hold the same as ${first}: ${result.found.map(item => item.table).join(', ')}.`);
}

const replace = process.argv.includes('--replace'), [command, first, second, ...rest] = process.argv.slice(2).filter(argument => argument !== '--replace');
try {
 if (!['prepare', 'compare'].includes(command) || !first || !second || rest.length || replace && command !== 'prepare') { console.error(usage); process.exitCode = 2; }
 else if (command === 'prepare') console.log(JSON.stringify(await prepare(first, second, replace)));
 else {
  const { found, ...counted } = await differences(first, second);
  console.log(JSON.stringify({ same: !found.length, ...counted, ...(found.length ? { different: found } : {}) }, null, 1));
  if (found.length) process.exitCode = 1;
 }
} catch (error) { console.error(error.message); process.exitCode = 1; }

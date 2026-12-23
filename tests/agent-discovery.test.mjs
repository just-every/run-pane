import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import {promisify} from 'node:util'
import {validateAgentSurface} from '@runeditrun/rer/internal/modules/agent-door/conformance/surface.mjs'

const read = path => readFile(path, 'utf8')
// The root declares the shared Business door. The token helper keeps its own inventory.
const door = JSON.parse(await read('agent-surface.json'))
const doorChecks = validateAgentSurface(door,{contract:await read('CONTRACT.md')}).points
assert.ok(doorChecks.length && doorChecks.every(check => check.ok), doorChecks.filter(check => !check.ok).map(check => check.id).join(', '))
for (const {scope} of door.tools) assert.ok((await read('docs/AGENT.md')).includes('`' + scope + '`'), scope)
const surface = JSON.parse(await read('docs/agent-surface.json'))
const {tools, transport, journey} = surface
const {points:checks} = validateAgentSurface(surface,{contract:await read('CONTRACT.md')})
assert.ok(checks.length && checks.every(check => check.ok), checks.filter(check => !check.ok).map(check => check.id).join(', '))
assert.equal(surface.seed, 'pane')
assert.deepEqual(surface.capabilities, ['tools','policy','pause','audit','idempotency'])
assert.equal(transport.kind, 'HTTP')
assert.deepEqual(transport.argv, ['node','scripts/pane.mjs'])
assert.deepEqual(transport.help, [...transport.argv,'--help'])
assert.deepEqual(transport.options, ['--origin','URL','--token-file','FILE'])
const docs = await read(transport.docs)
assert.ok(docs.includes(transport.help.join(' ')))
const exec = promisify(execFile)
const output = await exec(transport.argv[0],[...transport.argv.slice(1),'--surface'])
assert.deepEqual(JSON.parse(output.stdout),surface)
assert.equal(output.stderr,'')
const {stdout:help} = await exec(transport.help[0], transport.help.slice(1))
const tokenCommands = new Set(tools.map(tool => tool.command))
assert.equal(tokenCommands.size, 32)
assert.equal(tools.length, 41)
assert.equal(journey.length, 44)
assert.deepEqual(surface.nativeOnly, ['ai-history','ai-propose','ai-decide','ai-undo','import-crawl-challenge','import-crawl','erase'])
const commands = [...tokenCommands, ...surface.nativeOnly]
assert.equal(new Set(commands).size, commands.length)
assert.ok(help.includes('--surface') && help.includes('docs/agent-surface.json'))
const postTools = tools.filter(t => t.grant === 'post')
assert.deepEqual(postTools.filter(t => t.scope === 'posts:write').map(t => t.command),
  ['status','posts','post-save','post-submit'])
assert.deepEqual(postTools.filter(t => t.scope === 'posts:schedule').map(t => t.command),
  ['date-copy','date','dates','verify','cancel-date'])
for (const tool of postTools) {
  if (tool.scope === 'posts:schedule') assert.deepEqual(tool.requires,['posts:write'])
  assert.deepEqual(tool.targetScopes,['blog:ID'])
  assert.ok(docs.includes('garden_post ' + tool.command),tool.name)
}
assert.deepEqual(commands.sort(), help.match(/^Commands: (.+)$/m)[1].split(' ').sort())
assert.equal(new Set(tools.map(t => t.grant + '/' + t.command)).size, tools.length)
for (const tool of tools) {
  assert.ok(help.includes(tool.scope) && docs.includes(tool.scope), tool.name)
  assert.ok(help.split('\n').some(line => line.trimStart().split(/\s+/)[0] === tool.command), tool.name)
  assert.equal(tool.readOnly, tool.method === 'GET' || tool.command === 'import-plan', tool.name)
  assert.ok(tool.effect && tool.review && typeof tool.usage === 'string', tool.name)
  assert.equal(tool.review.includes('exit 2'), ['schedule','date','publish','rollback'].includes(tool.command))
}
const discovery = JSON.stringify(surface) + help + docs
assert.ok(!/Bearer [\w-]{43}|\b[A-Za-z0-9_-]{43}\b|set-cookie:|RER_OPEN /i.test(discovery), 'Check discovery for credentials')

// Compare the complete existing grants with the repaired bundle, including effects and limits.
// Preview, reply and send-again are new. Inquiries and triage say more, and a publisher can read earlier copy
// and be granted new pages. Inquiries can be searched, and a WordPress move takes more files and brings
// past inquiries. Both status reads also say whether the forms take messages. Old pictures and PDFs have
// two tools of their own since 0.1.28. The two for people who said stop are new. Nothing else moved since 0.1.19.
const released = tools.filter(t => !['import-files','import-place-files','stops','stops-take'].includes(t.command))
const knownTools = released.filter(t => !['preview','reply','send-again'].includes(t.command))
function withChanges(previousTools) {
  const current = name => tools.find(t => t.name === name)
  const {usage,effect,optionalScopes} = current('pane.publisher.pages')
  const says = name => ({usage:current(name).usage,effect:current(name).effect})
  const changed = {
    'pane.integration.inquiries':says('pane.integration.inquiries'),
    'pane.integration.import_plan':{usage:current('pane.integration.import_plan').usage},
    'pane.integration.import_apply':says('pane.integration.import_apply'),
    'pane.integration.import_undo':{effect:current('pane.integration.import_undo').effect},
    'pane.integration.triage':{effect:current('pane.integration.triage').effect},
    'pane.publisher.pages':{usage,effect,optionalScopes},
    'pane.publisher.prepare':{optionalScopes:['site:upkeep','site:media','site:forms','site:pages','site:measure']},
    'pane.publisher.status':{effect:current('pane.publisher.status').effect},
    'pane.integration.status':{effect:current('pane.integration.status').effect},
  }
  return previousTools.map(t => ({...t,...changed[t.name]}))
}
export async function checkPrevious(cwd) {
  await assert.rejects(read(cwd + '/agent-surface.json'), {code:'ENOENT'})
  const previous = JSON.parse(await read(cwd + '/docs/agent-surface.json'))
  const offline = await exec(transport.argv[0],[...transport.argv.slice(1),'--surface'],{cwd})
  assert.deepEqual(JSON.parse(offline.stdout),previous)
  assert.deepEqual(knownTools.filter(t => t.grant !== 'post'),withChanges(previous.tools))
  assert.deepEqual(previous.nativeOnly,['posts','post-save','post-submit',...surface.nativeOnly])
}
/** 0.1.24, 0.1.25 and 0.1.26 had every helper tool of this version but the two for old files. */
export async function checkReleased(cwd) {
  const previous = JSON.parse((await exec(transport.argv[0],[...transport.argv.slice(1),'--surface'],{cwd})).stdout)
  assert.deepEqual(released,withChanges(previous.tools))
  assert.deepEqual(previous.nativeOnly,surface.nativeOnly)
}
export {surface,help,discovery,postTools,knownTools,withChanges}

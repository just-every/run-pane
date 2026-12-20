import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {readFile} from 'node:fs/promises'
import {promisify} from 'node:util'
import {validateAgentSurface} from '@runeditrun/rer/internal/modules/agent-door/conformance/surface.mjs'

const read = path => readFile(path, 'utf8')
const surface = JSON.parse(await read('docs/agent-surface.json'))
const {tools, transport, journey} = surface
const {points:checks} = validateAgentSurface(surface,{contract:await read('CONTRACT.md')})
assert.ok(checks.length && checks.every(check => check.ok), checks.filter(check => !check.ok).map(check => check.id).join(', '))
assert.equal(surface.seed, 'pane')
assert.deepEqual(surface.capabilities, ['tools','policy','pause','audit','idempotency'])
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
const commands = [...new Set(tools.map(tool => tool.command)), ...surface.nativeOnly]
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

export {surface,help,discovery}

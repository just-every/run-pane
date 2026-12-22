// From a built bundle, pass the root of the built 0.1.27, 0.1.26, 0.1.25, 0.1.24 or 0.1.19 archive (or 0.1.18 before discovery).
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {copyFile, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {dirname, join, resolve} from 'node:path'
import {promisify} from 'node:util'
import {surface,help,discovery,checkPrevious,checkReleased} from './agent-discovery.test.mjs'
import {migrate, runtime, settings} from './runtime.mjs'

const previous = process.argv[2]
assert.ok(previous, 'Supply the built 0.1.27, 0.1.26, 0.1.25 or 0.1.24, repaired 0.1.19 or 0.1.18 archive root')
const read = path => readFile(path, 'utf8')
const version = JSON.parse(await read(join(previous, 'package.json'))).version
// The first migration that release did not have.
const switched = {'0.1.27':'0061','0.1.26':'0060','0.1.25':'0060','0.1.24':'0052'}[version] ?? '0048'
if (['0.1.24','0.1.25','0.1.26','0.1.27'].includes(version)) {
  await checkReleased(previous)
} else if (version === '0.1.19') {
  await checkPrevious(previous)
} else {
  assert.equal(version, '0.1.18')
  await assert.rejects(read(join(previous, 'agent-surface.json')), {code:'ENOENT'})
  await assert.rejects(read(join(previous, 'docs/agent-surface.json')), {code:'ENOENT'})
}
const {tools, transport, journey} = surface
const exec = promisify(execFile)
console.log(version + ' baseline. Pinned surface, contract, docs and complete helper vocabulary checked.')

// Forward unchanged requests to the actual built Worker. Record only routing metadata.
const installation = await mkdtemp(join(tmpdir(), 'pane-surface-'))
const client = join(installation,'manager')
let app, cookie, now = Date.parse('2032-12-07T23:59:00Z')
const calls = []
const server = createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const {host, ...headers} = req.headers
  const response = await app.request(origin + req.url, {method:req.method, headers, body:Buffer.concat(chunks).toString() || undefined})
  calls.push([req.method, new URL(req.url, origin).pathname, response.status])
  res.writeHead(response.status).end(Buffer.from(await response.arrayBuffer()))
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
async function open(root = '.') {
  await app?.mf.dispose()
  app = await runtime({server:join(root,'dist/server'), installation, isolatedLive:true, now:() => now, bindings:{AUTH_ORIGIN:origin}})
}
const post = (path, body, headers = {}) => app.request(origin + path, {
  method:'POST', headers:{Origin:origin,'Content-Type':'application/json',...headers}, body:JSON.stringify(body),
})
async function owner(path, input) {
  const url = '/api/pane/' + path
  const response = input ? await post(url, input, {Cookie:cookie}) : await app.request(origin + url, {headers:{Cookie:cookie}})
  assert.equal(response.status, 200, path)
  return response.json()
}
const secrets = []
async function save(name, grant) {
  assert.ok(grant.token && !discovery.includes(grant.token))
  secrets.push(grant.token)
  await writeFile(join(installation,name), grant.token, {mode:0o600})
}
const find = (scope, command) => {
  const tool = tools.find(t => t.scope === scope && t.command === command)
  assert.ok(tool, command + ' requires ' + scope)
  return tool
}
async function invoke(tool, file, args = {}, status = 200, cwd = client) {
  const flags = Object.entries(args).flatMap(([key,value]) => {
    assert.ok(tool.usage.includes('--' + key), tool.name + ' ' + key)
    return ['--' + key, String(value)]
  })
  const [program,...argv] = transport.argv
  const options = transport.options.map(value => ({URL:origin, FILE:join(installation,file)})[value] ?? value)
  const result = await exec(program, [...argv,tool.command,...options,...flags], {cwd}).catch(error => error)
  assert.ok(!secrets.some(s => result.stdout.includes(s) || result.stderr.includes(s)), 'Credential in CLI output')
  assert.deepEqual(calls.splice(0), [[tool.method, tool.path, status]], tool.name)
  assert.equal(result.code ?? 0, status === 202 ? 2 : status >= 400 ? 1 : 0, tool.name)
  return JSON.parse(result.stdout)
}
async function visit(convert) {
  const html = await (await app.request(origin + '/site/services?utm_campaign=Spring%20Fair')).text()
  const headers = {'X-Pane-Render':html.match(/data-render="([^"]+)"/)[1]}
  assert.equal((await post('/site/visit', {path:'services'}, headers)).status, 204)
  if (convert) assert.equal((await post('/site/visit/goal', {path:'services',goal:'parts-guide'}, headers)).status, 204)
}
try {
  // The manager gets just the declared helper, inventory and guide. No app sources or install.
  for (const path of ['docs/agent-surface.json',transport.argv[1],transport.docs]) {
    await mkdir(join(client,dirname(path)),{recursive:true})
    await copyFile(path,join(client,path))
  }
  assert.equal((await exec(transport.help[0],transport.help.slice(1),{cwd:client})).stdout,help)
  const offline = await exec(transport.argv[0],[...transport.argv.slice(1),'--surface'],{cwd:client,env:{PATH:process.env.PATH}})
  assert.deepEqual(JSON.parse(offline.stdout),surface)
  await open(previous)
  await migrate(app.db, name => name < switched)
  const bootstrap = await post('/auth/bootstrap', {token:settings.SETUP_TOKEN,displayName:'Synthetic owner'})
  cookie = bootstrap.headers.get('set-cookie').split(';')[0]
  secrets.push(cookie)
  const site = JSON.parse(await read('fixtures/static-site.json'))
  site.blogs = [{id:'news',title:'Studio news'}]
  site.goals = [{name:'Parts guide', type:'outbound', page:'services', target:'parts.example.org'}]
  site.analyticsCampaigns = ['Spring Fair']
  const {id:live} = await owner('prepare', {site})
  await owner('publish', {revision:live})
  const {people,generation} = await owner('publishers')
  const publisher = {name:'Copy editor',operatorId:people.find(p => p.role === 'owner').id,policy:'review',generation,days:30}
  await save('publisher', await owner('publishers/create', publisher))
  const integrationScopes = new Set(tools.filter(t => t.grant === 'integration').map(t => t.scope))
  const added = 'inquiries:reply', sends = 'inquiries:send'
  for (const scope of integrationScopes) {
    if (![added,sends].includes(scope)) await save(scope, await owner('tokens/create', {name:'Synthetic ' + scope, scopes:[scope], days:30}))
  }
  await visit(true)
  now = Date.parse('2032-12-08T00:01:00Z')
  await visit(false)
  await migrate(app.db, name => name >= switched)
  await open()
  for (const scope of [added,sends]) await save(scope, await owner('tokens/create', {name:'Synthetic ' + scope, scopes:[scope], days:30}))

  // Exercise every declared CLI spelling and HTTP mapping without a valid grant.
  const input = join(installation,'edit.json')
  await writeFile(input, JSON.stringify({pages:[{slug:'home',title:'Open late on Fridays'}]}))
  await writeFile(join(installation,'invalid'), 'invalid', {mode:0o600})
  for (const tool of tools) {
    const args = {...journey.find(step => step.tool === tool.name).args}
    if (args.input) args.input = input
    // Refusal probes have no prior results. Use placeholders for referenced flags.
    for (const [key,value] of Object.entries(args)) {
      if (value.$from) args[key] = key === 'version' ? 1 : 'missing'
    }
    await invoke(tool, 'invalid', args, 401)
  }
  // These three native commands now also accept separate, blog-scoped post grants.
  // All grants issued before the switch must still be refused on those paths.
  for (const file of ['publisher', ...integrationScopes]) {
    for (const command of ['posts','post-save','post-submit']) {
      await invoke(find('posts:write',command),file,command === 'posts' ? {} : {input},403)
    }
  }
  // A route in the person's helper is not permission to use it with a token.
  await save('post', await owner('publishers/create', {...publisher,name:'Writer',postBlog:'news',schedule:true}))
  assert.equal((await invoke(find('posts:write','posts'),'post')).blog.id,'news')
  for (const file of ['imports:write','publisher','post']) {
    for (const command of surface.nativeOnly) {
      const result = await exec(transport.argv[0], [...transport.argv.slice(1),command,
        '--origin',origin,'--token-file',join(installation,file)], {cwd:client}).catch(error => error)
      assert.equal(result.code,1,command)
      assert.deepEqual(calls.splice(0).map(call => call[2]),[403],command)
    }
  }
  const pub = command => find('site:publish',command)
  const status = (cwd = client) => invoke(pub('status'),'publisher',{},200,cwd)
  const initial = await status()
  assert.equal(initial.publishing.policy, 'review')
  assert.deepEqual(initial.publishing.commands.sort(), tools.filter(t => t.scope === 'site:publish' && t.command !== 'status').map(t => t.command).sort())
  assert.equal((await invoke(find('status:read','status'),'status:read')).publishing, undefined)
  assert.equal((await invoke(find('pages:read','pages'),'pages:read')).revision,live)
  assert.equal((await invoke(find('collections:read','collections'),'collections:read')).base,live)
  const plan = await invoke(find('imports:write','import-plan'),'imports:write',{input:resolve('fixtures/static-site.json')})
  assert.ok(plan.fingerprint)
  const extras = {media:true,forms:true,upkeep:true,pages:true,rollback:true,schedule:true,dates:['post:*','item:*:*']}
  await save('extended', await owner('publishers/create', {...publisher,...extras,name:'Calendar'}))
  const {publishing} = await invoke(pub('status'),'extended')
  assert.deepEqual(publishing.commands.sort(), tools.filter(t => t.grant === 'publisher' && t.command !== 'status').map(t => t.command).sort())
  for (const tool of tools.filter(t => t.grant === 'publisher')) {
    for (const scope of [tool.scope,...(tool.requires ?? []),...(tool.optionalScopes ?? [])]) {
      assert.ok(publishing.scopes.includes(scope),tool.name)
    }
  }
  await save('schedule', await owner('publishers/create', {...publisher,schedule:true,name:'Site only'}))
  const siteOnly = await invoke(pub('status'),'schedule')
  assert.deepEqual(siteOnly.publishing.commands.sort(),tools.filter(t =>
    siteOnly.publishing.scopes.includes(t.scope) && !t.targetScopes && t.command !== 'status').map(t => t.command).sort())
  await invoke(find('site:schedule','dates'),'schedule',{},403)
  for (const command of ['library','schedules','dates']) {
    const tool = tools.find(t => t.command === command)
    await invoke(tool,'publisher',{},403)
    await invoke(tool,'extended')
  }
  const analytics = find('analytics:read','analytics')
  const outcomes = find('reports:read','outcomes')
  const inbox = find('inquiries:read','inquiries')
  for (const tool of [analytics,outcomes,inbox]) {
    for (const file of ['publisher',analytics.scope,outcomes.scope,inbox.scope,'inquiries:triage']) {
      if (file !== tool.scope) await invoke(tool,file,{},403)
    }
  }
  await invoke(outcomes,outcomes.scope)
  assert.equal((await invoke(inbox,inbox.scope)).total, 0)
  const update = join(installation,'update.json')
  await writeFile(update, JSON.stringify({id:'missing',version:0,status:'closed'}))
  const triage = find('inquiries:triage','triage')
  await invoke(triage,inbox.scope,{input:update},403)
  await invoke(triage,triage.scope,{input:update},409)
  const message = join(installation,'reply.json')
  await writeFile(message, JSON.stringify({id:'missing',version:0,idempotency:crypto.randomUUID(),subject:'Your question',body:'Yes'}))
  await invoke(find(added,'reply'),triage.scope,{input:message},403)
  await invoke(find(sends,'send-again'),added,{id:'missing'},403)
  await invoke(find(sends,'send-again'),sends,{id:'missing'},400)
  await invoke(pub('publish'),'draft:write',{revision:live},403)
  for (const file of [analytics.scope,outcomes.scope,inbox.scope]) {
    await invoke(pub('prepare'),file,{input,version:initial.version},403)
  }
  assert.equal((await status()).version, initial.version)
  console.log('Every token route reached the Worker. Limited and extended grants match status. Cross-scope requests refused.')

  const directory = await invoke(analytics,analytics.scope,journey.find(s => s.tool === analytics.name).args)
  assert.equal(directory.revision, live)
  assert.equal(directory.goals[0].name,'Parts guide')
  const windows = []
  function resolveGoal(value) {
    if (typeof value !== 'object') return value
    assert.equal(value.$from,journey.find(step => step.tool === analytics.name).id)
    return value.pointer.split('/').slice(1).reduce((result,key) => result[key], directory)
  }
  for (const id of ['before','after']) {
    const {args} = journey.find(step => step.id === id)
    const selection = Object.fromEntries(Object.entries(args).map(([key,value]) => [key,resolveGoal(value)]))
    const report = await invoke(analytics,analytics.scope,selection)
    assert.equal(report.next,null)
    windows.push(report.byCampaign)
  }
  assert.deepEqual(windows, [1,0].map(conversions => [{label:'Spring Fair',visits:1,conversions}]))
  const pages = await invoke(pub('pages'),'publisher')
  const draft = await invoke(pub('prepare'),'publisher',{version:pages.version,input})
  assert.equal(draft.state,'draft')
  assert.deepEqual(draft.classes,pub('prepare').classes)
  await invoke(pub('prepare'),'publisher',{version:pages.version,input},409)
  const pending = await invoke(pub('publish'),'publisher',{version:draft.version,revision:draft.id},202)
  assert.equal(pending.state,'pending')
  assert.equal(pending.revision,draft.id)
  assert.deepEqual(pending.classes,pub('publish').classes.filter(c => !pub('publish').conditional[c]))
  assert.equal((await status()).live.id,live)
  const preview = await app.request(origin+'/preview/'+draft.id+'/home',{headers:{Cookie:cookie}})
  assert.ok((await preview.text()).includes('Open late on Fridays'))
  assert.ok(!(await (await app.request(origin+'/site')).text()).includes('Open late on Fridays'))
  console.log('Compared two campaign windows. Exact private draft previewed, stale write refused, review pending and live copy unchanged.')

  await open(previous)
  const retained = await status(previous)
  assert.equal(retained.draft.id,draft.id)
  assert.equal(retained.requests[0].id,pending.request)
  await owner('publishers/deny',{id:pending.request,revision:draft.id})
  await open()
  const returned = await status()
  assert.equal(returned.requests[0].state,'denied')
  assert.equal(returned.draft.id,draft.id)
  await invoke(pub('verify'),'publisher',{revision:live})
  assert.deepEqual(await invoke(analytics,analytics.scope,{view:'goals'}), directory)
  const writer = find('draft:write','prepare')
  const fullSite = join(installation,'site.json')
  await writeFile(fullSite, JSON.stringify(site))
  const privateDraft = await invoke(writer,writer.scope,{input:fullSite,base:draft.id})
  assert.ok(privateDraft.id && privateDraft.id !== draft.id)
  await invoke(pub('publish'),writer.scope,{revision:privateDraft.id},403)
  assert.equal((await status()).live.id,live)
  await owner('publishers/stop',{generation:(await owner('publishers')).generation})
  for (const [tool,file] of [[pub('status'),'publisher'],[analytics,analytics.scope],[inbox,inbox.scope]]) {
    await invoke(tool,file,{},401)
  }
  const activity = JSON.stringify(await owner('activity'))
  assert.ok(activity.includes('api:analytics'))
  assert.ok(!secrets.some(s => activity.includes(s)))
  console.log(version + ' retained pending review. This version retained denial, draft, live revision and goal directory. No credentials in discovery, CLI output or audit.')
} finally {
  server.close()
  await app?.mf.dispose()
  await rm(installation,{recursive:true,force:true})
}

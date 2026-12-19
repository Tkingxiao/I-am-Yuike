import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import { manifest, readPatch, root, rowsOf } from './helpers.mjs'

const host = resolve(process.env.DSH_HOST_ROOT)
const source = path => import(pathToFileURL(join(host, path)).href)
const { Context } = await source('vendor/cordis/src/index.ts')
const { default: Loader, evaluate } = await source('vendor/loader/src/index.ts')
const { default: Group } = await source('vendor/group/src/index.ts')
const { parseEntryYaml, applyEntryPatches } = await source('vendor/include/src/index.ts')
const { default: AgentPreset } = await source('packages/preset/agent-preset/src/index.ts')
const { default: Presets } = await source('packages/preset/agent-preset-registry/src/index.ts')
const { default: SystemPrompt, renderPrompt } = await source('packages/core/system-prompt/src/index.ts')
const { default: Projections } = await source('packages/session/session-projection/src/index.ts')
const { default: Agents } = await source('packages/core/agent/src/index.ts')
const { MemorySessionDataService } = await source('packages/test-support/agent-loop-testkit/src/session-data.ts')
const persona = await source('packages/preset/persona/src/index.ts')
const optional = ['time-context', 'tool-schedule', 'tool-cordis', 'tool-document']

// Use actual Loader, declaration, registry and persona. Other tool modules are
// stubs here; the separate host smoke owns provider execution and full profiles.
async function boot(t, available = optional, change) {
  const dir = mkdtempSync(join(root, '.host-entry-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}\n')
  for (const name of available) {
    const pkg = join(dir, 'node_modules/@deepseek-ai', `dsh-${name}`)
    mkdirSync(pkg, { recursive: true })
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({
      name: `@deepseek-ai/dsh-${name}`, type: 'module',
      exports: { '.': './index.js', './package.json': './package.json' },
    }))
  }
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  ctx.baseUrl = pathToFileURL(join(dir, 'package.json')).href
  await ctx.plugin(Loader)
  ctx.loader.builtins.group = Group
  const loaded = []
  ctx.loader.internal = {
    async import(name) {
      if (name === '@deepseek-ai/dsh-agent-preset') return { default: AgentPreset }
      if (name === '@deepseek-ai/dsh-persona') return persona
      return { apply(_ctx, config) { loaded.push({ name, config }) } }
    },
  }
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(Projections)
  await ctx.plugin(SystemPrompt, { personaPrefix: 'Deployment default.' })
  await ctx.plugin(Agents)
  await ctx.plugin(Presets, { default: 'yuike' })
  // These values replace the model route supplied by AgentLoop in an app.
  ctx.systemPrompt.variable('model', context => context.modelSelection?.model)
  ctx.systemPrompt.variable('provider', context => context.modelSelection?.provider)
  ctx.systemPrompt.context({ name: 'optional', order: 1, text: 'Optional policy.' })
  ctx.systemPrompt.context({ name: 'required', order: 2, text: 'Required policy.', required: true })
  ctx.systemPrompt.tools(() => ({ schemas: [{ name: 'fixture_tool', description: 'Fixture.', parameters: {} }] }))
  const patch = parseEntryYaml(readFileSync(join(root, 'cordis.patch.yml'), 'utf8'))
  change?.(patch)
  const rows = applyEntryPatches([], patch).data
  await ctx.loader.root.update(rows)
  await ctx.loader.await()
  return { ctx, loaded }
}

test('actual host parser and presetRegistry mount available capabilities from baseUrl', async t => {
  const { ctx, loaded } = await boot(t)
  assert.deepEqual(await ctx.agentPresets.resolve('yuike'), { id: 'yuike' })
  const [inventory] = await ctx.agentPresets.compositionInventory()
  assert.equal(inventory.broken, undefined)
  for (const name of optional) {
    const row = inventory.rows.find(row => row.entryId === `yuike-${name}`)
    assert.equal(row.enabled, true, name)
    assert.ok(loaded.some(item => item.name === `@deepseek-ai/dsh-${name}`), name)
  }
  assert.equal(loaded.filter(item => item.name === '@deepseek-ai/dsh-tool-subagent-control').length, 1)
  assert.equal(loaded.find(item => item.config?.toolName === 'subagent').config.modelDiscovery, true)
  const bash = inventory.rows.find(row => row.entryId === 'yuike-tool-bash')
  const pwsh = inventory.rows.find(row => row.entryId === 'yuike-tool-pwsh')
  assert.equal(bash.enabled, process.platform !== 'win32')
  assert.equal(pwsh.enabled, process.platform === 'win32')
})

test('actual presetRegistry disables absent packages without breaking the persona', async t => {
  const { ctx, loaded } = await boot(t, [])
  assert.equal((await ctx.agentPresets.resolve('yuike')).broken, undefined)
  const [inventory] = await ctx.agentPresets.compositionInventory()
  for (const name of optional) {
    assert.equal(inventory.rows.find(row => row.entryId === `yuike-${name}`).enabled, false, name)
    assert.equal(loaded.some(item => item.name === `@deepseek-ai/dsh-${name}`), false, name)
  }
  assert.equal(inventory.rows.find(row => row.entryId === 'yuike-persona').enabled, true)
})

test('actual declaration preserves child expressions and resolves resources from the mounted Loader base', async t => {
  const { ctx, loaded } = await boot(t, optional, patch => {
    patch[0].insert[0].config.plugins.push({
      id: 'yuike-expression-probe', name: 'fixture:expression',
      config: {
        bare: { __jsExpr: 'baseUrl' },
        viaCtx: { __jsExpr: 'ctx.baseUrl' },
        resource: { __jsExpr: "process.getBuiltinModule('node:module').createRequire(baseUrl).resolve('@deepseek-ai/dsh-time-context/package.json')" },
      },
    })
  })
  assert.equal((await ctx.agentPresets.resolve('yuike')).broken, undefined)
  const values = loaded.find(item => item.name === 'fixture:expression').config
  assert.equal(values.bare, ctx.baseUrl)
  assert.equal(values.viaCtx, ctx.baseUrl)
  assert.equal(JSON.parse(readFileSync(values.resource, 'utf8')).name, '@deepseek-ai/dsh-time-context')
})

test('actual persona assembly keeps the prefix, required contexts and tool schemas; unload restores defaults', async t => {
  const { ctx } = await boot(t)
  const lease = await ctx.agentPresets.acquireScope('yuike')
  const route = { provider: 'fixture-provider', model: 'fixture-model' }
  const assembly = await ctx.systemPrompt.assemble({ scope: lease.key, modelSelection: route })
  assert.equal(assembly.sections.length, 1)
  assert.equal(renderPrompt(assembly), readPatch()[0].insert[0].config.plugins[0].config.prefix)
  assert.deepEqual(assembly.contexts, [{ name: 'required', text: 'Required policy.' }])
  assert.deepEqual(assembly.tools.map(tool => tool.name), ['fixture_tool'])
  assert.deepEqual((await ctx.systemPrompt.assemble()).contexts.map(context => context.name), ['optional', 'required'])
  await ctx.loader.root.update([])
  assert.deepEqual(await ctx.agentPresets.list(), [])
  // An acquired revision lives until its reader releases it.
  assert.match(renderPrompt(await ctx.systemPrompt.assemble({ scope: lease.key, modelSelection: route })), /Yuike/)
  await lease[Symbol.asyncDispose]()
  const restored = await ctx.systemPrompt.assemble({ scope: lease.key })
  assert.match(renderPrompt(restored), /Deployment default/)
  assert.deepEqual(restored.contexts.map(context => context.name), ['optional', 'required'])
})

test('strict prompt interpolation rejects an unknown variable through the declaration entry', async t => {
  const { ctx } = await boot(t, optional, patch => {
    patch[0].insert[0].config.plugins[0].config.prefix += '\n{{not_registered}}'
  })
  const lease = await ctx.agentPresets.acquireScope('yuike')
  try {
    const assembly = await ctx.systemPrompt.assemble({ scope: lease.key, modelSelection: { model: 'fixture-model' } })
    assert.throws(() => renderPrompt(assembly), /not_registered/)
  } finally { await lease[Symbol.asyncDispose]() }
})

test('actual Loader evaluator refuses an invalid resolution base instead of reporting a missing package', () => {
  const row = rowsOf(readPatch()[0].insert[0].config.plugins).find(row => row.id === 'yuike-time-context')
  assert.throws(() => evaluate({ baseUrl: undefined }, row.disabled.__jsExpr), { code: 'ERR_INVALID_ARG_VALUE' })
})

test('every configured host package and subpath has a public export in the actual host source', () => {
  const packages = new Map()
  for (const group of readdirSync(join(host, 'packages'), { withFileTypes: true }).filter(entry => entry.isDirectory())) {
    for (const entry of readdirSync(join(host, 'packages', group.name), { withFileTypes: true }).filter(entry => entry.isDirectory())) {
      const file = join(host, 'packages', group.name, entry.name, 'package.json')
      if (!existsSync(file)) continue
      const pkg = JSON.parse(readFileSync(file, 'utf8'))
      packages.set(pkg.name, pkg)
    }
  }
  const rows = [readPatch()[0].insert[0], ...rowsOf(readPatch()[0].insert[0].config.plugins)]
  for (const row of rows.filter(row => row.name.startsWith('@deepseek-ai/'))) {
    const [scope, name, ...subpath] = row.name.split('/')
    const pkg = packages.get(`${scope}/${name}`)
    assert.ok(pkg, row.name)
    assert.ok(pkg.exports[subpath.length ? `./${subpath.join('/')}` : '.'], `${row.name}: public export`)
  }
  const control = packages.get('@deepseek-ai/dsh-tool-subagent-control')
  assert.equal(control.exports['./list-agents'], undefined)
})

test('actual browser module loader materializes the published client entry without locale or slots', async () => {
  const { ClientModuleSystem } = await source('packages/client/modules/src/client/system.ts')
  const target = { mode: 'queue', pendingQueue: [], load(value) { this.pendingQueue.push(value) } }
  runInNewContext(readFileSync(join(root, 'lib/client.js'), 'utf8'), { window: { __ModuleLoader__: target } })
  const modules = new ClientModuleSystem({
    manifest: { rev: 'fixture', modules: [], plugins: [] },
    staticModules: [], registrationTarget: target,
    bootstrapModule: { id: '@deepseek-ai/dsh-client-modules', exports: {} },
  })
  try {
    const entry = await modules.import(manifest.name, 'fixture', {})
    assert.equal(entry.name, manifest.name)
    assert.equal(entry.inject.length, 0)
    assert.equal(entry.apply({}), undefined)
  } finally { await modules.dispose() }
})

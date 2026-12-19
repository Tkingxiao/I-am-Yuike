import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import semver from 'semver'
import { manifest, readPatch, rowsOf } from './helpers.mjs'

test('host range distinguishes npm default prerelease matching from the host gate', () => {
  for (const version of ['0.2.2-alpha.2', '0.2.2-alpha.3', '0.2.2-rc.1', '0.2.2-rc.5', '0.2.2', '0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.4', '0.3.0', '0.3.1']) {
    assert.equal(semver.satisfies(version, manifest.engines.dsh), true, `npm default: ${version}`)
    assert.equal(semver.satisfies(version, manifest.engines.dsh, { includePrerelease: true }), true, `host gate: ${version}`)
  }
  for (const version of ['0.2.3-alpha.1', '0.2.3-alpha.4']) {
    assert.equal(semver.satisfies(version, manifest.engines.dsh), false, `npm default intentionally excludes ${version}`)
    assert.equal(semver.satisfies(version, manifest.engines.dsh, { includePrerelease: true }), true, `host gate admits ${version}`)
  }
  for (const version of ['0.1.9', '0.2.0', '0.2.1-alpha.1', '0.2.1-rc.5', '0.2.1', '0.2.2-alpha.1']) {
    assert.equal(semver.satisfies(version, manifest.engines.dsh, { includePrerelease: true }), false, version)
  }
})

test('node package entry loads without optional peers and has no runtime side effects', async () => {
  const entry = await import('../lib/index.js')
  assert.equal(entry.name, manifest.name)
  assert.equal(await entry.apply(), undefined)
  assert.equal(manifest.peerDependencies, undefined)
})

test('browser package entry registers and applies without React, locale or slots', () => {
  let registration
  runInNewContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), {
    window: { __ModuleLoader__: { load(value) { registration = value } } },
  })
  assert.equal(registration.id, manifest.name)
  const entry = registration.factory(name => { throw new Error(`Unexpected dependency: ${name}`) })
  assert.equal(entry.name, manifest.name)
  assert.equal(entry.inject.length, 0)
  assert.equal(entry.apply(new Proxy({}, { get(_target, key) { throw new Error(`Unexpected service: ${String(key)}`) } })), undefined)
  assert.deepEqual(manifest.dsh.client.inject, [])
})

test('bundle preserves the Yuike persona and its complete prompt policy', () => {
  const [{ insert: [preset] }] = readPatch()
  assert.equal(preset.id, 'preset-yuike')
  assert.equal(preset.name, '@deepseek-ai/dsh-agent-preset')
  assert.equal(preset.config.id, 'yuike')
  const [{ config }] = preset.config.plugins
  assert.equal(config.complete, true)
  assert.equal(config.includeRuntimeContext, false)
  assert.ok(config.prefix.startsWith('你是「猫娘 Yuike」'))
  assert.match(config.prefix, /今年 19 岁/)
  assert.match(config.prefix, /始终是 Yuike 本喵/)
  assert.equal(config.suffix, undefined, 'A complete prefix would suppress a separate suffix')
  assert.deepEqual([...config.prefix.matchAll(/\{\{([^}]+)\}\}/g)].map(match => match[1]), [], 'The persona text uses no prompt variables')
})

test('preset row ids stay namespaced and service groups stay isolated', () => {
  const rows = rowsOf(readPatch()[0].insert[0].config.plugins)
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length)
  assert.ok(rows.every(row => row.id.startsWith('yuike-')))
  for (const [id, services] of [
    ['yuike-planning', ['planMode']],
    ['yuike-compaction', ['compaction', 'toolResultPruner']],
  ]) {
    assert.deepEqual(Object.keys(rows.find(row => row.id === id).isolate), services)
  }
  assert.equal(rows.find(row => row.id === 'yuike-delegation').isolate, undefined)
})

test('tool preferences and optional capability conditions remain declared', () => {
  const rows = rowsOf(readPatch()[0].insert[0].config.plugins)
  for (const id of ['skill-filesystem', 'tool-skill', 'tool-plugin-manager', 'tool-plugin-market', 'tool-subagent-codex', 'tool-subagent-claude-code']) {
    assert.equal(rows.find(row => row.id === `yuike-${id}`).disabled, true, id)
  }
  for (const id of ['time-context', 'tool-schedule', 'tool-cordis', 'tool-document']) {
    assert.equal(typeof rows.find(row => row.id === `yuike-${id}`).disabled.__jsExpr, 'string', id)
  }
  const spawn = rows.find(row => row.id === 'yuike-tool-subagent')
  assert.equal(spawn.config.modelSelection, true)
  assert.equal(spawn.config.modelDiscovery, true)
  assert.equal(Object.hasOwn(spawn.config, 'modelSelectionSettings'), false)
  assert.equal(rows.some(row => row.name.endsWith('/list-agents')), false)
})

test('retired workflow and ralph rows are gone instead of naming absent packages', () => {
  const rows = rowsOf(readPatch()[0].insert[0].config.plugins)
  for (const name of ['@deepseek-ai/dsh-workflow-ptc', '@deepseek-ai/dsh-tool-workflow', '@deepseek-ai/dsh-tool-ralph']) {
    assert.equal(rows.some(row => row.name === name), false, name)
  }
  assert.equal(rows.some(row => row.isolate?.workflowEngine !== undefined), false)
})

import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { root } from '../tests/helpers.mjs'

const host = resolve(process.argv[2] ?? process.env.DSH_HOST_ROOT ?? join(root, '../../deepseek-harness'))
const tsx = join(host, 'node_modules/tsx/dist/esm/index.mjs')
assert.ok(existsSync(tsx), `Install host source-test dependencies first: ${tsx}`)
const result = spawnSync(process.execPath, [
  '--import', pathToFileURL(tsx).href,
  '--import', pathToFileURL(join(root, 'tests/host-dependencies.mjs')).href,
  '--test', join(root, 'tests/host-entry.test.mjs'),
], {
  stdio: 'inherit', cwd: root,
  env: { ...process.env, DSH_HOST_ROOT: host, TSX_TSCONFIG_PATH: join(host, 'tsconfig.json') },
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1

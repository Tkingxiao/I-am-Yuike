import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { manifest, readPatch, root, rowsOf } from '../tests/helpers.mjs'

const files = ['lib', 'scripts', 'tests'].flatMap(dir => readdirSync(join(root, dir), { recursive: true })
  .filter(file => /\.(?:m?js)$/.test(file)).map(file => join(dir, file)))
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', join(root, file)], { stdio: 'inherit' })
  if (result.error) throw result.error
  assert.equal(result.status, 0, `${file}: syntax check`)
}
for (const entry of Object.values(manifest.exports)) {
  const file = typeof entry === 'string' ? entry : entry.default
  assert.ok(existsSync(join(root, file)), `Missing exported file: ${file}`)
}
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
assert.equal(lock.version, manifest.version)
assert.equal(lock.packages[''].version, manifest.version)
assert.deepEqual(lock.packages[''].engines, manifest.engines)
assert.deepEqual(lock.packages[''].devDependencies, manifest.devDependencies)
const rows = rowsOf(readPatch()[0].insert[0].config.plugins)
assert.equal(new Set(rows.map(row => row.id)).size, rows.length, 'Duplicate preset row ids')
console.log(`Checked ${files.length} JavaScript files, ${rows.length} preset rows, exports and lock metadata.`)

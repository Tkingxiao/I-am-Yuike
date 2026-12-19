import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseDocument } from 'yaml'

export const root = fileURLToPath(new URL('../', import.meta.url))
export const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

export function readPatch() {
  const document = parseDocument(readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8'), {
    customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: code => ({ __jsExpr: code }) }],
  })
  if (document.errors.length || document.warnings.length) {
    throw new AggregateError([...document.errors, ...document.warnings], 'Invalid bundle YAML')
  }
  return document.toJS()
}

export function rowsOf(rows) {
  return rows.flatMap(row => [row, ...(row.group ? rowsOf(row.config) : [])])
}

import { registerHooks, createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

// Some source checkouts retain the pnpm store without their root dependency links.
// Only explicit test dependencies may be supplied from this plugin's install.
const require = createRequire(import.meta.url)
const external = new Set(['semver', 'yaml', 'yaml/util', 'zod'])
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) }
    catch (error) {
      if (error.code !== 'ERR_MODULE_NOT_FOUND' || !external.has(specifier)) throw error
      return nextResolve(pathToFileURL(require.resolve(specifier)).href, context)
    }
  },
})

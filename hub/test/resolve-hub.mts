// SPDX-License-Identifier: Apache-2.0
// Bare imports inside ../app/server/** (e.g. @xmldom/xmldom) resolve from hub/node_modules,
// matching the alias in wrangler.jsonc so `npm test` works without app/node_modules installed.
import { registerHooks } from 'node:module'

const hubPkg = new URL('../package.json', import.meta.url).href
const appRoot = new URL('../../app/', import.meta.url).href
const isBare = (s: string): boolean => !s.startsWith('.') && !s.startsWith('/') && !s.startsWith('#') && !/^[a-zA-Z][\w+.-]*:/.test(s)

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(appRoot) && isBare(specifier)) {
      return nextResolve(specifier, { ...context, parentURL: hubPkg })
    }
    return nextResolve(specifier, context)
  },
})

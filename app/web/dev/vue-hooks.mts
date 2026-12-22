// SPDX-License-Identifier: Apache-2.0
// Node module hook: lets a test import a .vue file. Compiles it as the build does (script setup, inlined template) with no
// new dependency: the compiler ships inside the vue package.
import { readFile } from 'node:fs/promises'
import type { LoadFnOutput, LoadHookContext } from 'node:module'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'

export async function load(
  url: string,
  context: LoadHookContext,
  next: (url: string, context?: Partial<LoadHookContext>) => LoadFnOutput | Promise<LoadFnOutput>,
): Promise<LoadFnOutput> {
  // A stylesheet import (Vue Flow's) or the browser-only Keycloak client is a no-op in Node SSR tests.
  if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' }
  if (url.endsWith('/web/src/core/api.ts')) return { format: 'module', shortCircuit: true, source: 'export const mockApi = false; export const kc = {}; export const api = async () => ({}); export const stream = async () => { throw new Error("no stream in a string render") }' }
  if (!url.endsWith('.vue')) return next(url, context)
  const filename = fileURLToPath(url)
  const { descriptor } = parse(await readFile(filename, 'utf8'), { filename })
  const script = compileScript(descriptor, { id: url, inlineTemplate: true, genDefaultAs: '__sfc' })
  const isTs = descriptor.script?.lang === 'ts' || descriptor.scriptSetup?.lang === 'ts'
  return { format: isTs ? 'module-typescript' : 'module', shortCircuit: true, source: `${script.content}\nexport default __sfc` }
}

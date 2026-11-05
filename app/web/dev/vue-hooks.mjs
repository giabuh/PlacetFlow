// SPDX-License-Identifier: Apache-2.0
// Node module hook: lets a test import a .vue file. Compiles it as the build does (script setup, inlined template) with no
// new dependency: the compiler ships inside the vue package.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parse, compileScript } from 'vue/compiler-sfc'

export async function load(url, context, next) {
  // A stylesheet import (Vue Flow's) is a browser matter: an empty module here.
  if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' }
  if (!url.endsWith('.vue')) return next(url, context)
  const filename = fileURLToPath(url)
  const { descriptor } = parse(await readFile(filename, 'utf8'), { filename })
  const script = compileScript(descriptor, { id: url, inlineTemplate: true, genDefaultAs: '__sfc' })
  return { format: 'module', shortCircuit: true, source: `${script.content}\nexport default __sfc` }
}

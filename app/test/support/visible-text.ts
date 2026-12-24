// SPDX-License-Identifier: Apache-2.0
// The text of a source file that can reach a person: string literals, templates, the text and attributes of a Vue template.
// Comments, imports and names of identifiers are not text. Used by the test of the retired words.
import ts from 'typescript'
import { parse } from '@vue/compiler-sfc'

export type Piece = { line: number; text: string }

// A template literal is read as one sentence; "…" stands for each value put into it.
function fromScript(source: string, firstLine: number): Piece[] {
  const file = ts.createSourceFile('a.ts', source, ts.ScriptTarget.Latest, true)
  const out: Piece[] = []
  const add = (node: ts.Node, text: string): void => {
    out.push({ line: firstLine + file.getLineAndCharacterOfPosition(node.getStart(file)).line, text })
  }
  const walk = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return
    if (ts.isStringLiteralLike(node)) add(node, node.text)
    if (ts.isTemplateExpression(node)) add(node, node.head.text + node.templateSpans.map((s) => `…${s.literal.text}`).join(''))
    ts.forEachChild(node, walk)
  }
  walk(file)
  return out
}

type VueNode = { type: number; loc: { start: { line: number } }; content?: unknown; children?: unknown[]; props?: unknown[]; value?: { content: string }; exp?: VueNode }

function fromTemplate(root: unknown): Piece[] {
  const out: Piece[] = []
  const walk = (node: VueNode): void => {
    const line = node.loc.start.line
    if (node.type === 2 && typeof node.content === 'string') out.push({ line, text: node.content.replace(/\s+/g, ' ').trim() })
    if (node.type === 6 && node.value) out.push({ line, text: node.value.content })
    const code = node.type === 5 ? node.content as VueNode : node.type === 7 ? node.exp : undefined
    if (code && typeof code.content === 'string') out.push(...fromScript(`(${code.content})`, code.loc.start.line))
    for (const child of [...node.props ?? [], ...node.children ?? []]) walk(child as VueNode)
  }
  walk(root as VueNode)
  return out
}

// Of an XML file: its text and its names. Comments keep their line breaks, so the lines still count right.
const xmlText = (source: string): string => source.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ''))
  .replace(/\s[\w:]+="[^"]*"/g, (a) => (a.trim().startsWith('name=') ? a : ''))

export function visibleText(path: string, source: string): Piece[] {
  if (path.endsWith('.vue')) {
    const { descriptor } = parse(source, { sourceMap: false })
    return [
      ...descriptor.template?.ast ? fromTemplate(descriptor.template.ast) : [],
      ...[descriptor.script, descriptor.scriptSetup].flatMap((s) => s ? fromScript(s.content, s.loc.start.line) : []),
    ]
  }
  if (/\.m?[jt]s$/.test(path)) return fromScript(source, 1)
  const read = path.endsWith('.xml') ? xmlText(source) : source
  const lines = read.split('\n').map((text, i) => ({ line: i + 1, text }))
  const comment = path.endsWith('.sql') ? /^\s*--/ : /^\s*#/
  return lines.filter((l) => l.text.trim() && !comment.test(l.text))
}

// SPDX-License-Identifier: Apache-2.0
declare module '*.css'
declare module '*.svg' {
  const src: string
  export default src
}
declare module '*.svg?raw' {
  const src: string
  export default src
}

// The part of the mermaid API that MermaidDiagram.vue loads from the CDN at run time and calls.
interface PfMermaid {
  initialize(config: Record<string, unknown>): void
  render(id: string, source: string): Promise<{ svg: string }>
}
interface Window {
  __pfMermaidPromise?: Promise<PfMermaid>
  __pfWebGL?: boolean
}

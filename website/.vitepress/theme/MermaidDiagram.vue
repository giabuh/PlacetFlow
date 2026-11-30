<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'

const props = defineProps({
  encoded: { type: String, required: true },
})

const svg = ref('')
const failed = ref(false)
const source = decodeURIComponent(props.encoded)
let observer: MutationObserver | null = null
let seq = 0

async function loadMermaid() {
  if (typeof window === 'undefined') return null
  if (!window.__pfMermaidPromise) {
    const cdn = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs'
    window.__pfMermaidPromise = import(/* @vite-ignore */ cdn).then((m) => m.default)
  }
  return window.__pfMermaidPromise
}

async function renderDiagram() {
  try {
    const mermaid = await loadMermaid()
    if (!mermaid) return
    const dark = document.documentElement.classList.contains('dark')
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'loose',
      theme: dark ? 'dark' : 'base',
      themeVariables: dark
        ? {
            primaryColor: '#172033',
            primaryTextColor: '#f8fafc',
            primaryBorderColor: '#60a5fa',
            lineColor: '#94a3b8',
            secondaryColor: '#111827',
            tertiaryColor: '#1e293b',
            fontFamily: 'Be Vietnam Pro, ui-sans-serif, system-ui, sans-serif',
            fontSize: '13px',
          }
        : {
            primaryColor: '#eff6ff',
            primaryTextColor: '#0f172a',
            primaryBorderColor: '#2563eb',
            lineColor: '#475569',
            secondaryColor: '#f8fafc',
            tertiaryColor: '#eef4ff',
            clusterBkg: '#f8fafc',
            clusterBorder: '#cbd5e1',
            fontFamily: 'Be Vietnam Pro, ui-sans-serif, system-ui, sans-serif',
            fontSize: '13px',
          },
      flowchart: { htmlLabels: true, curve: 'basis', padding: 14 },
    })
    const id = `pf-mmd-${Math.random().toString(36).slice(2, 8)}-${++seq}`
    const res = await mermaid.render(id, source)
    svg.value = res.svg
    failed.value = false
  } catch {
    failed.value = true
  }
}

onMounted(() => {
  renderDiagram()
  observer = new MutationObserver(() => renderDiagram())
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<template>
  <figure class="pf-mermaid">
    <div v-if="svg && !failed" class="pf-mermaid-svg" v-html="svg" />
    <pre v-else class="pf-mermaid-fallback"><code>{{ source }}</code></pre>
  </figure>
</template>

<style scoped>
.pf-mermaid {
  margin: 22px 0;
  padding: 20px;
  border-radius: 12px;
  border: 1.5px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  overflow-x: auto;
}

.pf-mermaid-svg {
  display: flex;
  justify-content: center;
  min-width: 0;
}

.pf-mermaid-svg :deep(svg) {
  max-width: 100%;
  height: auto;
}

.pf-mermaid-svg :deep(p),
.pf-mermaid-svg :deep(.nodeLabel),
.pf-mermaid-svg :deep(.edgeLabel) {
  margin: 0 !important;
  line-height: 1.35 !important;
}

.pf-mermaid-fallback {
  margin: 0;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  line-height: 1.65;
  color: var(--vp-c-text-1);
  white-space: pre;
}
</style>

// SPDX-License-Identifier: Apache-2.0
// Computes content-aware <colgroup> widths and wraps Markdown tables in a scrollable container
// so prose columns get generous space without clipping or forcing narrow key columns wide.
import type { MarkdownRenderer } from 'vitepress'

type TokenLike = InstanceType<MarkdownRenderer['core']['State']['prototype']['Token']>

interface CellMetrics {
  textLen: number
  codeLen: number
}

interface ColumnStats {
  headerLen: number
  maxLen: number
  avgLen: number
  p80Len: number
  codeRatio: number
  isTiny: boolean
  typ: number
}

function measureInlineToken(token: TokenLike | undefined, markCodeInTable: boolean): CellMetrics {
  if (!token) return { textLen: 0, codeLen: 0 }
  const children = token.children
  if (!children || children.length === 0) {
    return { textLen: token.content.trim().length, codeLen: 0 }
  }
  let textLen = 0
  let codeLen = 0
  for (const child of children) {
    if (child.type === 'code_inline') {
      const len = child.content.length
      textLen += len
      codeLen += len
      if (markCodeInTable) {
        child.meta = { ...(child.meta ?? {}), inTable: true }
      }
    } else if (child.type === 'text') {
      textLen += child.content.length
    } else if (child.type === 'softbreak' || child.type === 'hardbreak') {
      textLen += 1
    }
  }
  return { textLen, codeLen }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function normalizeWithBounds(weights: number[], mins: number[], maxs: number[]): number[] {
  const n = weights.length
  const totalMin = mins.reduce((sum, v) => sum + v, 0)
  const effectiveMins = totalMin > 100 ? mins.map((v) => (v / totalMin) * 100) : mins

  const rawSum = weights.reduce((sum, v) => sum + v, 0) || n
  let pcts = weights.map((w) => (w / rawSum) * 100)
  const locked = new Array<boolean>(n).fill(false)

  for (let iter = 0; iter < n + 2; iter++) {
    let changed = false
    for (let i = 0; i < n; i++) {
      if (locked[i]) continue
      if (pcts[i] < effectiveMins[i]) {
        pcts[i] = effectiveMins[i]
        locked[i] = true
        changed = true
      } else if (pcts[i] > maxs[i]) {
        pcts[i] = maxs[i]
        locked[i] = true
        changed = true
      }
    }
    let lockedSum = 0
    let freeSum = 0
    for (let i = 0; i < n; i++) {
      if (locked[i]) lockedSum += pcts[i]
      else freeSum += pcts[i]
    }
    const remaining = Math.max(0, 100 - lockedSum)
    if (freeSum > 0) {
      for (let i = 0; i < n; i++) {
        if (!locked[i]) pcts[i] = (pcts[i] / freeSum) * remaining
      }
    } else if (lockedSum > 0 && Math.abs(lockedSum - 100) > 0.01) {
      pcts = pcts.map((v) => (v / lockedSum) * 100)
      break
    }
    if (!changed) break
  }

  const rounded = pcts.map((v) => Math.round(v * 10) / 10)
  const diff = Math.round((100 - rounded.reduce((sum, v) => sum + v, 0)) * 10) / 10
  if (diff !== 0 && rounded.length > 0) {
    let widestIdx = 0
    for (let i = 1; i < rounded.length; i++) {
      if (rounded[i] > rounded[widestIdx]) widestIdx = i
    }
    rounded[widestIdx] = Math.round((rounded[widestIdx] + diff) * 10) / 10
  }
  return rounded
}

function computeTablePlan(
  headerCells: CellMetrics[],
  bodyRows: CellMetrics[][],
): { colWidthsPct: number[]; minWidthPx: number; isWide: boolean } | null {
  const colCount = headerCells.length
  if (colCount < 2) return null

  const stats: ColumnStats[] = headerCells.map((hCell, colIdx) => {
    const bodyLens: number[] = []
    let totalText = hCell.textLen
    let totalCode = hCell.codeLen
    for (const row of bodyRows) {
      const cell = row[colIdx]
      const len = cell ? cell.textLen : 0
      bodyLens.push(len)
      totalText += len
      totalCode += cell ? cell.codeLen : 0
    }
    bodyLens.sort((a, b) => a - b)
    const maxLen = bodyLens.length > 0 ? bodyLens[bodyLens.length - 1] : 0
    const avgLen =
      bodyLens.length > 0 ? bodyLens.reduce((sum, v) => sum + v, 0) / bodyLens.length : 0
    const p80Len =
      bodyLens.length > 0
        ? bodyLens[Math.min(bodyLens.length - 1, Math.floor(bodyLens.length * 0.8))]
        : 0
    const codeRatio = totalCode / Math.max(1, totalText)
    const codeBoost = 1 + Math.min(0.28, codeRatio * 0.28)
    const isTiny = Math.max(hCell.textLen, maxLen) <= 6
    const typ =
      maxLen === 0
        ? Math.max(hCell.textLen, 4)
        : Math.max(hCell.textLen * 0.95, (avgLen * 0.55 + p80Len * 0.45) * codeBoost)

    return { headerLen: hCell.textLen, maxLen, avgLen, p80Len, codeRatio, isTiny, typ }
  })

  if (colCount <= 4) {
    const weights = stats.map((s) =>
      s.isTiny
        ? Math.pow(Math.max(s.headerLen, s.maxLen, 3), 0.5) * 0.72
        : Math.pow(Math.max(s.typ, 4), 0.52),
    )
    const mins = stats.map((s, idx) => {
      if (s.isTiny) return colCount === 2 ? 10 : 7
      if (colCount === 2) return s.maxLen <= 12 ? 16 : 21
      if (colCount === 3) return 15
      // In 4-column API/reference tables, keep code-heavy first column (Route / Công cụ) roomy enough
      if (idx === 0 && s.codeRatio >= 0.5 && s.avgLen >= 16) return 22
      return s.avgLen >= 16 ? 16 : 12
    })
    const maxs = stats.map((s) => {
      if (s.isTiny) return colCount === 2 ? 20 : 13
      if (colCount === 2) return 86
      return 62
    })
    const colWidthsPct = normalizeWithBounds(weights, mins, maxs)
    const minWidthPx = colCount === 2 ? 0 : colCount === 3 ? 520 : 720
    return { colWidthsPct, minWidthPx, isWide: false }
  }

  // Wide multi-column tables (5+ columns): compute comfortable pixel widths so columns stay legible
  // and scroll horizontally inside .pf-table-wrap without squishing text or numbers.
  const colPx = stats.map((s) => {
    if (s.isTiny) {
      return Math.round(clamp(Math.max(s.headerLen, s.maxLen) * 9 + 30, 76, 118))
    }
    return Math.round(clamp(Math.pow(s.typ, 0.72) * 14.5 + 36, 98, 250))
  })
  const totalPx = colPx.reduce((sum, v) => sum + v, 0)
  const rawPct = colPx.map((px) => (px / totalPx) * 100)
  const colWidthsPct = normalizeWithBounds(
    rawPct,
    colPx.map(() => 4),
    colPx.map(() => 60),
  )
  return { colWidthsPct, minWidthPx: totalPx, isWide: true }
}

export function applyTableLayoutPlugin(md: MarkdownRenderer): void {
  md.core.ruler.push('pf_table_layout', (state) => {
    const tokens = state.tokens
    const out: TokenLike[] = []
    let i = 0

    while (i < tokens.length) {
      if (tokens[i].type !== 'table_open') {
        out.push(tokens[i])
        i++
        continue
      }

      // Find matching table_close
      let depth = 0
      let end = i
      while (end < tokens.length) {
        if (tokens[end].type === 'table_open') depth++
        else if (tokens[end].type === 'table_close') {
          depth--
          if (depth === 0) break
        }
        end++
      }

      if (end >= tokens.length) {
        out.push(tokens[i])
        i++
        continue
      }

      // Collect header and body cell metrics (and tag inline code tokens inside tables for soft break hints)
      const headerCells: CellMetrics[] = []
      const bodyRows: CellMetrics[][] = []
      let inThead = false
      let inTbody = false
      let currentRow: CellMetrics[] | null = null

      for (let k = i + 1; k < end; k++) {
        const tok = tokens[k]
        if (tok.type === 'thead_open') inThead = true
        else if (tok.type === 'thead_close') inThead = false
        else if (tok.type === 'tbody_open') inTbody = true
        else if (tok.type === 'tbody_close') inTbody = false
        else if (tok.type === 'tr_open' && inTbody) currentRow = []
        else if (tok.type === 'tr_close' && inTbody && currentRow) {
          bodyRows.push(currentRow)
          currentRow = null
        } else if (tok.type === 'th_open' && inThead) {
          const inlineTok = tokens[k + 1]?.type === 'inline' ? tokens[k + 1] : undefined
          headerCells.push(measureInlineToken(inlineTok, true))
        } else if (tok.type === 'td_open' && inTbody && currentRow) {
          const inlineTok = tokens[k + 1]?.type === 'inline' ? tokens[k + 1] : undefined
          currentRow.push(measureInlineToken(inlineTok, true))
        }
      }

      const plan = computeTablePlan(headerCells, bodyRows)
      const wrapOpen = new state.Token('pf_table_wrap_open', 'div', 1)
      wrapOpen.attrSet('class', plan?.isWide ? 'pf-table-wrap is-wide' : 'pf-table-wrap')
      if (plan && plan.minWidthPx > 0) {
        wrapOpen.attrSet('style', `--pf-table-min-w: ${plan.minWidthPx}px;`)
      }

      out.push(wrapOpen)
      out.push(tokens[i])

      if (plan) {
        const cgOpen = new state.Token('colgroup_open', 'colgroup', 1)
        out.push(cgOpen)
        for (const pct of plan.colWidthsPct) {
          const colTok = new state.Token('col', 'col', 0)
          colTok.attrSet('style', `width: ${pct}%;`)
          out.push(colTok)
        }
        const cgClose = new state.Token('colgroup_close', 'colgroup', -1)
        out.push(cgClose)
      }

      for (let k = i + 1; k <= end; k++) {
        out.push(tokens[k])
      }

      const wrapClose = new state.Token('pf_table_wrap_close', 'div', -1)
      out.push(wrapClose)

      i = end + 1
    }

    state.tokens = out
  })
}

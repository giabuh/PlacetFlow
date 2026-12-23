// SPDX-License-Identifier: Apache-2.0
// The public landing page: scripted sector demo (content.mts; the school sample and demo accounts come from /landing/mau.json only on a demo deployment) plus the running sample's name and words from GET /public/to-chuc.
import type { PublicOrgResponse } from '../../../../server/org/types.ts'
import markup from './landing.html?raw'
import './landing.css'
import { PF as BASE } from './content.mts'
import { pickRun, matchAnswer, stepsOf, curveOf, sizeOf, docIdFrom, withSample, enterpriseOnly, type LandingChatItem, type LandingGraph, type LandingPositionedNode, type LandingRun, type LandingSample, type LandingStep, type LandingStepVisual, type LandingWords } from './logic.ts'

const getJson = <T = unknown>(url: string): Promise<T | null> => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null)

export async function showLanding(root: HTMLElement | null, { login }: { login: (opts?: { loginHint?: string }) => void }): Promise<void> {
  const $ = <T extends Element = HTMLElement>(sel: string, scope: ParentNode = root!): T => scope.querySelector<T>(sel)!
  const $$ = <T extends Element = HTMLElement>(sel: string, scope: ParentNode = root!): T[] => [...scope.querySelectorAll<T>(sel)]
  document.body.className = ''
  document.title = 'PlacetFlow · Mỗi chữ ký đều có căn cứ'
  // Clean mode (no sample running, or any fetch failed): enterprise content only, no sample or accounts.
  const org = await getJson<PublicOrgResponse>('/public/to-chuc')
  const mau = org?.mau ? await getJson<LandingSample>('/landing/mau.json') : null
  const PF = mau ? withSample(BASE, mau) : enterpriseOnly(BASE)
  root!.innerHTML = markup
  if (mau) {
    $$('[data-mau]', root!).forEach((el) => { el.innerHTML = mau.markup[el.dataset.mau!] ?? '' })
    $$('[data-clean]', root!).forEach((el) => el.remove())
  } else $$('[data-demo], [data-other], [data-live], .sector', root!).forEach((el) => el.remove())
  const html = document.documentElement
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const icon = (name: string) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`
  const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c])
  const RUNNING = org?.mau === 'truong' && mau ? 'truong' : 'dn'
  html.dataset.running = RUNNING
  const orgOf = (k: string) => (k === RUNNING && org?.orgName) || PF.sectors[k].org
  let sector = new URLSearchParams(location.search).get('nganh') === 'truong' && PF.sectors.truong ? 'truong' : RUNNING
  const S = () => PF.sectors[sector]

  /* toast: the one demo action that is only described here */
  let toastTimer: ReturnType<typeof setTimeout> | undefined
  function toast(text: string) {
    const el = $('[data-toast]')
    el.textContent = text
    el.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { el.hidden = true }, 3800)
  }

  /* login and verify */
  const verifyBox = document.createElement('form')
  verifyBox.className = 'ask'
  verifyBox.hidden = true
  verifyBox.innerHTML = `<input type="text" aria-label="Dán liên kết hoặc mã văn bản" placeholder="Dán liên kết hoặc mã văn bản" autocomplete="off" /><button class="btn btn--primary btn--sm" type="submit">Kiểm tra</button>`
  const verifyMsg = document.createElement('p')
  verifyMsg.className = 'tile__note'
  verifyMsg.setAttribute('aria-live', 'polite')
  $('.cta__btns').after(verifyBox, verifyMsg)
  verifyBox.addEventListener('submit', (e) => {
    e.preventDefault()
    const id = docIdFrom($<HTMLInputElement>('input', verifyBox).value)
    if (id) location.href = `/v/${id}`
    else verifyMsg.textContent = 'Chưa nhận ra mã văn bản. Dán liên kết trên mã QR hoặc mã in dưới văn bản.'
  })
  root!.addEventListener('click', (e) => {
    const account = (e.target as Element).closest<HTMLElement>('[data-account]')
    if ((e.target as Element).closest('[data-login]')) { e.preventDefault(); login() }
    else if (account) { e.preventDefault(); login({ loginHint: account.dataset.account }) }
    else if ((e.target as Element).closest('[data-verify]')) {
      e.preventDefault()
      verifyBox.hidden = !verifyBox.hidden
      verifyMsg.textContent = ''
      if (!verifyBox.hidden) { verifyBox.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' }); $<HTMLInputElement>('input', verifyBox).focus() }
    }
  })

  /* mobile menu */
  const menuBtn = $('[data-menu]')
  const drawer = $('[data-drawer]')
  function setMenu(open: boolean) {
    drawer.hidden = !open
    menuBtn.setAttribute('aria-expanded', String(open))
    menuBtn.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu')
    $('use', menuBtn).setAttribute('href', open ? '#i-x' : '#i-menu')
  }
  menuBtn.addEventListener('click', () => setMenu(drawer.hidden as boolean))
  drawer.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) setMenu(false) })

  /* sector */
  function setSector(next: string) {
    sector = next
    html.dataset.sector = next
    $$('[data-sector-btn]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.sectorBtn === next)))
    const binds: Record<string, string | undefined> = {
      org: orgOf(sector), orgShort: orgOf(sector), sectorLabel: S().label, runningLabel: PF.sectors[RUNNING].label,
      impactLabel: PF.graph[next].impact.label, tryLine: S().tryLine,
    }
    $$('[data-bind]').forEach((el) => { el.textContent = binds[el.dataset.bind!] ?? '' })
    renderChips(); renderStats(); renderRoles(); renderProcTabs(); renderGraph(); resetChat()
    broken = false; renderLedger(); applyWords('mac-dinh', false)
    fillHero(0)
    setTimeout(syncActiveChrome, 60)
  }
  $$('[data-sector-btn]').forEach((b) => b.addEventListener('click', () => setSector(b.dataset.sectorBtn!)))

  /* hero run */
  const paperTitle = $('[data-paper-title]')
  // run.rows: [content, basis, approver, figures]; each pill lights the rows it fills, the last one the seal.
  const row = (i: number) => $(`[data-row="${i}"]`)
  const rows = [0, 1, 2, 3].map(row)
  const pills = $$('[data-pills] li')
  const PHASES = [[0], [3], [1, 2]]
  const seal = $('[data-seal]')
  const input = $<HTMLInputElement>('#ask-input')
  let heroTimers: ReturnType<typeof setTimeout>[] = []
  const later = (fn: () => void, ms: number) => heroTimers.push(setTimeout(fn, reduced ? 0 : ms))
  function clearHero() {
    heroTimers.forEach(clearTimeout); heroTimers = []
    rows.forEach((r) => r.classList.remove('is-on')); pills.forEach((p) => p.classList.remove('is-on'))
    seal.classList.remove('is-on'); paperTitle.textContent = '…'
    insightEls.forEach((el) => el.classList.remove('is-on'))
  }
  const insightEls = $$('[data-insight]')
  // Three notes pinned around the paper: what the rule chose, which figure mattered, where the decision went.
  function showInsights(run: LandingRun, delay: number) {
    run.insights.forEach(([ic, text, tone], i) => {
      const el = insightEls[i]
      el.className = `insight insight--${'abc'[i]} insight--${tone}`
      el.innerHTML = `<span class="insight__ic">${icon(ic)}</span><span>${esc(text)}</span>`
      later(() => el.classList.add('is-on'), delay + i * 180)
    })
  }
  const hashEl = $('[data-hash]')
  // A first visit sees the example already filled in; only the stamp moves. Chạy thử plays the whole run.
  function fillHero(k: number) {
    clearHero()
    const run = S().runs[k]
    input.value = run.q
    paperTitle.textContent = run.title
    hashEl.textContent = `sha256:${run.hash}`
    rows.forEach((r, i) => { r.querySelector('dd')!.innerHTML = run.rows[i]; r.classList.add('is-on') })
    pills.forEach((p) => p.classList.add('is-on'))
    later(() => seal.classList.add('is-on'), 600)
    showInsights(run, 900)
  }
  function runHero(k: number, typed = true) {
    clearHero()
    const run = S().runs[k]
    const show = () => {
      paperTitle.textContent = run.title
      hashEl.textContent = `sha256:${run.hash}`
      PHASES.forEach((idx, p) => later(() => {
        idx.forEach((i) => { rows[i].querySelector('dd')!.innerHTML = run.rows[i]; rows[i].classList.add('is-on') })
        pills[p].classList.add('is-on')
      }, 200 + p * 700))
      later(() => { seal.classList.add('is-on'); pills[3].classList.add('is-on') }, 200 + PHASES.length * 700)
      showInsights(run, 400 + PHASES.length * 700)
    }
    if (!typed || reduced) { input.value = run.q; show(); return }
    input.value = ''
    let n = 0
    const type = () => { input.value = run.q.slice(0, ++n); if (n < run.q.length) later(type, 22); else later(show, 150) }
    type()
  }
  $('[data-ask]').addEventListener('submit', (e) => {
    e.preventDefault()
    const text = input.value.trim()
    if (!text) return runHero(0)
    const k = pickRun(text, S().runs)
    if (k < 0) {
      // A question is answered in Hỏi đáp, like the in-app assistant; only a request is drafted here.
      input.value = ''
      $('#hoi-dap').scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
      return ask(text)
    }
    clearHero()
    runHero(k, false)
    input.value = text
  })
  function renderChips() {
    $('[data-chips]').innerHTML = S().chips.map((c, i) => `<button type="button" data-run="${i}">${esc(c)}</button>`).join('')
  }
  $('[data-chips]').addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-run]'); if (b) runHero(Number(b.dataset.run)) })
  function renderStats() {
    $('[data-stats]').innerHTML = S().stats.map(([n, t, ic]) => `<li><span class="stats__ic">${icon(ic)}</span><b>${esc(n)}</b><span>${esc(t)}</span></li>`).join('')
  }

  /* workflow */
  let proc: string | null = null, steps: LandingStep[] = [], cur = 0, flowTimer: ReturnType<typeof setInterval> | null = null
  const track = $('[data-flow-track]')
  const detail = $('[data-flow-detail]')
  const runBtn = $('[data-flow-run]')
  runBtn.classList.add('btn--glow')
  function renderProcTabs() {
    const keys = S().processes
    $('[data-proc-tabs]').innerHTML = keys.map((k, i) => `<button role="tab" aria-selected="${i === 0}" data-proc="${k}">${esc(PF.processes[k].name)}</button>`).join('')
    setProc(keys[0])
  }
  $('[data-proc-tabs]').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-proc]'); if (!b) return
    $$('[data-proc]').forEach((x) => x.setAttribute('aria-selected', String(x === b)))
    setProc(b.dataset.proc!)
  })
  function setProc(key: string) {
    stopFlow(); proc = key; steps = stepsOf(key, PF.processes)
    track.innerHTML = steps.map((s, i) => `
      <button class="node node--${s.kind}" style="--idx:${i}" data-step="${i}" aria-label="Bước ${i + 1}: ${esc(s.title)}">
        <span class="node__ic">${icon(s.icon)}</span>
        <span class="node__t">${esc(s.title)}</span>
        <span class="node__w">${esc(s.short)}</span>
      </button>`).join('')
    setStep(0, false)
  }
  track.addEventListener('click', (e) => { const n = (e.target as Element).closest<HTMLElement>('[data-step]'); if (n) { stopFlow(); setStep(Number(n.dataset.step)) } })
  function setStep(i: number, scroll = true) {
    detail.dataset.dir = i < cur ? 'prev' : 'next'
    cur = Math.max(0, Math.min(steps.length - 1, i))
    $$('.node', track).forEach((n, j) => { n.classList.toggle('is-on', j === cur); n.classList.toggle('is-past', j < cur) })
    const node = $$('.node', track)[cur]
    if (scroll && node) track.scrollTo({ left: node.offsetLeft - track.clientWidth / 2 + node.clientWidth / 2, behavior: reduced ? 'auto' : 'smooth' })
    const s = steps[cur]
    detail.innerHTML = `
      <div>
        <div class="fd__step">Bước ${cur + 1}/${steps.length} · ${esc(PF.processes[proc!].name)}</div>
        <h3 class="fd__title">${esc(s.title)}</h3>
        <span class="badge fd__who">${icon(({ start: 'file-text', user: 'user-check', ai: 'sparkles', rule: 'scale', gate: 'split', end: 'qr-code' } as Record<string, string | undefined>)[s.kind] ?? 'server')}${esc(s.who)}</span>
        <div class="fd__block"><b>Làm gì</b><p>${esc(s.does)}</p></div>
        <div class="fd__block"><b>Căn cứ</b><p>${esc(s.basis)}</p></div>
        <div class="fd__nav">
          <button class="btn btn--ghost btn--sm" data-nav="-1" ${cur === 0 ? 'disabled' : ''}>${icon('chevron-left')}Bước trước</button>
          <button class="btn btn--soft btn--sm" data-nav="1" ${cur === steps.length - 1 ? 'disabled' : ''}>Bước sau${icon('chevron-right')}</button>
        </div>
      </div>
      <div class="fd__vis">${visual(s.visual)}</div>`
  }
  detail.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-nav]'); if (b) { stopFlow(); setStep(cur + Number(b.dataset.nav)) } })
  function visual(v: LandingStepVisual) {
    switch (v.type) {
      case 'form': return `<div class="vis"><div class="vis__form">${v.fields.map(([k, val]) => `<div class="vis__field"><span>${esc(k)}</span><span class="ai">${esc(val)}</span></div>`).join('')}</div>
        <p class="vis__hint">${icon('sparkles')}Trợ lý điền từ lời mô tả; người gửi kiểm tra rồi tự bấm Gửi.</p></div>`
      case 'lookup': return `<div class="vis vis__lookup">${v.cards.map(([title, items]) => `<div class="vis__src"><h4>${icon('database')}${esc(title)}</h4><dl>${items.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl></div>`).join('')}</div>`
      case 'table': return `<div class="vis"><table><thead><tr>${v.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${v.rows.map((r, i) => `<tr class="${i === v.hit ? 'is-hit' : ''}">${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="vis__cap">Dòng tô vàng là dòng luật khớp với ${sector === 'dn' ? 'đề nghị' : 'hồ sơ'} này.</p></div>`
      case 'ai': return `<div class="vis vis__ai"><span class="avatar">${icon('sparkles')}</span><div><span class="status ${v.verdict === 'Hợp lệ' ? 'status--green' : 'status--amber'}">${esc(v.verdict)}</span><p>${esc(v.note)}</p><small>Gợi ý, không phải quyết định. Người duyệt tự bấm; Hộp đen ghi lại họ có làm theo gợi ý không.</small></div></div>`
      case 'gate': return `<div class="vis vis__gate"><div class="${v.pick === 'yes' ? 'is-pick' : ''}"><em>Có</em><b>${esc(v.yes)}</b></div><div class="${v.pick === 'no' ? 'is-pick' : ''}"><em>Không</em><b>${esc(v.no)}</b></div></div>`
      case 'review': return `<div class="vis vis__review"><div class="rv__head"><span>${esc(v.title)}</span><span class="status ${v.verdict === 'Hợp lệ' ? 'status--green' : 'status--amber'}">${esc(v.verdict)}</span></div>
        <div class="rv__body"><dl class="rv__facts">${v.facts.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>
        <p class="rv__ai">${icon('sparkles')}<span>Gợi ý của trợ lý: ${esc(v.note)}</span></p>
        <div class="rv__acts"><span class="rv__ok">Duyệt</span><span class="rv__more">Yêu cầu bổ sung</span><span class="rv__no">Từ chối</span></div></div></div>`
      case 'shot': return `<figure class="vis vis__shot" style="margin:0"><img src="${esc(v.src)}" alt="${esc(v.alt)}" loading="lazy" width="1440" height="900" /></figure>`
      case 'seal': return `<div class="vis vis__seal"><ul>${['Ai duyệt, lúc nào', 'Theo Điều nào, dòng luật nào', 'Số liệu người duyệt đã thấy', 'Có theo gợi ý của AI không', 'Băm cùng mắt xích trước trong sổ'].map((t) => `<li>${icon('check')}${t}</li>`).join('')}</ul><div class="mini-seal">ĐÃ NIÊM<br>PHONG<br>SHA-256</div></div>`
      case 'verify': return `<div class="vis vis__verify"><span class="ok">${icon('shield-check')}</span><div><b>Hợp lệ</b><small>Cấp lúc 12/11/2026 14:02 · chưa thu hồi · khớp sổ ghi</small><small>Trang kiểm tra công khai, không cần tài khoản</small></div></div>`
      default: return ''
    }
  }
  function stopFlow() { clearInterval(flowTimer!); flowTimer = null; runBtn.innerHTML = `${icon('play')}Chạy luồng` }
  runBtn.addEventListener('click', () => {
    runBtn.classList.remove('btn--glow')
    if (flowTimer) return stopFlow()
    setStep(0)
    const label = () => { runBtn.innerHTML = `${icon('x')}Dừng · ${cur + 1}/${steps.length}` }
    label()
    flowTimer = setInterval(() => { if (cur >= steps.length - 1) return stopFlow(); setStep(cur + 1); label() }, reduced ? 400 : 2000)
  })
  track.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); stopFlow(); setStep(cur + (e.key === 'ArrowRight' ? 1 : -1)); $$('.node', track)[cur].focus() }
  })

  /* link graph */
  const svg = $<SVGSVGElement>('[data-graph-svg]')
  const side = $('[data-graph-side]')
  const graphBox = $('.graph')
  const NS = 'http://www.w3.org/2000/svg'
  let G: LandingGraph | null = null, mode: 'select' | 'trace' | 'impact' | null = null, sel: string | null = null, traceTimers: ReturnType<typeof setTimeout>[] = []
  function renderGraph() {
    G = PF.graph[sector]
    const pos: Record<string, LandingPositionedNode> = Object.fromEntries(G.nodes.map(([id, kind, label, x, y]) => [id, { id, kind, label, x, y, ...sizeOf(label) }]))
    G.pos = pos
    const all = Object.values(pos)
    const curves = G.edges.map(([a, b]) => curveOf(pos[a], pos[b], all))
    let out = ''
    curves.forEach((c, i) => { out += `<path class="g-edge" data-e="${i}" d="${c.d}"/>` })
    G.edges.forEach(([, , rel], i) => {
      const l = curves[i].label
      if (l) out += `<text class="g-elabel" data-el="${i}" x="${l.mx.toFixed(1)}" y="${(l.my + 4).toFixed(1)}" text-anchor="middle" paint-order="stroke" stroke="white" stroke-width="5">${esc(rel)}</text>`
    })
    Object.values(pos).forEach((n) => {
      const [kindLabel, color] = PF.kinds[n.kind]
      out += `<g class="g-node" data-n="${n.id}" tabindex="0" role="button" aria-label="${esc(kindLabel)}: ${esc(n.label)}">
        <rect x="${n.x - n.w / 2}" y="${n.y - n.h / 2}" width="${n.w}" height="${n.h}" rx="12" stroke="${color}"/>
        <text class="g-kind" x="${n.x}" y="${n.y - 6}" text-anchor="middle" fill="${color}">${esc(kindLabel)}</text>
        <text x="${n.x}" y="${n.y + 14}" text-anchor="middle">${esc(n.label)}</text></g>`
    })
    svg.innerHTML = out
    $('[data-graph-legend]').innerHTML = [...new Set(G.nodes.map((n) => n[1]))].map((k) => `<li><i style="background:${PF.kinds[k][1]}"></i>${PF.kinds[k][0]}</li>`).join('')
    resetGraph()
  }
  function hot(nodeIds: Set<string>, edgeIdx: Set<number>) {
    $$<SVGElement>('.g-node', svg).forEach((g) => g.classList.toggle('is-hot', nodeIds.has(g.dataset.n!)))
    $$<SVGElement>('.g-edge', svg).forEach((l) => l.classList.toggle('is-hot', edgeIdx.has(Number(l.dataset.e))))
    $$<SVGElement>('.g-elabel', svg).forEach((t) => t.classList.toggle('is-hot', edgeIdx.has(Number(t.dataset.el))))
  }
  function neighbours(id: string) {
    const nodes = new Set([id]), edges = new Set<number>()
    G!.edges.forEach(([a, b], i) => { if (a === id || b === id) { nodes.add(a); nodes.add(b); edges.add(i) } })
    return { nodes, edges }
  }
  function clearTrace() { traceTimers.forEach(clearTimeout); traceTimers = [] }
  function resetGraph() {
    clearTrace(); mode = null; sel = null
    graphBox.classList.remove('is-focus', 'is-impact')
    $$<SVGElement>('.g-node', svg).forEach((g) => g.classList.remove('is-sel', 'is-hot'))
    hot(new Set(), new Set())
    side.innerHTML = `<div class="gs__kind" style="color:var(--blue)">Cách đọc</div>
      <h3 class="gs__title">Bấm một nút để xem nó nối với gì</h3>
      <p class="gs__hint">Mỗi nút là một thứ có thật trong tổ chức: một Điều quy chế, một dòng luật, một bước duyệt, một người, một văn bản. Mỗi cạnh là một quan hệ hệ thống tự ghi lại khi quy trình chạy.</p>
      <p class="gs__hint" style="margin-top:10px">Thử <b>Lần theo</b> để đi từ ${sector === 'dn' ? 'đề nghị' : 'hồ sơ'} ngược về căn cứ, hoặc <b>${esc(G!.impact.label)}?</b> để xem những gì sẽ đổi theo.</p>`
  }
  function selectNode(id: string) {
    clearTrace(); mode = 'select'; sel = id
    graphBox.classList.remove('is-impact'); graphBox.classList.add('is-focus')
    const { nodes, edges } = neighbours(id)
    hot(nodes, edges)
    $$<SVGElement>('.g-node', svg).forEach((g) => g.classList.toggle('is-sel', g.dataset.n === id))
    const n = G!.pos![id]
    const [kindLabel, color] = PF.kinds[n.kind]
    const list = G!.edges.map(([a, b, rel]) => a === id ? [rel, G!.pos![b]] : b === id ? [`← ${rel}`, G!.pos![a]] : null).filter(Boolean) as [string, LandingPositionedNode][]
    side.innerHTML = `<div class="gs__kind" style="color:${color}">${esc(kindLabel)}</div><h3 class="gs__title">${esc(n.label)}</h3>
      <ul class="gs__list">${list.map(([rel, o]) => `<li><em>${esc(rel)}</em><span>${esc(o.label)}</span></li>`).join('')}</ul>`
  }
  function trace() {
    resetGraph(); mode = 'trace'
    graphBox.classList.add('is-focus')
    const seen = new Set<string>(), edges = new Set<number>(), lines: string[] = []
    G!.trace.forEach((id, k) => traceTimers.push(setTimeout(() => {
      const prevEdge = G!.edges.findIndex(([a, b]) => (a === id && seen.has(b)) || (b === id && seen.has(a)))
      seen.add(id)
      if (prevEdge >= 0) {
        edges.add(prevEdge)
        const [a, b, rel] = G!.edges[prevEdge]
        lines.push(`<li><em>${esc(rel)}</em><span>${esc(G!.pos![a].label)} → ${esc(G!.pos![b].label)}</span></li>`)
      }
      hot(seen, edges)
      const g = $<SVGGraphicsElement>(`[data-n="${id}"]`, svg); g.classList.remove('is-pulse'); void g.getBBox(); g.classList.add('is-pulse')
      side.innerHTML = `<div class="gs__kind" style="color:var(--blue)">Lần theo</div><h3 class="gs__title">${esc(G!.pos![G!.trace[0]].label)}</h3>
        <ul class="gs__list">${lines.join('')}</ul>${k === G!.trace.length - 1 ? `<p class="gs__note">Từ một ${sector === 'dn' ? 'đề nghị' : 'hồ sơ'} lần về được tới Điều khoản, người duyệt và văn bản đã cấp.</p>` : ''}`
    }, reduced ? 0 : k * 380)))
  }
  function impact() {
    resetGraph(); mode = 'impact'
    graphBox.classList.add('is-focus', 'is-impact')
    const nodes = new Set(G!.impact.nodes)
    const edges = new Set(G!.edges.map(([a, b], i) => (nodes.has(a) && nodes.has(b) ? i : -1)).filter((i) => i >= 0))
    hot(nodes, edges)
    $$<SVGElement>('.g-node', svg).forEach((g) => g.classList.toggle('is-sel', g.dataset.n === G!.impact.from))
    side.innerHTML = `<div class="gs__kind" style="color:var(--amber)">Tác động thay đổi</div><h3 class="gs__title">${esc(G!.impact.label)}?</h3>
      <ul class="gs__list">${G!.impact.nodes.map((id) => `<li><em>${esc(PF.kinds[G!.pos![id].kind][0])}</em><span>${esc(G!.pos![id].label)}</span></li>`).join('')}</ul>
      <p class="gs__note">${G!.impact.text}</p>
      <button class="btn btn--soft btn--sm" style="margin-top:12px" data-sim>${icon('play')}Mô phỏng thay đổi</button>`
  }
  side.addEventListener('click', (e) => { if ((e.target as Element).closest('[data-sim]')) toast('Bản thật: chạy lại luật mới trên các đề nghị năm nay và cho xem đề nghị nào đổi người duyệt, trước khi triển khai.') })
  svg.addEventListener('click', (e) => { const g = (e.target as Element).closest<SVGElement>('.g-node'); if (g) selectNode(g.dataset.n!) })
  svg.addEventListener('keydown', (e) => { const g = (e.target as Element).closest<SVGElement>('.g-node'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectNode(g.dataset.n!) } })
  svg.addEventListener('pointerover', (e) => {
    const g = (e.target as Element).closest<SVGElement>('.g-node'); if (!g || mode) return
    graphBox.classList.add('is-focus'); const { nodes, edges } = neighbours(g.dataset.n!); hot(nodes, edges)
  })
  svg.addEventListener('pointerout', (e) => {
    if (mode || !(e.target as Element).closest('.g-node') || (e.relatedTarget as Element | null)?.closest?.('.g-node')) return
    graphBox.classList.remove('is-focus'); hot(new Set(), new Set())
  })
  $$('[data-graph]').forEach((b) => b.addEventListener('click', () => ({ trace, impact, reset: resetGraph })[b.dataset.graph as 'trace' | 'impact' | 'reset']()))

  /* product tour: pinned 4-chapter scroll storytelling on desktop, compact tabs on mobile */
  const TOUR_HOST = location.host || 'localhost:9080'
  const TOUR_META: { path: string; cap: string }[] = [
    { path: '/#/tong-quan', cap: 'Tổng quan của lãnh đạo · Số liệu 30 ngày & việc cần xử lý' },
    { path: '/#/viec', cap: 'Duyệt có số liệu · Gợi ý trợ lý & tác động ngân sách trước khi ký' },
    { path: '/#/khung-ve', cap: 'Khung vẽ quy trình · Mô tả tiếng Việt → BPMN/DMN chạy thử tại chỗ' },
    { path: '/#/hoi-dap', cap: 'Trợ lý trên màn hình · Hỏi đáp theo quyền xem, kèm trích dẫn' },
  ]
  const storyTourEl = $('[data-story-tour]')
  const schapters = $$('[data-schapter]')
  const shots = $$('[data-shot]')
  const mobileTourBtns = $$('.tour__tabs--mobile [data-tour]')
  const tourDots = $$('[data-tour-dots] button')
  const tourUrlEl = $('[data-tour-url]')
  const tourCapEl = $('[data-tour-caption]')
  let activeTour = 0
  function setTour(idx: number, scrollToChapter = false) {
    const next = Math.max(0, Math.min(TOUR_META.length - 1, idx))
    activeTour = next
    schapters.forEach((el, i) => {
      el.classList.toggle('is-active', i === next)
      el.classList.toggle('is-past', i < next)
    })
    shots.forEach((slide, i) => slide.classList.toggle('is-on', i === next))
    mobileTourBtns.forEach((b, i) => b.setAttribute('aria-selected', String(i === next)))
    tourDots.forEach((d, i) => d.classList.toggle('is-on', i === next))
    tourUrlEl.textContent = `${TOUR_HOST}${TOUR_META[next].path}`
    tourCapEl.textContent = TOUR_META[next].cap
    if (scrollToChapter && innerWidth > 960 && !reduced) {
      const target = schapters[next]
      const top = target.getBoundingClientRect().top + scrollY - innerHeight * (next === 3 ? 0.56 : 0.34)
      window.scrollTo({ top, behavior: 'smooth' })
    }
  }
  schapters.forEach((el, i) => {
    el.addEventListener('click', () => setTour(i, true))
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setTour(i, true) } })
  })
  mobileTourBtns.forEach((b) => b.addEventListener('click', () => setTour(Number(b.dataset.tour), false)))
  tourDots.forEach((b) => b.addEventListener('click', () => setTour(Number(b.dataset.tour), true)))
  $$('[data-tour-step]').forEach((b) => b.addEventListener('click', () => setTour((activeTour + Number(b.dataset.tourStep) + TOUR_META.length) % TOUR_META.length, true)))
  setTour(0, false)

  /* ledger demo */
  const chain = $('[data-chain]')
  const chainBtn = $('[data-chain-btn]')
  const chainMsg = $('[data-chain-msg]')
  let broken = false
  // ledger rows: [seq, hash, title, detail, detail after the edit]; the row with an edit is the one the visitor tampers with.
  function renderLedger() {
    const L = S().ledger
    const edit = L.findIndex((b) => b[4])
    chain.classList.toggle('is-broken', broken)
    chainMsg.parentElement!.classList.toggle('is-broken', broken)
    chain.innerHTML = L.map(([seq, h, title, detail, changed], i) => {
      const cls = i === edit ? 'blk blk--edit' : i > edit ? 'blk blk--after' : 'blk'
      const code = broken && i > edit ? `${seq} · ✕ lệch` : `${seq} · ${h}`
      return `<div class="${cls}"><code>${esc(code)}</code><b>${esc(title)}</b><small>${esc(broken && changed ? changed : detail)}</small></div>`
    }).join('')
    chainMsg.textContent = broken
      ? `Phát hiện sửa sổ từ ${L[edit][0]}: ${L.length - edit - 1} mắt xích sau không còn khớp.`
      : `Chuỗi nguyên vẹn: ${L.length}/${L.length} mắt xích khớp.`
    chainBtn.textContent = broken ? 'Khôi phục' : `Thử sửa khối ${L[edit][0]} (${S().ledgerEdit})`
  }
  chainBtn.addEventListener('click', () => { broken = !broken; renderLedger() })

  /* chat */
  const log = $('[data-chat-log]')
  const chatInput = $<HTMLInputElement>('#chat-input')
  let chatBusy = false
  const scrollLog = () => log.scrollTo({ top: log.scrollHeight, behavior: reduced ? 'auto' : 'smooth' })
  function bubble(cls: string, inner: string) { const d = document.createElement('div'); d.className = `msg ${cls}`; d.innerHTML = inner; log.append(d); scrollLog(); return d }
  function resetChat() {
    log.innerHTML = ''
    bubble('msg--ai', `Chào bạn. Tôi trả lời bằng ${sector === 'dn' ? 'quy chế, luật và quy trình' : 'luật điều kiện và quy trình'} của ${esc(orgOf(sector).toLowerCase())}, kèm nguồn. Thử một câu gợi ý.`)
    $('[data-chat-sug]').innerHTML = S().chat.map((c, i) => `<button type="button" data-q="${i}" class="${c.lock ? 'is-lock' : ''}">${icon(c.lock ? 'lock' : 'message-circle')}<span>${esc(c.q)}</span></button>`).join('')
  }
  function answer(item: Partial<LandingChatItem>) {
    if (item.lock) {
      return bubble('msg--lock', `Câu này cần số liệu nội bộ; chỉ người có quyền mới xem được. Đăng nhập bằng <b>${esc(item.lock)}</b> để hỏi lại, câu hỏi được giữ nguyên.<br><button class="btn btn--primary btn--sm" data-account="${esc(item.lock)}">${icon('log-in')}Đăng nhập bằng ${esc(item.lock)}</button>`)
    }
    if (!item.a) return bubble('msg--ai', 'Trong bản minh họa, trợ lý chỉ trả lời các câu gợi ý. Đăng nhập để hỏi trên dữ liệu thật của tổ chức.')
    bubble('msg--ai', `${esc(item.a)}<div class="msg__src">${item.src!.map((s) => `<span>${esc(s)}</span>`).join('')}</div><span class="msg__by">${esc(item.by)}</span>`)
  }
  function ask(text: string, item?: Partial<LandingChatItem>) {
    if (chatBusy || !text.trim()) return
    chatBusy = true
    bubble('msg--me', esc(text))
    const typing = bubble('msg--ai typing', '<i></i><i></i><i></i>')
    setTimeout(() => { typing.remove(); answer(item ?? matchAnswer(text, S().chat)); chatBusy = false }, reduced ? 0 : 750)
  }
  $('[data-chat-sug]').addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-q]'); if (b) { const item = S().chat[Number(b.dataset.q)]; ask(item.q, item) } })
  $('[data-chat-form]').addEventListener('submit', (e) => { e.preventDefault(); ask(chatInput.value); chatInput.value = '' })

  /* words demo */
  const DEFAULT_WORDS: LandingWords = { org: 'Tổ chức của bạn', hopViec: 'Việc cần làm', deNghi: 'Đề nghị', vanBan: 'Văn bản', donVi: 'Đơn vị', hoSo: 'Hồ sơ' }
  // On the running sample the "default" side shows this deployment's own words.
  function defaultWords(): LandingWords {
    if (sector !== RUNNING || !org) return DEFAULT_WORDS
    const own = Object.fromEntries(Object.keys(DEFAULT_WORDS).filter((k) => (org.terms as Record<string, string | undefined>)?.[k]).map((k) => [k, (org.terms as Record<string, string>)[k].charAt(0).toLocaleUpperCase('vi') + (org.terms as Record<string, string>)[k].slice(1)]))
    return { ...DEFAULT_WORDS, ...own, org: org.orgName || DEFAULT_WORDS.org }
  }
  function applyWords(key: string, flash = true) {
    $$('[data-words]').forEach((x) => x.setAttribute('aria-selected', String(x.dataset.words === key)))
    const set = key === 'goi' ? S().words : defaultWords()
    $('[data-word-org]').textContent = set.org
    $$('[data-word]').forEach((el) => {
      const next = set[el.dataset.word!]
      if (el.textContent === next) return
      el.textContent = next!
      if (flash) { el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash'); setTimeout(() => el.classList.remove('is-flash'), 900) }
    })
  }
  $$('[data-words]').forEach((b) => b.addEventListener('click', () => applyWords(b.dataset.words!)))

  /* two views of the workflow section */
  $$('[data-view-btn]').forEach((b) => b.addEventListener('click', () => {
    $$('[data-view-btn]').forEach((x) => x.setAttribute('aria-selected', String(x === b)))
    $$('[data-view]').forEach((v) => { v.hidden = v.dataset.view !== b.dataset.viewBtn })
    if (b.dataset.viewBtn !== 'steps') stopFlow()
  }))

  /* scroll choreography: hairline progress, sliding nav pill, subtle depth, pinned story chapters */
  const ACCENT_MAP: Record<string, [string, string, string]> = {
    blue: ['var(--blue)', 'var(--blue-deep)', 'var(--blue-tint)'],
    sky: ['var(--brand-500)', 'var(--blue-deep)', 'var(--sky-tint)'],
    green: ['var(--green)', 'var(--green)', 'var(--green-tint)'],
    violet: ['var(--violet)', 'var(--violet)', 'var(--violet-tint)'],
    gold: ['var(--gold-500)', 'var(--gold-text)', 'var(--gold-50)'],
  }
  const headerEl = $('#top')
  const scrollBar = $('[data-scroll-bar]')
  const navPill = $('[data-nav-pill]')
  const navLinks = $$('[data-nav]')
  const heroStage = $('[data-hero-stage]')
  const scrollCue = $('[data-scroll-cue]')
  const problemBox = $('[data-problem-scrub]')
  const chapters = $$('[data-chapter]')
  let lastY = scrollY

  function positionNavPill(activeId: string | undefined) {
    const target = navLinks.find((a) => a.dataset.nav === activeId)
    navLinks.forEach((a) => a.classList.toggle('is-active', a === target))
    if (!target || innerWidth <= 1180) { navPill.classList.remove('is-shown'); return }
    navPill.style.width = `${target.offsetWidth}px`
    navPill.style.transform = `translate3d(${target.offsetLeft}px, -50%, 0)`
    navPill.classList.add('is-shown')
  }

  function syncActiveChrome() {
    if (!document.contains(headerEl)) return
    const y = scrollY
    if (Math.abs(y - lastY) > 6) { html.classList.toggle('is-down', y > lastY && y > 160); lastY = y }
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight)
    const pct = Math.min(1, Math.max(0, y / maxScroll))
    scrollBar.style.transform = `scaleX(${pct.toFixed(4)})`
    headerEl.classList.toggle('is-scrolled', y > 12)
    if (scrollCue) scrollCue.classList.toggle('is-gone', y > 90)

    const probe = y + innerHeight * 0.36
    let activeChapter = chapters[0]
    for (const ch of chapters) {
      if (ch.getBoundingClientRect().top + y <= probe) activeChapter = ch
    }
    if (activeChapter) {
      const [acc, ink, tint] = ACCENT_MAP[activeChapter.dataset.acc || 'blue'] ?? ACCENT_MAP.blue
      html.style.setProperty('--active-acc', acc)
      html.style.setProperty('--active-acc-ink', ink)
      html.style.setProperty('--active-acc-tint', tint)
      positionNavPill(activeChapter.dataset.chapter)
    }
    if (reduced) return

    if (heroStage) heroStage.style.setProperty('--hero-p', Math.min(1, Math.max(0, y / 560)).toFixed(3))
    if (problemBox && problemBox.offsetParent !== null) {
      const r = problemBox.getBoundingClientRect()
      const pp = Math.min(1, Math.max(0, (innerHeight * 0.92 - r.top) / (innerHeight * 0.62)))
      problemBox.style.setProperty('--p', pp.toFixed(3))
    }
    if (innerWidth > 960 && storyTourEl && schapters.length) {
      const tr = storyTourEl.getBoundingClientRect()
      const total = Math.max(1, tr.height - innerHeight * 0.42)
      const progressed = Math.min(1, Math.max(0, (innerHeight * 0.24 - tr.top) / total))
      const bestIdx = Math.min(schapters.length - 1, Math.floor(progressed * schapters.length))
      schapters.forEach((el, i) => {
        const segStart = i / schapters.length
        const segLen = 1 / schapters.length
        el.style.setProperty('--cp', Math.min(1, Math.max(0, (progressed - segStart) / segLen)).toFixed(3))
      })
      if (bestIdx !== activeTour) setTour(bestIdx, false)
    }
  }

  let ticking = false
  function onScroll() {
    if (ticking) return
    ticking = true
    requestAnimationFrame(() => { syncActiveChrome(); ticking = false })
  }
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('resize', onScroll, { passive: true })

  /* roles */
  function renderRoles() {
    if (!S().roles || !$('[data-roles]')) return
    $('[data-roles]').innerHTML = S().roles!.map(([title, text, account, ic]) => `
      <article class="card role"><span class="role__icon">${icon(ic)}</span><h3>${esc(title)}</h3><p>${esc(text)}</p>
        <button class="btn btn--soft btn--sm" data-account="${esc(account)}">${icon('log-in')}${esc(account)}</button></article>`).join('')
  }

  /* copy the start command */
  $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    const text = b.dataset.copy!
    try { await navigator.clipboard.writeText(text) } catch {
      // Plain http on a LAN address has no Clipboard API: copy through a selected textarea instead.
      const ta = Object.assign(document.createElement('textarea'), { value: text })
      document.body.append(ta); ta.select()
      const ok = document.execCommand('copy'); ta.remove()
      if (!ok) return toast(`Chưa chép được, hãy chép tay: ${text}`)
    }
    const label = b.innerHTML
    b.innerHTML = `${icon('check')}Đã chép`
    setTimeout(() => { b.innerHTML = label }, 2000)
  }))

  /* reveal on scroll + arrival wake-ups */
  if ('IntersectionObserver' in window && !reduced) {
    const io = new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target) }
    }), { threshold: 0.04, rootMargin: '0px 0px -6% 0px' })
    $$('.reveal').forEach((el) => io.observe(el))

    const wakeFlow = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) { track.classList.add('is-awake'); wakeFlow.disconnect() }
    }, { threshold: 0.35 })
    wakeFlow.observe(track)

    const wakeChain = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) { chain.classList.add('is-scanned'); wakeChain.disconnect() }
    }, { threshold: 0.45 })
    wakeChain.observe(chain)
  } else {
    $$('.reveal').forEach((el) => el.classList.add('is-in'))
  }

  setSector(sector)
  syncActiveChrome()
}

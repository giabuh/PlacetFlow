// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Undo2,
  Redo2,
  Play,
  ChevronRight,
  Plus,
  PanelLeftClose,
  GripVertical,
  FileInput,
  ClipboardCheck,
  UserPen,
  Split,
  BookOpenCheck,
  Database,
  StickyNote,
  Flag,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  CircleCheck,
  TriangleAlert,
  Search,
  X,
  Settings2,
  Trash2,
  UsersRound,
  RotateCcw,
  Eye,
  PenLine,
  LockKeyhole,
  MousePointer2,
  Scan,
  HelpCircle,
  Save,
  CornerDownLeft,
  SlidersHorizontal,
  LayoutList,
  type LucideIcon,
} from 'lucide-react'
import '../web/src/fonts.ts'
import '../web/src/theme.css'
import logo from '../web/public/logo.svg?inline'
import { portsOf, NOTE_SIZE, nextId, usedIds, PREFIX } from '../web/src/features/canvas/model/contract.ts'
import { connectOps, removeOps, cannotRemove } from '../web/src/features/canvas/model/ops.ts'
import { titleOf } from '../web/src/features/canvas/model/blocks.ts'
import {
  addFieldOps,
  patchFieldOps,
  removeFieldOps,
  moveFieldOps,
} from '../web/src/features/canvas/model/form-fields.ts'
import { Board, OldInspector, canvas } from './bridge.tsx'
import {
  visibleFields,
  store,
  roles,
  patch,
  portLabel,
  dispatch,
  save,
  seed,
  firstApproval,
  check,
  type CanvasGraph,
  type CanvasNode,
} from './model.ts'
import { Simulation } from './simulation.tsx'
import { Create } from './create.tsx'
import './studio.css'

type Tool = [string, string, LucideIcon, string]
const tools: Tool[] = [
  ['staff', 'Nhập thông tin', UserPen, 'people'],
  ['approval', 'Phê duyệt', ClipboardCheck, 'people'],
  ['revise', 'Trả lại bổ sung', CornerDownLeft, 'people'],
  ['branch', 'Rẽ nhánh', Split, 'logic'],
  ['rule', 'Áp dụng quy tắc', BookOpenCheck, 'logic'],
  ['lookup', 'Tra cứu dữ liệu', Database, 'logic'],
  ['end', 'Kết thúc', Flag, 'more'],
  ['note', 'Ghi chú', StickyNote, 'more'],
]
const glyph = (kind: string) => tools.find((t) => t[0] === kind)?.[2] ?? FileInput
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd')
const subscribe = (fn: () => void) => store.onChange(fn)
function ToolButton({ tool, after }: { tool: Tool; after: () => void }) {
  const [kind, name, Icon, group] = tool
  const canDrag = kind !== 'note' && kind !== 'end'
  function place() {
    if (kind === 'note') {
      const pos = canvas?.viewCentre() ?? { x: 0, y: 0 },
        g = store.get().graph
      const note = {
        id: nextId(usedIds(g), PREFIX.note),
        text: '',
        position: { x: Math.round(pos.x - NOTE_SIZE.w / 2), y: Math.round(pos.y - NOTE_SIZE.h / 2) },
        size: { ...NOTE_SIZE },
        attachedTo: null,
        linkId: null,
      }
      dispatch([{ op: 'setProcess', path: 'notes', value: [...g.notes, note] }])
      setTimeout(
        () => document.querySelectorAll<HTMLTextAreaElement>('.pf-board textarea').item(g.notes.length)?.focus(),
        100,
      )
    } else {
      canvas?.pick(kind)
      after()
    }
  }
  const drag = useRef({ x: 0, y: 0, down: false, moved: false })
  return (
    <button
      className={'pf-tool ' + group}
      onPointerDown={(e) => {
        if (e.button !== 0 || !canDrag) return
        drag.current = { x: e.clientX, y: e.clientY, down: true, moved: false }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (d.down && !d.moved && Math.hypot(d.x - e.clientX, d.y - e.clientY) > 4) {
          d.moved = true
          canvas?.drag({ kind, event: e.nativeEvent, card: e.currentTarget })
        }
      }}
      onPointerUp={() => (drag.current.down = false)}
      onPointerCancel={() => (drag.current.down = false)}
      onClick={(e) => {
        if (!e.detail || !drag.current.moved) place()
      }}
    >
      <span className="pf-tile">
        <Icon />
      </span>
      {name}
      {canDrag ? <GripVertical className="pf-grip" /> : <Plus className="pf-grip" />}
    </button>
  )
}
function Palette({ toggle, after }: { toggle: () => void; after: () => void }) {
  const [q, query] = useState('')
  const list = tools.filter((t) => fold(t[1]).includes(fold(q)))
  return (
    <div className="pf-tools">
      <div className="pf-row">
        <h2>Thêm bước</h2>
        <button className="pf-icon" onClick={toggle} aria-label="Thu gọn thư viện">
          <PanelLeftClose />
        </button>
      </div>
      <div className="pf-search">
        <Search />
        <input aria-label="Tìm bước" value={q} onChange={(e) => query(e.target.value)} placeholder="Tìm bước…" />
      </div>
      {['people', 'logic', 'more'].map(
        (group, i) =>
          list.some((t) => t[3] === group) && (
            <div key={group}>
              <h3>{['Con người', 'Điều kiện và dữ liệu', 'Khác'][i]}</h3>
              {list
                .filter((t) => t[3] === group)
                .map((t) => (
                  <ToolButton key={t[0]} tool={t} after={after} />
                ))}
            </div>
          ),
      )}
      {!list.length && <p>Không có bước phù hợp.</p>}
      <div className="pf-tip">
        <MousePointer2 />
        <p>Kéo bước vào đường nối để chèn giữa hai bước.</p>
      </div>
    </div>
  )
}
function Edit({
  value,
  commit,
  label,
  multi = false,
  allowEmpty = false,
}: {
  value: string
  commit: (v: string) => void
  label: string
  multi?: boolean
  allowEmpty?: boolean
}) {
  const [v, set] = useState(value)
  useEffect(() => set(value), [value])
  const props = {
    'aria-label': label,
    value: v,
    maxLength: multi ? 500 : 90,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(e.target.value),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !multi && !e.nativeEvent.isComposing) e.currentTarget.blur()
      if (e.key === 'Escape') {
        set(value)
        e.stopPropagation()
      }
    },
    onBlur: () => {
      const next = v.trim()
      if ((allowEmpty || next) && value !== next) commit(next)
      else set(value)
    },
  }
  return multi ? <textarea {...props} placeholder="Người thực hiện cần chú ý điều gì?" /> : <input {...props} />
}
function RouteFields({ g, n }: { g: CanvasGraph; n: CanvasNode }) {
  if (!portsOf(n).length) return null
  return (
    <div className="pf-section">
      <h3>Tiếp theo đi đâu?</h3>
      {portsOf(n).map((p) => {
        const edge = g.edges.find((e) => e.source === n.id && e.port === p)
        return (
          <label key={p} className="pf-route">
            <span className={'pf-tag ' + (p === 'duyet' ? 'yes' : p === 'tu-choi' ? 'no' : '')}>
              {portLabel(p)}
            </span>
            <ArrowRight />
            <select
              aria-label={'Sau khi ' + portLabel(p)}
              value={edge?.target ?? ''}
              onChange={(e) => {
                if (e.target.value) dispatch(connectOps(g, { source: n.id, port: p, target: e.target.value }))
                else if (edge) dispatch([{ op: 'removeEdge', id: edge.id }])
              }}
            >
              <option value="">Chọn bước</option>
              {g.nodes
                .filter((x) => x.kind !== 'start' && x.id !== n.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </label>
        )
      })}
    </div>
  )
}
function Fields({ g, n }: { g: CanvasGraph; n: CanvasNode }) {
  if (n.kind !== 'start' && n.kind !== 'staff') return null
  return (
    <div className="pf-section">
      <h3>Cần điền thông tin gì?</h3>
      {n.props.fields.map((f, i) => (
        <div className="pf-field" key={f.id}>
          <Edit
            label={'Tên trường ' + (i + 1)}
            value={f.name}
            commit={(name) => dispatch(patchFieldOps(n, i, { name }))}
          />
          <div className="pf-row">
            <small>
              {({ string: 'Văn bản', long: 'Số', enum: 'Chọn một' } as Record<string, string>)[f.type] || f.type}
            </small>
            <label className="pf-inline">
              <input
                type="checkbox"
                disabled={f.id === 'title'}
                checked={f.required}
                onChange={(e) => dispatch(patchFieldOps(n, i, { required: e.target.checked }))}
              />
              Bắt buộc
            </label>
            <button
              className="pf-icon"
              disabled={i === 0}
              aria-label={'Đưa lên ' + f.name}
              onClick={() => dispatch(moveFieldOps(n, i, i - 1))}
            >
              <ArrowUp />
            </button>
            <button
              className="pf-icon"
              disabled={i === n.props.fields.length - 1}
              aria-label={'Đưa xuống ' + f.name}
              onClick={() => dispatch(moveFieldOps(n, i, i + 1))}
            >
              <ArrowDown />
            </button>
            <button
              className="pf-icon"
              disabled={f.id === 'title'}
              aria-label={'Xóa ' + f.name}
              onClick={() => dispatch(removeFieldOps(n, i))}
            >
              <Trash2 />
            </button>
          </div>
          {f.type === 'enum' &&
            f.values?.map((v, k) => (
              <Edit
                key={v.id}
                value={v.name}
                label={'Lựa chọn ' + (k + 1)}
                commit={(name) =>
                  dispatch(
                    patchFieldOps(n, i, { values: f.values?.map((a) => (a.id === v.id ? { ...a, name } : a)) }),
                  )
                }
              />
            ))}
        </div>
      ))}
      <div className="pf-inline">
        <button className="pf-btn" onClick={() => dispatch(addFieldOps(g, n, 'string'))}>
          <Plus />
          Văn bản
        </button>
        <button className="pf-btn" onClick={() => dispatch(addFieldOps(g, n, 'long'))}>
          <Plus />
          Số
        </button>
      </div>
    </div>
  )
}
function Inspector({
  g,
  n,
  old,
  setOld,
  close,
  setup,
  preview,
}: {
  g: CanvasGraph
  n: CanvasNode
  old: boolean
  setOld: (v: boolean) => void
  close: () => void
  setup: boolean
  preview: () => void
}) {
  const Icon = glyph(n.kind)
  const editable = ['start', 'approval', 'staff', 'end'].includes(n.kind)
  const groups =
    n.kind === 'start' ? g.process.starters : n.kind === 'staff' || n.kind === 'approval' ? n.props.groups : null
  const assigned = n.kind === 'start' || n.kind === 'staff' || n.kind === 'approval'
  const advancedAssignment =
    (n.kind === 'staff' || n.kind === 'approval') && (!!n.props.groupFrom || (groups?.length ?? 0) > 1)
  const fee = g.nodes.some((x) => x.kind === 'start' && x.props.fields.some((f) => f.id === 'fee'))
  const visible = visibleFields(g, n)
  const update = (path: string, value: unknown) => dispatch([patch(n.id, path, value)])
  return (
    <>
      <div className="pf-sidehead">
        <div className="pf-row">
          <span className="pf-eyebrow">
            <SlidersHorizontal />
            Cấu hình bước
          </span>
          <button className="pf-icon" aria-label="Đóng cấu hình" onClick={close}>
            <X />
          </button>
        </div>
        <div className="pf-ident">
          <span className="pf-tile">
            <Icon />
          </span>
          <div>
            <h2>{n.name}</h2>
            <small>{titleOf(n.kind)}</small>
          </div>
        </div>
        {editable && (
          <div className="pf-switch">
            <button aria-pressed={!old} onClick={() => setOld(false)}>
              Cơ bản
            </button>
            <button aria-pressed={old} onClick={() => setOld(true)}>
              Nâng cao
            </button>
          </div>
        )}
      </div>
      <div className="pf-scroll">
        {old || !editable ? (
          <>
            <small className="pf-caption">Bảng hiện tại · Dữ liệu và vai trò mô phỏng</small>
            <OldInspector id={n.id} close={close} setup={setup} />
          </>
        ) : (
          <>
            <label className="pf-label">
              Tên bước
              <Edit label="Tên bước" value={n.name} commit={(v) => update('name', v)} />
            </label>
            {assigned && (
              <>
                <label className="pf-label">
                  {n.kind === 'start' ? 'Ai được bắt đầu?' : 'Ai thực hiện?'}
                  <span className="pf-with-icon">
                    <UsersRound />
                    <select
                      disabled={advancedAssignment}
                      aria-label="Nhóm thực hiện"
                      value={!advancedAssignment && groups?.length === 1 ? groups[0] : ''}
                      onChange={(e) =>
                        n.kind === 'start'
                          ? dispatch([{ op: 'setProcess', path: 'process.starters', value: [e.target.value] }])
                          : dispatch([
                              patch(n.id, 'props.groups', [e.target.value]),
                              patch(n.id, 'props.groupFrom', null),
                            ])
                      }
                    >
                      <option value="" disabled>
                        {advancedAssignment ? 'Đổi phân công trong Nâng cao' : 'Chọn nhóm'}
                      </option>
                      {roles.map((r) => (
                        <option key={r.ma} value={r.ma}>
                          {r.ten}
                        </option>
                      ))}
                    </select>
                  </span>
                </label>
                <label className="pf-label">
                  Hướng dẫn xử lý
                  <Edit
                    label="Hướng dẫn xử lý"
                    multi
                    allowEmpty
                    value={n.doc || ''}
                    commit={(v) => update('doc', v)}
                  />
                </label>
              </>
            )}
            {n.kind === 'end' && (
              <label className="pf-label">
                Kết quả
                <select value={n.props.outcome} onChange={(e) => update('props.outcome', e.target.value)}>
                  <option value="approved">Thành công</option>
                  <option value="rejected">Từ chối</option>
                </select>
              </label>
            )}
            <Fields n={n} g={g} />
            <RouteFields g={g} n={n} />
            {n.kind === 'approval' && (
              <div className="pf-section">
                <h3>Người duyệt nhìn thấy gì?</h3>
                <div className="pf-info" aria-live="polite">
                  <LockKeyhole />
                  <div>
                    {visible.map((f) => f.name).join(' · ') || 'Chưa có trường dùng chung.'}
                    {fee && (
                      <small className={visible.some((f) => f.id === 'fee') ? '' : 'pf-alert'}>
                        {visible.some((f) => f.id === 'fee')
                          ? 'Chỉ Kế toán thấy học phí ở bước duyệt mẫu.'
                          : 'Nhóm này không thấy học phí. Hãy kiểm tra xem họ có đủ thông tin để duyệt.'}
                      </small>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <div className="pf-bottom">
        <button className="pf-btn" onClick={preview}>
          <Eye />
          Xem trước bước
        </button>
        <button
          className="pf-icon"
          aria-label="Xóa bước"
          disabled={!!cannotRemove(g, [n.id])}
          onClick={() => dispatch(removeOps(g, [n.id]))}
        >
          <Trash2 />
        </button>
      </div>
    </>
  )
}
function App() {
  const state = useSyncExternalStore(subscribe, store.get)
  const { graph: g, selection } = state
  const active = selection.length === 1 ? g.nodes.find((n) => n.id === selection[0]) : undefined
  const [old, setOld] = useState(false),
    [setup, setSetup] = useState(false)
  const [toolsOpen, setTools] = useState(() => innerWidth > 1150)
  const [panel, panelSet] = useState(() => innerWidth >= 850)
  const [mode, show] = useState(''),
    [status, saved] = useState(() => save(g)),
    [notice, tell] = useState('')
  const [naming, rename] = useState(false)
  const issues = check(g)
  const select = (id: string, advanced = false) => {
    store.select(id)
    setOld(advanced)
    setSetup(advanced)
    panelSet(true)
    if (innerWidth < 1150) setTools(false)
  }
  useEffect(() => {
    saved(save(g))
  }, [g])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => tell(''), 3400)
    return () => clearTimeout(t)
  }, [notice])
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      if (mode || document.querySelector('dialog[open],[aria-modal=true]') || e.defaultPrevented) return
      if (e.key === 'Escape') {
        panelSet(false)
        if (innerWidth < 1150) setTools(false)
        return
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'z' &&
        !(e.target as HTMLElement).closest('input,textarea,select,[contenteditable]')
      ) {
        e.preventDefault()
        if (e.shiftKey) store.redo()
        else store.undo()
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [mode])
  const edge = g.edges.find((e) => e.id === selection[0])
  const close = () => panelSet(false)
  const outline = () => {
    store.clear()
    panelSet(true)
    if (innerWidth < 1150) setTools(false)
  }
  const openGraph = (next: CanvasGraph) => {
    show('')
    store.swap(next)
    select(firstApproval())
    setTimeout(() => canvas?.fit(), 130)
  }
  return (
    <div className="pf-app">
      <header className="pf-header">
        <span className="pf-brand">
          <img src={logo} alt="" />
          PlacetFlow
        </span>
        <span className="pf-crumb">
          <ChevronRight />
          Quy trình
          <ChevronRight />
        </span>
        {naming ? (
          <form
            className="pf-title"
            onSubmit={(e) => {
              e.preventDefault()
              ;(e.currentTarget.elements[0] as HTMLInputElement).blur()
            }}
          >
            <input
              autoFocus
              aria-label="Tên quy trình"
              defaultValue={g.process.name}
              onBlur={(e) => {
                if (e.target.value.trim())
                  dispatch([{ op: 'setProcess', path: 'process.name', value: e.target.value.trim() }])
                rename(false)
              }}
            />
          </form>
        ) : (
          <button className="pf-title" onClick={() => rename(true)}>
            <b>{g.process.name}</b>
            <PenLine />
          </button>
        )}
        <span className="pf-draft">Bản nháp</span>
        <div className="pf-history">
          <button
            className="pf-icon"
            title="Hoàn tác"
            aria-label="Hoàn tác"
            disabled={!state.canUndo}
            onClick={() => store.undo()}
          >
            <Undo2 />
          </button>
          <button
            className="pf-icon"
            title="Làm lại"
            aria-label="Làm lại"
            disabled={!state.canRedo}
            onClick={() => store.redo()}
          >
            <Redo2 />
          </button>
        </div>
        <button className="pf-btn pf-new" aria-label="Tạo mới" onClick={() => show('create')}>
          <Plus />
          <span>Tạo mới</span>
        </button>
        <button className="pf-btn pf-reset" onClick={() => show('reset')}>
          <RotateCcw />
          Về mẫu
        </button>
        <button className="pf-btn pf-primary" onClick={() => show('run')}>
          <Play />
          Chạy thử
        </button>
      </header>
      <main className="pf-work">
        {toolsOpen && (
          <Palette
            toggle={() => setTools(false)}
            after={() => {
              if (innerWidth < 1150) setTools(false)
              panelSet(true)
              setOld(false)
              setSetup(false)
            }}
          />
        )}
        <div className="pf-center">
          <div className="pf-bar">
            {!toolsOpen && (
              <button
                className="pf-btn"
                onClick={() => {
                  setTools(true)
                  if (innerWidth < 1150) close()
                }}
              >
                <Plus />
                Thêm bước
              </button>
            )}
            <button className="pf-btn" onClick={outline}>
              <LayoutList />
              {g.nodes.length} bước
            </button>
            <button className="pf-icon" aria-label="Vừa khung" onClick={() => canvas?.fit()}>
              <Scan />
            </button>
            <button className="pf-icon" aria-label="Hướng dẫn" onClick={() => show('help')}>
              <HelpCircle />
            </button>
            {active && !panel && (
              <button className="pf-btn" onClick={() => panelSet(true)}>
                <Settings2 />
                Cấu hình
              </button>
            )}
          </div>
          <div className="pf-viewport">
            <Board open={select} notify={tell} />
          </div>
          <div className="pf-status">
            <button className={issues.length ? 'pf-alert' : ''} onClick={outline}>
              {issues.length ? <TriangleAlert /> : <CircleCheck />}
              {issues.length ? issues.length + ' mục cần xem' : 'Đủ bước để chạy thử'}
            </button>
            <span>
              <Save />
              {status ? 'Đã lưu trên máy' : 'Chỉ lưu trong phiên'}
            </span>
          </div>
        </div>
        {panel && (
          <aside className="pf-inspector">
            {active ? (
              <Inspector
                key={active.id}
                g={g}
                n={active}
                close={close}
                old={old}
                setup={setup}
                setOld={(v) => {
                  setOld(v)
                  setSetup(false)
                }}
                preview={() => show('preview')}
              />
            ) : (
              <>
                <div className="pf-sidehead pf-row">
                  <h2>{edge ? 'Đường nối' : 'Các bước trong quy trình'}</h2>
                  <button className="pf-icon" aria-label="Đóng" onClick={close}>
                    <X />
                  </button>
                </div>
                <div className="pf-scroll">
                  {edge && (
                    <div className="pf-section">
                      <p>
                        {g.nodes.find((n) => n.id === edge.source)?.name} →{' '}
                        {g.nodes.find((n) => n.id === edge.target)?.name}
                      </p>
                      <button className="pf-btn" onClick={() => dispatch([{ op: 'removeEdge', id: edge.id }])}>
                        <Trash2 />
                        Gỡ đường nối
                      </button>
                    </div>
                  )}
                  {issues.map((i, k) => (
                    <button key={k} className="pf-problem" onClick={() => select(i.id)}>
                      <TriangleAlert />
                      {i.text}
                    </button>
                  ))}
                  {g.nodes.map((n) => {
                    const I = glyph(n.kind)
                    return (
                      <button
                        key={n.id}
                        className="pf-step"
                        onClick={() => {
                          select(n.id)
                          canvas?.revealNode(n.id)
                        }}
                      >
                        <I />
                        {n.name}
                        <ChevronRight />
                      </button>
                    )
                  })}
                  <button className="pf-btn" onClick={() => show('reset')}>
                    <RotateCcw />
                    Khôi phục mẫu
                  </button>
                </div>
              </>
            )}
          </aside>
        )}
      </main>
      {notice && (
        <div className="pf-toast" role="status">
          {notice}
        </div>
      )}
      {mode === 'create' ? (
        <Create close={() => show('')} open={openGraph} />
      ) : (
        mode && (
          <Simulation
            graph={g}
            mode={mode}
            active={active}
            close={() => show('')}
            select={select}
            restore={() => openGraph(seed())}
          />
        )
      )}
    </div>
  )
}
createRoot(document.getElementById('studio')!).render(<App />)

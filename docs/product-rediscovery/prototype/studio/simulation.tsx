// SPDX-License-Identifier: Apache-2.0
import { useRef, useEffect, useState } from 'react'
import {
  X,
  ArrowRight,
  TriangleAlert,
  Check,
  LockKeyhole,
  RotateCcw,
  ClipboardCheck,
  Monitor,
  Flag,
} from 'lucide-react'
import { visibleFields, check, roleLabel, portLabel, type CanvasGraph, type CanvasNode } from './model.ts'
import { portsOf } from '../web/src/features/canvas/model/contract.ts'
type Props = {
  graph: CanvasGraph
  active?: CanvasNode
  mode: string
  close: () => void
  select: (id: string) => void
  restore: () => void
}
function sample(g: CanvasGraph): Record<string, string> {
  if (g.process.key === 'ghi-danh')
    return { title: 'Nguyễn Lan', course: 'Tiếng Anh A2', fee: '2400000', classroom: 'a203' }
  if (g.process.key === 'nghiem-thu') return { title: 'H1 · M2 · Cổng tra cứu', revision: 'Bản 3' }
  return {}
}
export function Simulation({ graph: g, active, mode, close, select, restore }: Props) {
  const dlg = useRef<HTMLDialogElement>(null)
  const [path, setPath] = useState([mode === 'preview' && active ? active.id : 'start'])
  const [data, setData] = useState<Record<string, string>>(() => sample(g))
  const [error, setError] = useState('')
  const [decision, setDecision] = useState('')
  const n = g.nodes.find((x) => x.id === path.at(-1))!
  const issues = check(g)
  const preview = mode === 'preview'
  const groups =
    n.kind === 'start' ? g.process.starters : n.kind === 'approval' || n.kind === 'staff' ? n.props.groups : []
  const fields = n.kind === 'staff' || n.kind === 'start' ? n.props.fields : []
  const inputs = (
    preview
      ? g.nodes.filter((x) => x.kind === 'start')
      : path.slice(0, -1).map((id) => g.nodes.find((x) => x.id === id)!)
  ).flatMap((x) => (x.kind === 'start' || x.kind === 'staff' ? x.props.fields : []))
  const completed = n.kind === 'end'
  function next(port: string) {
    for (const f of fields) {
      const v = data[f.id]?.trim()
      if (f.required && !v) {
        setError('Cần điền ' + f.name.toLowerCase() + '.')
        return
      }
      if (f.type === 'enum' && v && !f.values?.some((x) => x.id === v)) {
        setError('Chọn lại ' + f.name + '.')
        return
      }
      if (f.type === 'long' && v && !Number.isSafeInteger(Number(v))) {
        setError(f.name + ' cần là số nguyên.')
        return
      }
    }
    const edge = g.edges.find((x) => x.source === n.id && x.port === port)
    if (!edge) {
      setError('Bước này chưa có đích đến.')
      return
    }
    if (n.kind === 'approval') setDecision(portLabel(port))
    setError('')
    setPath([...path, edge.target])
  }
  useEffect(() => {
    const el = dlg.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    dlg.current?.scrollTo(0, 0)
  }, [path])
  const unsupported =
    !['start', 'staff', 'approval', 'end'].includes(n.kind) ||
    issues.some((i) => i.id === n.id && i.text.includes('Chưa mô phỏng'))
  return (
    <dialog className="pf-dialog" ref={dlg} onCancel={close}>
      <div className="pf-row pf-modalhead">
        <span className="pf-eyebrow">
          <Monitor />
          {mode === 'reset'
            ? 'Khôi phục mẫu'
            : mode === 'help'
              ? 'Cách sử dụng'
              : preview
                ? 'Xem trước bước'
                : 'Chạy thử quy trình'}
        </span>
        <button className="pf-icon" aria-label="Đóng cửa sổ" onClick={close}>
          <X />
        </button>
      </div>
      {mode === 'reset' ? (
        <>
          <h2>Quay về mẫu ghi danh ban đầu?</h2>
          <p>Thao tác này thay bản nháp đang mở. Bạn có thể hoàn tác ngay sau đó.</p>
          <button
            className="pf-btn pf-primary"
            onClick={() => {
              restore()
              close()
            }}
          >
            Khôi phục mẫu
          </button>
        </>
      ) : mode === 'help' ? (
        <>
          <h2>Thử sửa bước xác nhận học phí</h2>
          <p>
            Chọn khối trên sơ đồ, đổi nhóm phụ trách và xem trước. Thử chuyển từ Kế toán sang Giáo vụ để thấy số
            tiền được ẩn.
          </p>
          <p>
            Kéo khối lên đường nối để chèn bước. Nhấp đúp vào một bước để mở thiết lập cũ. Sửa nhầm có thể dùng
            Ctrl + Z hoặc nút hoàn tác.
          </p>
          <p>
            Chạy thử hỗ trợ ghi danh, nhập thông tin, duyệt và kết thúc. Các khối khác cần máy chủ để thực thi.
            Không nhập thông tin thật. Bản nháp lưu trong trình duyệt nếu được phép.
          </p>
        </>
      ) : mode === 'run' && issues.length ? (
        <>
          <h2>Cần xem lại trước khi chạy</h2>
          <p>Chọn một mục để quay về bước tương ứng.</p>
          {issues.map((i, k) => (
            <button
              className="pf-problem"
              key={k}
              onClick={() => {
                close()
                select(i.id)
              }}
            >
              <TriangleAlert />
              {i.text}
            </button>
          ))}
        </>
      ) : unsupported ? (
        <>
          <h2>{n.name}</h2>
          <p>Cấu hình này chưa được mô phỏng. Bạn có thể chỉnh trong phần nâng cao.</p>
        </>
      ) : (
        <>
          <div key={n.id}>
            <span className="pf-sim-role">
              {completed ? 'Kết quả' : (groups || []).map(roleLabel).join(', ') || 'Chưa chọn nhóm'}
            </span>
            <h2>{n.name}</h2>
            {n.doc && <p>{n.doc}</p>}
            {completed && !preview && (
              <div className="pf-section">
                <p>{path.map((id) => g.nodes.find((x) => x.id === id)?.name).join(' → ')}</p>
                <div className="pf-inline">
                  <Flag />
                  {n.props.outcome === 'approved' ? 'Hoàn thành lượt chạy thử' : 'Lượt chạy thử đã dừng'}
                </div>
              </div>
            )}
            {!completed && n.kind !== 'start' && inputs.length > 0 && (
              <div className="pf-sheet">
                {inputs
                  .filter((f) => visibleFields(g, n).some((v) => v.id === f.id))
                  .map((f) => (
                    <div className="pf-row" key={f.id}>
                      <span>{f.name}</span>
                      <b>
                        {f.id === 'fee' && data.fee
                          ? Number(data.fee).toLocaleString('vi-VN') + ' ₫'
                          : data[f.id] || '—'}
                      </b>
                    </div>
                  ))}
                {decision && (
                  <div className="pf-row">
                    <span>Quyết định gần nhất</span>
                    <b>{decision}</b>
                  </div>
                )}
                {inputs.some((f) => f.id === 'fee') && !(groups?.length === 1 && groups[0] === 'ketoan') && (
                  <small className="pf-inline">
                    <LockKeyhole />
                    Ẩn số tiền ở màn hình này
                  </small>
                )}
              </div>
            )}
            {fields.map((f) => (
              <label className="pf-label" key={f.id}>
                {f.name}
                {f.required ? ' *' : ''}
                {f.type === 'enum' ? (
                  <select value={data[f.id] || ''} onChange={(e) => setData({ ...data, [f.id]: e.target.value })}>
                    <option value="">Chọn một mục</option>
                    {f.values?.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={f.type === 'long' ? 'number' : 'text'}
                    value={data[f.id] || ''}
                    onChange={(e) => setData({ ...data, [f.id]: e.target.value })}
                  />
                )}
              </label>
            ))}
            {error && (
              <p role="alert" className="pf-alert">
                {error}
              </p>
            )}
            {preview ? (
              <p className="pf-inline">
                <ClipboardCheck />
                Bản xem trước dùng dữ liệu minh họa.
              </p>
            ) : completed ? (
              <button
                className="pf-btn"
                onClick={() => {
                  setPath(['start'])
                  setDecision('')
                  setData(sample(g))
                }}
              >
                <RotateCcw />
                Chạy lại
              </button>
            ) : (
              <div className="pf-actions">
                {portsOf(n).map((port) => (
                  <button
                    key={port}
                    className={'pf-btn ' + (port === 'duyet' || port === 'out' ? 'pf-primary' : '')}
                    onClick={() => next(port)}
                  >
                    {port === 'out' ? 'Tiếp tục' : portLabel(port)}
                    {port === 'duyet' ? <Check /> : <ArrowRight />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )}
      <div className="pf-foot">Bản thử độc lập · Không ghi dữ liệu lên máy chủ</div>
    </dialog>
  )
}

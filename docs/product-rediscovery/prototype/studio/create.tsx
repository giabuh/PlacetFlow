// SPDX-License-Identifier: Apache-2.0
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, FilePenLine, MessageSquareText, Plus, X } from 'lucide-react'
import { blank, examples, suggest, roleLabel, type CanvasGraph } from './model.ts'

export function Create({ close, open }: { close: () => void; open: (graph: CanvasGraph) => void }) {
  const dlg = useRef<HTMLDialogElement>(null)
  const [view, setView] = useState<'choose' | 'manual' | 'describe'>('choose')
  const [name, setName] = useState('')
  const [prompt, setPrompt] = useState('')
  const [proposal, setProposal] = useState<CanvasGraph | null>()
  const change = (value: string) => {
    setPrompt(value)
    setProposal(undefined)
  }
  useEffect(() => {
    const el = dlg.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    dlg.current?.querySelector<HTMLElement>('.pf-choice, input, textarea')?.focus()
  }, [view])
  const focusResult = useRef<HTMLDivElement>(null)
  useEffect(() => {
    focusResult.current?.focus()
  }, [proposal])
  return (
    <dialog ref={dlg} className="pf-dialog pf-create" aria-labelledby="create-title" onCancel={close}>
      <div className="pf-row pf-modalhead">
        {view === 'choose' ? (
          <span className="pf-eyebrow">
            <Plus />
            Quy trình mới
          </span>
        ) : (
          <button className="pf-inline" onClick={() => setView('choose')}>
            <ArrowLeft />
            Chọn cách tạo
          </button>
        )}
        <button className="pf-icon" aria-label="Đóng cửa sổ" onClick={close}>
          <X />
        </button>
      </div>
      {view === 'choose' ? (
        <>
          <h2 id="create-title">Bạn muốn bắt đầu thế nào?</h2>
          <button className="pf-choice" onClick={() => setView('manual')}>
            <span className="pf-tile">
              <FilePenLine />
            </span>
            <span>
              <b>1. Tự xây dựng</b>
              <small>Đặt tên rồi kéo từng bước vào sơ đồ.</small>
            </span>
            <ArrowRight />
          </button>
          <button className="pf-choice" onClick={() => setView('describe')}>
            <span className="pf-tile">
              <MessageSquareText />
            </span>
            <span>
              <b>2. Mô tả cho AI</b>
              <small>Viết yêu cầu, xem đề xuất rồi tự chỉnh sửa. Mô phỏng ngoại tuyến.</small>
            </span>
            <ArrowRight />
          </button>
        </>
      ) : view === 'manual' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) open(blank(name))
          }}
        >
          <h2 id="create-title">Tự xây dựng quy trình</h2>
          <label className="pf-label">
            Tên quy trình
            <input
              required
              placeholder="Ví dụ, đề nghị mua thiết bị"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <p>Khung mới có bước tiếp nhận và kết thúc. Chọn người bắt đầu rồi kéo thêm bước vào đường nối.</p>
          <button className="pf-btn pf-primary" disabled={!name.trim()}>
            Bắt đầu vẽ
            <ArrowRight />
          </button>
        </form>
      ) : (
        <>
          <h2 id="create-title">Mô tả cho AI</h2>
          <p id="prompt-note">
            Bản thử chỉ nhận diện các bước trong ví dụ. Chưa kết nối AI thật. Hãy dùng dữ liệu giả.
          </p>
          <label className="pf-label">
            Quy trình cần làm gì?
            <textarea
              maxLength={1200}
              aria-describedby="prompt-note"
              value={prompt}
              onChange={(e) => change(e.target.value)}
              placeholder="Tư vấn ghi danh, kế toán xác nhận học phí…"
            />
          </label>
          <div className="pf-examples">
            {['Ghi danh', 'Xếp lớp trực tiếp', 'Nghiệm thu'].map((title, i) => (
              <button key={title} className="pf-btn" onClick={() => change(examples[i])}>
                {title}
              </button>
            ))}
          </div>
          {!proposal && (
            <button
              className="pf-btn pf-primary"
              disabled={!prompt.trim()}
              onClick={() => setProposal(suggest(prompt))}
            >
              Xem đề xuất
              <ArrowRight />
            </button>
          )}
          {proposal === null && (
            <p role="alert" className="pf-alert">
              Chưa nhận diện được đầy đủ các bước và người thực hiện. Thử một ví dụ hoặc chọn Tự xây dựng.
            </p>
          )}
          {proposal && (
            <div ref={focusResult} tabIndex={-1} className="pf-proposal">
              <h3>{proposal.process.name}</h3>
              {proposal.nodes.map((n) =>
                n.kind === 'start' || n.kind === 'approval' || n.kind === 'staff' ? (
                  <div className="pf-row" key={n.id}>
                    <span>{n.name}</span>
                    <small>
                      {roleLabel((n.kind === 'start' ? proposal.process.starters : n.props.groups)?.[0])}
                    </small>
                  </div>
                ) : null,
              )}
              <p>
                {proposal.nodes.some((n) => n.kind === 'approval')
                  ? 'Đề xuất dừng khi bị từ chối. Hãy kiểm tra nhánh này và các vai trước khi dùng.'
                  : 'Không có bước xác nhận học phí. Hãy kiểm tra lại trước khi dùng.'}
              </p>
              <button className="pf-btn pf-primary" onClick={() => open(proposal)}>
                Mở trong trình chỉnh sửa
                <ArrowRight />
              </button>
            </div>
          )}
        </>
      )}
      <div className="pf-foot">
        Bản thử lưu một bản nháp. Mở sơ đồ mới sẽ thay bản hiện tại. Bạn có thể hoàn tác trước khi tải lại trang.
      </div>
    </dialog>
  )
}

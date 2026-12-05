// SPDX-License-Identifier: Apache-2.0
// Fakes for the public-service routes: one service, in-memory ticket rows, a picture of the line the test sets.
import { dungApp } from './cong-khai.ts'
import { createPow, solve } from '../../server/dich-vu/pow.ts'
import { createDem } from '../../server/hang-cho/pick.ts'
import { anhTu } from '../../server/hang-cho/snapshot.ts'
import type { Viec } from '../../server/hang-cho/snapshot.ts'
import type { DichVu } from '../../server/dich-vu/registry.ts'
import type { PhieuSo, SoThuTu } from '../../server/dich-vu/so-thu-tu.ts'
import type { Tram } from './cong-khai.ts'

export const DV: DichVu = { ma: 'ho-tich', definitionId: 'ho-tich:1:a', key: 'ho-tich', ten: 'Hộ tịch',
  cfg: { ma: 'ho-tich', tienTo: 'A', gioMo: '00:00', gioDong: '23:59', tranTuXa: 100, xenKe: 2 },
  config: { caNhan: '{"cccd":{"mode":"hash","kind":"cccd","identity":true},"hoTen":{"mode":"mask"}}', hangCho: '{"quay1":{"groups":["quay-ho-tich"]}}' } }
const FORM_DV = [
  { id: 'cccd', name: 'Số căn cước', writable: true, required: true, type: 'string' },
  { id: 'hoTen', name: 'Họ và tên', writable: true, required: true, type: 'string' },
]
// A small process of human steps for the harness: R6 of the plan, one step unless the test asks for more.
export const bpmn = (...steps: [id: string, name: string][]): string => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="http://placetflow.local/test">
<process id="ho-tich" name="Hộ tịch" isExecutable="true">
<startEvent id="start"/>
${steps.map(([id, name]) => `<userTask id="${id}" name="${name}" flowable:priority="\${uuTien}" flowable:category="hang-cho"/>`).join('\n')}
<endEvent id="end-approved"/>
${['start', ...steps.map(([id]) => id), 'end-approved'].slice(1).map((to, i, all) => `<sequenceFlow id="f${i}" sourceRef="${i ? all[i - 1] : 'start'}" targetRef="${to}"/>`).join('\n')}
</process>
</definitions>`
export const viec = (taskId: string, over: Partial<Viec> = {}): Viec => ({
  taskId, pid: 'pi-' + taskId, definitionId: DV.definitionId, buocId: 'quay1', buoc: 'Tiếp nhận', taoLuc: '2026-12-07T01:00:00.000Z',
  uuTien: 50, xenKe: 2, nguoi: null, nhom: ['quay-ho-tich'], so: null, tieuDe: '', quay: null, goiLuc: null, goiLai: 0, doiChieu: null, ...over })

// The ticket rows in memory, with the rules of cap_phieu that the routes rely on.
export function soGia(): SoThuTu & { rows: PhieuSo[] } {
  const rows: PhieuSo[] = []
  const one = (f: (r: PhieuSo) => boolean) => rows.find(f) ?? null
  return {
    rows,
    cap: async (p) => {
      const dup = rows.find((r) => r.ma === p.ma && r.dinh_danh_bam === p.dinh_danh_bam && r.ket_qua === null)
      if (dup) return { ket: 'trung', id: dup.id, so: dup.so, tien_to: dup.tien_to, ma_xem: dup.ma_xem as string, ngay: dup.ngay }
      if (p.nguon === 'tu-xa' && rows.filter((r) => r.ma === p.ma && r.nguon === 'tu-xa').length >= p.tran) return { ket: 'het-so' }
      const row: PhieuSo = { id: rows.length + 1, ma: p.ma, ngay: '2026-12-07', so: rows.filter((r) => r.ma === p.ma).length + 1, tien_to: p.tien_to, dinh_danh_bam: p.dinh_danh_bam,
        nguon: p.nguon, process_instance_id: null, ma_xem: p.ma_xem, ket_qua: null, tao_luc: new Date().toISOString(), dong_luc: null }
      rows.push(row)
      return { ket: 'moi', id: row.id, so: row.so, tien_to: row.tien_to, ma_xem: p.ma_xem, ngay: row.ngay }
    },
    tuXa: async (ma) => rows.filter((r) => r.ma === ma && r.nguon === 'tu-xa').length,
    theoMaXem: async (maXem) => one((r) => r.ma_xem === maXem),
    theoPid: async (pid) => one((r) => r.process_instance_id === pid),
    ganHoSo: async (id, pid) => { one((r) => r.id === id)!.process_instance_id = pid },
    xoa: async (id) => { rows.splice(rows.findIndex((r) => r.id === id), 1) },
    dong: async (id, ketQua) => { const r = one((x) => x.id === id); if (r && r.ket_qua === null) { r.ket_qua = ketQua; r.dong_luc = new Date().toISOString() } },
    dangMoTruoc: async () => [],
  }
}

export async function dungDichVu(over: Partial<Tram> & { dichVu?: DichVu[] } = {}) {
  const { dichVu = [DV], ...init } = over
  const dem = createDem(), so = soGia(), thu = createPow({ bits: 4 })
  let hang: Viec[] = []
  const base = await dungApp({ form: FORM_DV, starters: ['kiosk'], bpmnXml: bpmn(['quay1', 'Tiếp nhận']), ...init, deps: {
    dichVu: { list: async () => dichVu, byMa: async (ma: string) => dichVu.find((d) => d.ma === ma) ?? null, configOf: async (id: string) => dichVu.find((d) => d.definitionId === id)?.config ?? {}, reset() {} },
    thu, soThuTu: so, dem,
    hangCho: { lay: async () => anhTu(hang, dem, Date.now()), bo() {} },
    lichSu: { cua: async () => [] },
  } })
  return { ...base, so, dem,
    setPicture: (v: Viec[]) => { hang = v },
    giai: () => { const c = thu.issue(); return { challenge: c.challenge, nonce: solve(c.challenge, c.bits) } },
    reset: () => { base.reset(); so.rows.length = 0; hang = [] },
  }
}
// SPDX-License-Identifier: Apache-2.0
// What the pack screen decides without a screen: which files are in, and how far the person has come.
import { effectScope, ref, watch, type Ref } from 'vue'
import type { GoiDeXuatResponse, GoiInstallResponse, GoiPreviewResponse, InstalledAccount, PackFile } from '../../../../server/goi/types.ts'
import type { PackCard } from './drafts.ts'

export type PackFailure = { step: number; message: string }
export type PackStepState = 'done' | 'current' | 'bad' | 'next'
export type PackStorage = { getItem: (key: string) => string | null; setItem: (key: string, value: string) => unknown }
export type PreviewLike = { ok?: boolean; units?: Array<{ status: string }> } | null | undefined
export type ResultLike = { ok?: boolean } | null | undefined

// The screen's work outlives the screen: leaving the page, another tab or a reload loses nothing (see keepInBrowser).
export const kept = {
  files: ref<PackFile[]>([]), preview: ref<GoiPreviewResponse | null>(null), result: ref<GoiInstallResponse | null>(null),
  suggestion: ref<GoiDeXuatResponse | null>(null), failure: ref<PackFailure | null>(null), asking: ref(false),
  table: ref('units'), picks: 0, at: ref(0), cards: ref<PackCard[]>([]),
  accounts: ref<InstalledAccount[]>([]), downloadedAt: ref<Date | null>(null)
}

// The first-time passwords exist nowhere else: until they are downloaded the browser asks before this tab closes. The listener is
// there only that long, as it keeps the page out of the back-forward cache.
const askFirst = (e: Event) => { e.preventDefault() }
export function holdAccounts(made: InstalledAccount[]): void {
  if (!made.length) return
  kept.accounts.value = [...kept.accounts.value.filter((a) => !made.some((m) => m.ma === a.ma)), ...made]
  kept.downloadedAt.value = null
  globalThis.addEventListener?.('beforeunload', askFirst)
}
export function accountsDownloaded(): void {
  kept.downloadedAt.value = new Date()
  globalThis.removeEventListener?.('beforeunload', askFirst)
}
// New files start new work; passwords nobody downloaded stay.
export const dropDownloaded = (): void => { if (kept.downloadedAt.value) kept.accounts.value = [] }

// Kept in the browser, per user, so another tab or a reload finds the work where it was left.
// Never the first-time passwords: they are shown once, in the tab that installed, and only ever held in its memory.
const SAVED = ['files', 'preview', 'result', 'suggestion', 'table', 'at', 'cards'] as const
export const snapshot = (): string => JSON.stringify(Object.fromEntries(SAVED.map((k) => [k, k === 'result' && kept.result.value ? { ...kept.result.value, accounts: [] } : kept[k].value])))
export function restore(text: string): boolean {
  let data: Record<string, unknown>
  try { data = JSON.parse(text) } catch { return false }
  if (!data || typeof data !== 'object') return false
  for (const k of SAVED) {
    if (!(k in data)) continue
    (kept[k] as Ref<unknown>).value = data[k]
  }
  return true
}
let keptFor: string | null = null
// shortcut: the staff files stay in this browser after a sign-out, as the canvas drafts do; clear them on sign-out if shared computers matter.
export function keepInBrowser(storage: PackStorage | null | undefined, user: string | null | undefined): void {
  if (keptFor || !storage || !user) return
  keptFor = user
  const key = `placetflow-goi:${user}`
  let last = ''
  // What another tab wrote is applied, never written back: two tabs answering each other would undo the newer change.
  let applying = false
  const read = (text: string | null) => {
    if (!text || text === last) return
    applying = true
    try { if (!restore(text)) return } finally { applying = false }
    last = text
  }
  try { read(storage.getItem(key)) } catch { /* a blocked storage keeps the work in memory only */ }
  // Its own scope: a watch made in a screen's setup ends when that screen closes, and nothing after that would be written.
  effectScope(true).run(() => watch(SAVED.map((k) => kept[k]), () => {
    if (applying) return
    const text = snapshot()
    if (text === last) return
    last = text
    try { storage.setItem(key, text) } catch { /* too big or blocked: memory still has it */ }
  }, { deep: true, flush: 'sync' }))
  globalThis.addEventListener?.('storage', (e) => { if (e.key === key) read(e.newValue) })
}

export const REQUIRED_FILES = ['don-vi.csv', 'nhan-vien.csv']

// Picking again adds to the choice, and a file of the same name replaces the old one: fixing one CSV needs one pick.
export function mergeFiles(have: PackFile[], picked: PackFile[]): PackFile[] {
  const byName = new Map(have.map((f) => [f.name.toLowerCase(), f]))
  for (const f of picked) byName.set(f.name.toLowerCase(), f)
  return [...byName.values()]
}

// What each file must have in its first row. The samples are what the installer downloads and fills in: Excel on a Vietnamese system
// separates with ';', and they are one small organization that installs as it is.
export const COLUMNS: Record<string, string[]> = { 'don-vi.csv': ['ma_dv', 'ten', 'truong'], 'nhan-vien.csv': ['ma', 'ho_ten', 'don_vi', 'chuc_vu'], 'dinh-muc.csv': ['don_vi', 'han_muc', 'nguong_truong_phong'] }
export const SAMPLES: Record<string, string> = {
  'don-vi.csv': 'ma_dv;ten;truong\nke-toan;Phòng Kế toán;tran.thi.binh\nkinh-doanh;Phòng Kinh doanh;le.van.cuong\n',
  'nhan-vien.csv': 'ma;ho_ten;don_vi;chuc_vu;email\ntran.thi.binh;Trần Thị Bình;ke-toan;Trưởng phòng;binh@congty.vn\nnguyen.van.an;Nguyễn Văn An;ke-toan;Nhân viên;an@congty.vn\nle.van.cuong;Lê Văn Cường;kinh-doanh;Trưởng phòng;cuong@congty.vn\n',
  'dinh-muc.csv': 'don_vi;han_muc;nguong_truong_phong\nke-toan;40000000;10000000\nkinh-doanh;120000000;10000000\n',
}
const KNOWN = [...Object.keys(COLUMNS), 'goi.json', 'mo-ta.txt']
const EXCEL = /\.xls[xmb]?$/i

// Where a chosen file belongs: by the box it was put in, by its name, else by the columns in its first row, whatever it is called.
// A file nothing can be done with is refused here, by name, with what to do about it.
export function placeFile(file: PackFile, slot?: string): { file: PackFile } | { refused: string } {
  const name = file.name.toLowerCase()
  if (EXCEL.test(name)) return { refused: `“${file.name}” là tệp Excel. Mở tệp, chọn Lưu thành › CSV UTF-8, rồi chọn lại tệp vừa lưu.` }
  if (slot) return { file: { ...file, name: slot } }
  if (KNOWN.includes(name) || /\.bpmn20\.xml$|\.dmn$|^nguon-.*\.csv$/.test(name)) return { file }
  if (!name.endsWith('.csv')) return { refused: `Không dùng được tệp “${file.name}”.` }
  const first = file.content.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).find((l) => l.trim()) ?? ''
  const has = first.toLowerCase().split(/[;,]/).map((c) => c.trim().replace(/^"|"$/g, ''))
  const found = Object.keys(COLUMNS).find((k) => COLUMNS[k]!.every((c) => has.includes(c)))
  return found ? { file: { ...file, name: found } } : { refused: `Chưa nhận ra “${file.name}” là danh sách nào. Giữ nguyên hàng đầu tiên của tệp mẫu, hoặc bấm Chọn tệp ở đúng danh sách.` }
}
export const rowsIn = (content: string): number => Math.max(0, content.split(/\r\n|\r|\n/).filter((l) => l.replace(/[;,]/g, '').trim()).length - 1)

export const hasFile = (files: PackFile[], name: string): boolean => files.some((f) => f.name.toLowerCase() === name)
export const missingFiles = (files: PackFile[]): string[] => REQUIRED_FILES.filter((n) => !hasFile(files, n))

// The furthest step the person may open: the check needs both required files, and the AI draws on the groups the pack
// will create, so step 3 opens on a clean check and nothing is installed before step 4.
export const reach = ({ files, preview, result }: { files: PackFile[]; preview?: PreviewLike; result?: ResultLike }): number => (missingFiles(files).length ? 0 : !preview?.ok ? 1 : 3)

// done / current / bad (errors to fix) / next, for the four steps; `at` is the step on screen.
export function stepStates({ at = 0, files, preview, result, suggestion }: { at?: number; files: PackFile[]; preview?: PreviewLike; result?: ResultLike; suggestion?: unknown }): PackStepState[] {
  // Step 4 is done only by this install: an organisation already in the system is still reviewed before anything is written.
  const done = [!missingFiles(files).length, Boolean(preview?.ok), Boolean(suggestion), Boolean(result?.ok)]
  return done.map((d, i) => {
    if (i === at) return (i === 1 && preview && !preview.ok) || (i === 3 && result && !result.ok) ? 'bad' : 'current'
    return d && i <= reach({ files, preview, result }) ? 'done' : 'next'
  })
}

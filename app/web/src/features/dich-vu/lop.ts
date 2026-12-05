// SPDX-License-Identifier: Apache-2.0
// Class lists of the citizen and kiosk screens (spec 2026-12-05 dich-vu-cong-khai, section 18.2): body text 18px, secondary
// 16px, every control at least 56px tall and full width. Sizes are rem on purpose; the app's own tokens are px.
export const NEN = 'min-h-screen bg-canvas font-sans text-[1.125rem] leading-normal text-ink'
export const TRANG = 'mx-auto flex w-full max-w-[30rem] flex-col gap-5 px-4 pt-6 pb-12'
export const TIEU_DE = 'font-display text-[1.5rem] leading-tight font-bold'
export const PHU = 'text-[1rem] text-fog'
const NUT_CHUNG = 'flex min-h-14 w-full cursor-pointer items-center justify-center rounded-card border-2 px-5 py-2 text-center text-[1.125rem] font-semibold focus-visible:shadow-focus'
export const NUT = `${NUT_CHUNG} border-blue bg-blue text-canvas hover:bg-blue-deep`
export const NUT_PHU = `${NUT_CHUNG} border-smoke-hover bg-canvas text-ink hover:bg-paper`
export const NUT_NGUY = `${NUT_CHUNG} border-red bg-red text-canvas hover:bg-red-deep`
export const LIEN_KET = 'flex min-h-14 w-full cursor-pointer items-center justify-center border-0 bg-transparent text-[1.125rem] text-blue-deep underline'
export const O = 'min-h-14 w-full rounded-input border-2 border-smoke-hover bg-canvas px-4 py-2 text-[1.25rem] text-ink focus:border-blue focus:shadow-focus aria-[invalid=true]:border-red'
export const NHAN = 'block text-[1.125rem] font-semibold'
export const GOI_Y = 'text-[1rem] text-fog'
export const LOI = 'text-[1rem] font-semibold text-red-deep'
export const CHON = 'flex min-h-14 cursor-pointer items-center gap-3 rounded-input border-2 border-smoke-hover px-4 py-2 has-[:checked]:border-blue has-[:checked]:bg-blue-tint'
export const THE = 'flex flex-col gap-2 rounded-card border-2 border-card-border p-4'
export const BAO = 'rounded-card border-2 border-amber bg-amber-tint px-4 py-3'
// At least 96px on a 390px screen (26vw = 101px), 83px at 320px where "AB-014" still fits on one line.
export const SO = 'text-center font-display text-[clamp(4.5rem,26vw,9rem)] leading-none font-extrabold tabular-nums whitespace-nowrap'

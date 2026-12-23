// SPDX-License-Identifier: Apache-2.0
// Class lists shared by native form controls, which are not wrapped in a component. Any focus darkens the border; keyboard
// focus (:focus-visible) also gets the blue outline of theme.css, the same ring as a button, so the outline is not removed.
export const control = 'h-10 w-full rounded-input border border-smoke bg-canvas px-2.5 text-body text-charcoal focus:border-charcoal focus:shadow-ring aria-invalid:border-red disabled:bg-paper'
export const area = 'w-full rounded-input border border-smoke bg-canvas px-2.5 py-2 text-body text-charcoal focus:border-charcoal focus:shadow-ring aria-invalid:border-red'
// Canvas forms use `control` and `area` above; frozen. Every other screen uses the new-look pair below.
export const input = 'h-9 w-full rounded-input border border-smoke bg-canvas px-3 text-body text-charcoal placeholder:text-fog hover:border-smoke-hover focus:border-brand-500 focus:shadow-focus aria-invalid:border-red disabled:bg-paper'
export const textarea = 'w-full rounded-input border border-smoke bg-canvas px-3 py-2 text-body text-charcoal placeholder:text-fog hover:border-smoke-hover focus:border-brand-500 focus:shadow-focus aria-invalid:border-red disabled:bg-paper'
// The raised card of the new look: UiPanel, UiStatCard and the card tiles of the screens (the canvas uses UiPanel's legacy branch).
export const card = 'rounded-card border-2 border-card-border border-b-4 border-b-card-edge bg-canvas shadow-lift'

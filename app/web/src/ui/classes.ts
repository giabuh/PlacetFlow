// SPDX-License-Identifier: Apache-2.0
// Class lists shared by native form controls, which are not wrapped in a component. Keyboard focus (:focus-visible) gets the
// blue outline of theme.css like every other control. 16 px on a touch screen: below that iOS zooms the page into the field.
export const input = 'h-10 w-full rounded-input border border-field bg-canvas px-3 text-body text-charcoal placeholder:text-fog hover:border-steel focus:border-blue aria-invalid:border-red disabled:cursor-not-allowed disabled:border-ash disabled:bg-paper pointer-coarse:text-title'
export const textarea = 'w-full rounded-input border border-field bg-canvas px-3 py-2 text-body text-charcoal placeholder:text-fog hover:border-steel focus:border-blue aria-invalid:border-red disabled:cursor-not-allowed disabled:border-ash disabled:bg-paper pointer-coarse:text-title'
// The look of UiPanel, for a screen's own box.
export const card = 'rounded-card border border-ash bg-canvas'

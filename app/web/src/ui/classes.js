// SPDX-License-Identifier: Apache-2.0
// Class lists shared by native form controls, which are not wrapped in a component. Any focus darkens the border; keyboard
// focus (:focus-visible) also gets the blue outline of theme.css, the same ring as a button, so the outline is not removed.
export const control = 'h-10 w-full rounded-input border border-smoke bg-canvas px-2.5 text-body text-charcoal focus:border-charcoal focus:shadow-ring disabled:bg-paper'
export const area = 'w-full rounded-input border border-smoke bg-canvas px-2.5 py-2 text-body text-charcoal focus:border-charcoal focus:shadow-ring'

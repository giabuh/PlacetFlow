// SPDX-License-Identifier: Apache-2.0
// App.vue provides these to every screen: RUN wraps an action with the shared busy text and error message,
// RELOAD is a counter the top bar's "Làm mới" bumps so screens that load their own data load it again.
export const RUN = Symbol('run')
export const RELOAD = Symbol('reload')

// SPDX-License-Identifier: Apache-2.0
// Text that leaves the MCP door: one limit for every tool, so a long document cannot flood the assistant's context.
export const MAX_TEXT = 8000
const TAIL = '\n(đã cắt bớt)'

export const cut = (text) => (text.length <= MAX_TEXT ? text : text.slice(0, MAX_TEXT - TAIL.length) + TAIL)

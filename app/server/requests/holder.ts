// SPDX-License-Identifier: Apache-2.0
// Who has an open step now, in words. Pure: the server fills it in (holders.ts), every screen says it the same way.
// name: the group, or the one person the step went to. instead: the group it stands in for. work: the step is filled in, not decided.
export type Holder = { name: string; instead?: string; work?: true }
export const holderText = (h: Holder, from = ''): string => `${h.name} đang ${h.work ? 'xử lý' : 'xem'}${from}${h.instead ? `, thay ${h.instead}` : ''}`

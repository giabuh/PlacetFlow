// SPDX-License-Identifier: Apache-2.0
export const checks = ['reviewOne','reviewTwo'] as const
export type Check = typeof checks[number]
export const isCheck = (v:string):v is Check => checks.some(key => key === v)
export const resultKey = (step:Check) => step + 'Result'
export const checkName = (step:Check) => step === 'reviewOne' ? 'Thẩm định ghi danh' : 'Đối chiếu thông tin'
export type Vote = 'yes' | 'no'
export function simulateJoin(votes:Partial<Record<Check,Vote>>) {
  const active = checks.filter(id => votes[id] !== 'yes' && votes[id] !== 'no')
  return { active, next:active.length ? 'waiting' : checks.every(id => votes[id] === 'yes') ? 'payment' : 'closed' }
}

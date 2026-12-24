// SPDX-License-Identifier: Apache-2.0
// "Is it faster than before?", answered in words: the average of this period against that of the one before it.
import { hours } from '../../core/format.ts'

export const speed = (now: number | null, before: number | null, days: number): string => {
  if (now === null) return ''
  if (before === null) return `${days} ngày trước chưa có gì để so`
  const diff = Math.round(Math.abs(now - before) * 10) / 10
  return !diff ? `bằng ${days} ngày trước` : `${now < before ? 'nhanh' : 'chậm'} hơn ${hours(diff)} so với ${days} ngày trước`
}

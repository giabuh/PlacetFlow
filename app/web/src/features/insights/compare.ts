// SPDX-License-Identifier: Apache-2.0
// "Is it faster than before?", answered in words: the average of this period against that of the one before it.
import type { OverviewSpeed } from '../../../../server/insights/types.ts'
import { hours, number } from '../../core/format.ts'
import { t } from '../../core/terms.ts'

export const speed = (now: number | null, before: number | null, days: number): string => {
  if (now === null) return ''
  if (before === null) return `${days} ngày trước chưa có gì để so`
  const diff = Math.round(Math.abs(now - before) * 10) / 10
  return !diff ? `bằng ${days} ngày trước` : `${now < before ? 'nhanh' : 'chậm'} hơn ${hours(diff)} so với ${days} ngày trước`
}

// The same for every application together. Under a handful of finished cases one slow case decides the average, so nothing is compared.
const ENOUGH = 5
export const overallSpeed = ({ avgHours, before, count, countBefore }: OverviewSpeed, days: number): string => {
  if (countBefore === null) return `Chưa so được nhanh hay chậm với ${days} ngày trước, vì chưa đọc được hết ${t('hoSo')} của kỳ trước.`
  if (count < ENOUGH || countBefore < ENOUGH) return `Chưa đủ ${t('hoSo')} để so nhanh hay chậm với ${days} ngày trước: kỳ này xong ${number(count)}, kỳ trước xong ${number(countBefore)}, cần ít nhất ${ENOUGH} mỗi kỳ.`
  return `Tính chung mọi ứng dụng, một ${t('hoSo')} xử lý trung bình ${hours(avgHours)}, ${speed(avgHours, before, days)} (${number(count)} ${t('hoSo')} kỳ này, ${number(countBefore)} kỳ trước).`
}

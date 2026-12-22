// SPDX-License-Identifier: Apache-2.0
// A page layout with every setting that can be shared.
import { resourceFormat } from '../resource.ts'
import type { PageResource } from '../page-resource.ts'

export const board: PageResource = { format: resourceFormat, id: 'bang-theo-doi', version: '1.0.0', title: 'Bảng theo dõi', kind: 'page', use: 'page', blocks: [
  { id: 'intro', type: 'text', text: 'Xem việc đang chờ trước.', tone: 'accent' },
  { id: 'row', type: 'columns', children: [
    { id: 'numbers', type: 'stats', title: 'Tổng giá trị', measure: { sum: 'quantity' }, width: { phone: 12, desktop: 4 } },
    { id: 'months', type: 'chart', measure: { by: 'field', field: 'sku' }, hideOn: ['phone'] }] },
  { id: 'list', type: 'records', view: 'table', scope: 'waiting', fields: { order: ['title'], hide: ['bin'], labels: { title: 'Tên lô' } }, when: [{ field: 'quantity', op: 'gt', value: 0 }, { field: 'sku', op: 'filled' }] },
  { id: 'book', type: 'register' },
  { id: 'new', type: 'button', title: 'Tạo mới', action: { kind: 'create' } },
  { id: 'back', type: 'button', title: 'Về trang đầu', action: { kind: 'page', page: 'home' } },
] }

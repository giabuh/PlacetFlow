// SPDX-License-Identifier: Apache-2.0
export const resources = {
  application:'Ứng dụng', workflow:'Quy trình', automation:'Sổ có lịch nhắc', register:'Sổ dữ liệu',
  node:'Tiện ích mở rộng', component:'Thành phần giao diện', theme:'Chủ đề', page:'Mẫu trang',
}
export type ResourceKind = keyof typeof resources

// What a visitor chooses from: a pack of several processes and a single process answer the same question.
export const groups: readonly { id: string; label: string; kinds: readonly ResourceKind[] }[] = [
  { id: 'quy-trinh', label: 'Quy trình và ứng dụng', kinds: ['workflow', 'application'] },
  { id: 'so', label: 'Sổ và lịch nhắc', kinds: ['register', 'automation'] },
  { id: 'giao-dien', label: 'Trang và giao diện', kinds: ['page', 'component', 'theme'] },
  { id: 'tien-ich', label: 'Tiện ích mở rộng', kinds: ['node'] },
]

// A plugin is only a description until its author gives something to run: an image, or the source to build one.
export const runnable = (p: { image?: string | null; repository?: string | null }): boolean => Boolean(p.image || p.repository)

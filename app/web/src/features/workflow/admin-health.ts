// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// §7.8 on the administration list: the only sign that a process left requests where nobody sees them.
export function processHealth({ health }) {
  if (!health) return { tone: 'neutral', text: 'Không rõ' }
  if (health.deadLetters > 0) return { tone: 'bad', text: `${health.deadLetters} việc tự động bị kẹt` }
  if (health.oldestReviewDays > 3) return { tone: 'wait', text: `Có việc chờ ${health.oldestReviewDays} ngày` }
  return { tone: 'good', text: 'Bình thường' }
}

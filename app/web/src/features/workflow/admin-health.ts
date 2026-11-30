// SPDX-License-Identifier: Apache-2.0
// §7.8 on the administration list: the only sign that a process left requests where nobody sees them.
import type { ProcessHealth } from '../../../../server/workflow/types.ts'
import type { Tone } from '../../ui/status.ts'

export function processHealth({ health }: { health: ProcessHealth | null }): { tone: Tone; text: string } {
  if (!health) return { tone: 'neutral', text: 'Không rõ' }
  if (health.deadLetters > 0) return { tone: 'bad', text: `${health.deadLetters} việc tự động bị kẹt` }
  if (health.oldestReviewDays! > 3) return { tone: 'wait', text: `Có việc chờ ${health.oldestReviewDays} ngày` }
  return { tone: 'good', text: 'Bình thường' }
}

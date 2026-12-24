// SPDX-License-Identifier: Apache-2.0
import { lifecycle } from '../../../../server/registers/model.ts'
import type { Tone } from '../../ui/status.ts'

// The colours of the two kinds of state a row can have.
export const stateTone = (value: string | number): Tone => ({ 'Đã xác nhận': 'good', 'Cần bổ sung': 'wait', [lifecycle.active]: 'good', [lifecycle.pending]: 'wait' } as Record<string, Tone>)[value] ?? 'neutral'

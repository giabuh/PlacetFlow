// SPDX-License-Identifier: Apache-2.0
import type { Draft } from './application.ts'
import { pageProblem } from './manifest.ts'
import { isLabel, isDestination, type Destination } from '../presentation.ts'

export type Proposal = { explanation:string; heading:string; button:string; classLabel:string; sessionsLabel:string; afterSubmit:Destination }
export const proposalKeys = ['explanation','heading','button','classLabel','sessionsLabel','afterSubmit'] as const

// The proposal is a closed change to one page. It cannot choose a role, add an
// operation, change a data type, replace a connection or trigger a write.
export function proposedPage(source:Draft, proposal:Proposal) {
  if (!proposal || Object.keys(proposal).length!==proposalKeys.length ||
    !proposalKeys.every(k=>Object.hasOwn(proposal,k)) || !isDestination(proposal.afterSubmit) ||
    !isLabel(proposal.heading) || !isLabel(proposal.button) || proposal.button.length>32 ||
    !isLabel(proposal.classLabel) || !isLabel(proposal.sessionsLabel) ||
    typeof proposal.explanation!=='string' || !proposal.explanation.trim() || proposal.explanation.length>600 ||
    /[<>\u0000-\u001f]/.test(proposal.explanation)) throw new Error('Đề xuất không hợp lệ.')
  const page = {...source.page, heading:proposal.heading,button:proposal.button,
    captions:{lop:proposal.classLabel,soBuoi:proposal.sessionsLabel},afterSubmit:proposal.afterSubmit}
  if (pageProblem(page)) throw new Error('Kiểm tra lại cấu hình trang.')
  return page
}

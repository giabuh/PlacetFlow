// SPDX-License-Identifier: Apache-2.0
import { toolArgs } from '../../ai/agent.ts'
import type { ChatFn, ChatTool } from '../../ai/types.ts'
import { HttpError } from '../../errors.ts'
import { readDraft, type Draft } from './application.ts'
import { review } from './impact.ts'
import { requirementsFor } from './manifest.ts'
import { destinations } from '../presentation.ts'
import { proposedPage,proposalKeys,type Proposal } from './proposal.ts'

const tool:ChatTool = {type:'function',function:{name:'suggest_placement',description:'Gợi ý nhãn dữ liệu và trang sau khi xếp lớp.',
  parameters:{type:'object',additionalProperties:false,required:[...proposalKeys],
    properties:Object.fromEntries(proposalKeys.map(key=>[key,key==='afterSubmit'?{type:'string',enum:destinations}:{type:'string'}]))}}}
const system = 'Trả lời bằng suggest_placement. Đề xuất tiếng Việt cho trang xếp lớp gồm heading, button tối đa 32 ký tự, classLabel tên lớp và sessionsLabel số buổi. Nhãn dùng chữ, số, khoảng trắng, dấu chấm hoặc dấu gạch ngang. afterSubmit là tasks cho việc cần làm, catalog cho danh mục hoặc workbench cho bảng công việc. Trong explanation dưới 600 ký tự, giải thích các bước trong gói, cảnh báo và lý do chọn. Không đưa mã lệnh, tên người, dữ liệu khách hay liên kết. Chỉ dùng các mã được cung cấp.'

export async function suggest(chat:ChatFn,source:Draft,base:Draft,roles:string[],actor:string[],goal:unknown) {
  if (goal!=='concise' && goal!=='explain' && goal!=='mobile') throw new HttpError(400,'Chọn mục tiêu cần hỗ trợ.')
  const report = review(source,base,roles,actor)
  // No labels, role names, supplied expressions, register contents or user prompts leave the server.
  const context = {goal, columns:['lop','soBuoi'],afterSubmit:source.page.afterSubmit ?? 'tasks',
    operations:requirementsFor(source.page,source.payment).map(op=>op.id),
    accounting:!!source.payment,issues:report.findings.filter(f=>f.level==='block').map(f=>f.target)}
  let reply
  try { reply = await chat([{role:'system',content:system},{role:'user',content:JSON.stringify(context)}],[tool],{feature:'studio',timeoutMs:15000}) }
  catch { throw new HttpError(503,'Trợ lý chưa sẵn sàng. Bạn vẫn có thể chỉnh trang thủ công.') }
  try {
    const proposal = toolArgs(reply,tool.function.name) as Proposal
    const draft = readDraft({...source,page:proposedPage(source,proposal)})
    const impact = review(draft,base,roles,actor)
    return {proposal,issues:impact.findings.filter(f=>f.level==='block').map(f=>f.message)}
  } catch { throw new HttpError(422,'Không thể dùng đề xuất này. Bản nháp vẫn giữ nguyên.') }
}

// SPDX-License-Identifier: Apache-2.0
// The steps of one case for one viewer: what is done, where it stands, what is ahead. Pure. The trail knows the reviews; the steps
// where somebody only fills in come from the engine's finished tasks.
import type { ApprovalTrailRow, FlowGraph } from '../workflow/types.ts'
import { answerSteps, planSteps } from '../workflow/progress.ts'
import type { CaseStep } from './types.ts'

export type FinishedStep = { id: string; step: string; name: string; at: string }
type Facts = {
  trail: ApprovalTrailRow[]
  // Finished tasks that left no line in the trail, supplements aside.
  finished: FinishedStep[]
  answers: { at: string }[] // when the sender answered a question
  current: string | null
  ended: boolean
  approved: boolean
}
// whole: the sender or a manager. limited: a handler with read rules, who does not learn the decision. own: the finished tasks of this
// person. What a reviewer wrote is in their own steps only (D70): the sender reads the comment in their own timeline (requests/routes.ts).
type Viewer = { username: string; whole: boolean; limited: boolean; sender: boolean; own: ReadonlySet<string> }

export function caseSteps(graph: FlowGraph, { trail, finished, answers, current, ended, approved }: Facts, viewer: Viewer): CaseStep[] {
  const plan = planSteps(graph, { trail, current, ended, approved })
  const reviewed = plan.slice(0, trail.length).map(({ by, byName, comment, decision, ...step }, i): CaseStep => {
    const own = by === viewer.username, { exception } = trail[i]!
    return { ...step, ...((own || viewer.whole) && { byName: own ? 'Bạn' : byName || by }), ...((own || !viewer.limited) && decision && { decision }),
      ...(own && comment && { comment }), ...(own && exception && { exception }) }
  })
  const done = [...reviewed, ...finished.map((x): CaseStep => ({ id: x.step, name: x.name, state: 'done', at: x.at, ...(viewer.own.has(x.id) && { byName: 'Bạn' }) })), ...answerSteps(graph, answers, viewer.sender)]
    .sort((a, b) => (Date.parse(a.at ?? '') || 0) - (Date.parse(b.at ?? '') || 0))
  const passed = new Set(done.map((s) => s.id))
  const asker = trail.at(-1)?.decision === 'bo-sung' && plan[trail.length - 1]!.id // reads the answer
  const ahead: CaseStep[] = plan.slice(trail.length)
    // While the system works no step is open, and the plan starts again from the last review.
    .filter((s) => s.state === 'current' || current !== null || s.id === asker || !passed.has(s.id))
    // Papers are not a handler's to know (routes.ts eventsOf).
    .filter((s) => viewer.whole || !s.issue)
  return [...done, ...ahead]
}

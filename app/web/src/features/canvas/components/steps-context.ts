// SPDX-License-Identifier: Apache-2.0
// What the list of steps (StepsView) gives the rows inside it (StepRow), which hold rows of their own.
import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { Sentence } from '../../../../../server/canvas/sentences.ts'
import type { UiCatalog } from '../forms/form-props.ts'
import type { FreePort } from '../model/insert.ts'
import type { CanvasDataMap, CanvasFinding, CanvasGraph, GraphOp } from '../model/types.ts'
import type { FocusTarget } from '../forms/form-props.ts'

export type StepEditorRef = { openSetup: (target?: FocusTarget | null) => Promise<void> }
export type StepsContext = {
  props: { readonly graph: CanvasGraph; readonly catalog: UiCatalog; readonly findings: CanvasFinding[]; readonly dataMap: CanvasDataMap; readonly userRoles: string[]; readonly aiCriteria: string[]; readonly opened: string | null; readonly readonly: boolean }
  asked: ComputedRef<CanvasFinding[]>
  numbers: ComputedRef<Map<string, number>>
  said: ComputedRef<Map<string, Sentence>>
  adding: Ref<string | null> // the "Thêm bước" that is open
  editor: Ref<StepEditorRef | null>
  add: (ways: FreePort[], kind: string) => void
  remove: (id: string) => void
  toggle: (id: string) => void
  ops: (ops: GraphOp[]) => void
  pick: (finding: CanvasFinding) => void
  fix: (ops: GraphOp[]) => void
  ack: (key: string) => void
  drawing: (id: string) => void
}
export const STEPS: InjectionKey<StepsContext> = Symbol('steps')

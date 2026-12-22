// SPDX-License-Identifier: Apache-2.0
// For tests about something else than read rules: every definition is one without any.
import { EVERYTHING, type ShownReader } from '../../server/workspaces/shown.ts'

export const noRules: ShownReader = { atStep: async () => EVERYTHING, atEveryStep: async () => EVERYTHING, forPerson: async () => EVERYTHING }
export const unruled = <X extends object>(list: X[] = []) => list.map((x) => ({ ...x, shown: EVERYTHING }))

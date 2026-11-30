// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The props every block form takes; a form emits `ops` and nothing else.
export const formProps = {
  graph: { type: Object, required: true },
  node: { type: Object, required: true },
  catalog: { type: Object, default: () => ({ roles: [], sources: [] }) },
  findings: { type: Array, default: () => [] },
  dataMap: { type: Object, default: () => ({}) },
  userRoles: { type: Array, default: () => [] },
}

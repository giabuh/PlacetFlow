// SPDX-License-Identifier: Apache-2.0
// The same props on every step, declared so that none falls through as an attribute on the step's root element.
export const stepProps = { spec: { type: Object, required: true }, catalog: { type: Object, required: true }, errors: { type: Array, default: () => [] }, creating: Boolean, keyStatus: String, userRoles: { type: Array, default: () => [] } }

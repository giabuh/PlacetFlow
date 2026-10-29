// SPDX-License-Identifier: Apache-2.0
export const mergeDraft = (current, filled) => ({
  ...current,
  ...Object.fromEntries(Object.entries(filled).filter(([id]) => !String(current[id] ?? '').trim())),
})

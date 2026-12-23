// SPDX-License-Identifier: Apache-2.0
// A random id in uuid form. Not crypto.randomUUID, which a page served over plain HTTP does not have.
export const newId = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')

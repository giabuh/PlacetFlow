// SPDX-License-Identifier: Apache-2.0
// The platform's own processes (processes/he-thong/): deployed by deploySystem in every mode, started only by the BFF, and kept
// out of every catalog, the graph and uploads. They name no starter group, which canStart would read as "open to everyone".
export const LIEN_THONG = 'xac-nhan-lien-thong'
export const SYSTEM_PROCESSES = new Set([LIEN_THONG])
// A key or a definition id (key:version:n).
export const isSystemProcess = (keyOrId) => SYSTEM_PROCESSES.has(String(keyOrId ?? '').split(':')[0])

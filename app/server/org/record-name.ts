// SPDX-License-Identifier: Apache-2.0
// The name written beside a decision, a message or a log line: the one in the staff list, which only an administrator changes. The
// name in the token is a claim about oneself, so it is never used: without a record, or when the list cannot be read, the login stands.
import type { bffToken as platformBffToken, gw as platformGw } from '../infra/platform.ts'

export type RecordName = (username: string) => Promise<string>

export const createRecordName = ({ gw, bffToken }: { gw: typeof platformGw; bffToken: typeof platformBffToken }): RecordName => async (username) => {
  try {
    const rows = await gw<{ ho_ten?: string }[]>(await bffToken(), `/data/ns_can_bo?select=ho_ten&ma_cb=eq.${encodeURIComponent(username)}`)
    return rows[0]?.ho_ten?.trim() || username
  } catch {
    return username
  }
}

// SPDX-License-Identifier: Apache-2.0
// The short code of a paper, for people to read aloud and to search by: VB-<year of issue>-<first 8 hex of the id>. The same on the paper
// and on every page (D77). It opens nothing: papers may share one, and whoever tries codes would read the names of others. The public
// check takes the long code only. Pure: the web uses it too.
const YEAR = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric' })

// Without the day of issue the year is left out, never guessed.
export function docCode(id: string | null | undefined, issuedAt?: string | number | Date | null): string {
  const at = issuedAt ? new Date(issuedAt) : null
  const tail = String(id ?? '').replace(/-/g, '').slice(0, 8).toUpperCase() || '00000000'
  return `VB-${at && !Number.isNaN(at.getTime()) ? `${YEAR.format(at)}-` : ''}${tail}`
}

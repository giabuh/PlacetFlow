// SPDX-License-Identifier: Apache-2.0
// What the signed-out landing page may know: the name and words (already printed on public papers) and which sample runs.
import type { DemoOrg, Terms } from './types.ts'

export const publicOrg = <T extends Partial<Terms> = Terms>(
  { orgName, phone, terms }: { orgName: string; phone: string; terms: T },
  { demoData, demoOrg }: { demoData: boolean; demoOrg: DemoOrg },
): { orgName: string; phone: string; terms: T; mau: DemoOrg | null } => ({ orgName, phone, terms, mau: demoData ? demoOrg : null })

// @fastify/static allowedPath: false only for the landing's sample file without demo data. It gets the decoded, normalized
// path the static server resolves, so /landing/%6Dau.json or /landing//mau.json cannot slip past a raw-URL comparison.
export const servesSample = (pathname: string, demoData: boolean): boolean => demoData || pathname !== '/landing/mau.json'

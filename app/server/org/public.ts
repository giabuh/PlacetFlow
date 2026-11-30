// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// What the signed-out landing page may know: the name and words (already printed on public papers) and which sample runs.
export const publicOrg = ({ orgName, terms }, { demoData, demoOrg }) => ({ orgName, terms, mau: demoData ? demoOrg : null })

// @fastify/static allowedPath: false only for the landing's sample file without demo data. It gets the decoded, normalized
// path the static server resolves, so /landing/%6Dau.json or /landing//mau.json cannot slip past a raw-URL comparison.
export const servesSample = (pathname, demoData) => demoData || pathname !== '/landing/mau.json'

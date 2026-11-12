// SPDX-License-Identifier: Apache-2.0
// What the signed-out landing page may know: the name and words (already printed on public papers) and which sample runs.
export const publicOrg = ({ orgName, terms }, { demoData, demoOrg }) => ({ orgName, terms, mau: demoData ? demoOrg : null })

// false only for the landing's sample file on a deployment without demo data.
export const servesSample = (url, demoData) => demoData || new URL(url, 'http://x').pathname !== '/landing/mau.json'

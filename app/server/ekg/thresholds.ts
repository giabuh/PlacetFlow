// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Every threshold of the impact factors (spec B6), at their starting values. Each one changes the level a reviewer sees, so
// each is named for what it measures. Thresholds an organization edits are out of scope for spec 1.
export const T = {
  usage: { medium: 0.7, high: 0.9, over: 1 }, // used after approval: < 70% thấp, < 90% trung bình, ≤ 100% cao, > 100% nghiêm trọng
  burnDays: 90,             // spending speed is measured over the last 90 days
  runOutMarginDays: 30,     // running out more than 30 days before year end is at least cao
  nearThreshold: 0.9,       // [90%, 100%) of the head's limit: "sát ngưỡng thẩm quyền"
  precedentDays: 365,       // precedents come from the 12 months before submission
  ratioLow: 0.5,            // a similar amount is between half and double
  ratioHigh: 2,
  minSimilar: 3,            // fewer similar requests than this: "chưa đủ tiền lệ"
  badShare: 0.5,            // at least half refused or sent back: cao
  topSimilar: 5,            // precedents shown
  p90Min: 5,                // approved requests needed before "above 90% of them" means anything
  priceWarn: 0.1,           // this amount at least 10% above the median of the same kind approved for the unit: "Giá ⚠"
  priceBlock: 0.3,          // at least 30% above it: the suggestion says to send it back and ask
  splitDays: 14,            // a split purchase falls within two weeks
  newVendorShare: 0.5,      // a first payment of at least half the head's threshold
  recurring: { minAgeDays: 270, gapMin: 270, gapMax: 450, minPast: 3, minShare: 0.5, low: 0.05, high: 0.15 },
  nameMatch: { minShare: 0.75, minWords: 2, maxCandidates: 3 }, // spec 2, C4: share of the subject's words, shared words, candidates shown
  assetSoonDays: 30,        // an asset expiring within 30 days: the request is probably its renewal
  assetTitleShare: 0.5,     // an asset is "the same thing" when it has half of the request title's words
  graphNodes: 25,           // the small graph of the panel
  conflictStaleDays: 7,     // the bulletin: a data conflict open a week or more is cao
  staleFileDays: 30,        // the bulletin: an uploaded department file not renewed for a month is likely out of date
  phieuQuaHanDays: 7,       // the bulletin and the ticket list: a data change ticket not matched in a week is late
  overdueHighDays: 7,       // the bulletin: a review waiting a week or more is cao
}

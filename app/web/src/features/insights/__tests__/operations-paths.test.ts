// SPDX-License-Identifier: Apache-2.0
// Đường đi thực tế beside the columns of Theo dõi tiến độ, rendered from the mock's answer.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { thayDoiPaths } from '../../../../dev/fixtures.ts'

test('the columns show the actual paths a leader opened, with the design comparison', async () => {
  const paths = thayDoiPaths('admin', 'mua-sam', '1')
  const html = await renderSfc('features/insights/OperationsBoard.vue', { processKey: 'mua-sam', leader: true, paths, callApi: async () => null })
  assert.match(html, /Đường đi thực tế/)
  assert.match(html, new RegExp(`Phiên bản ${paths.phienBan}:`))
  assert.match(html, /Theo thiết kế|Ngoài thiết kế/)
})

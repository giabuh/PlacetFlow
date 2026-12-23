// SPDX-License-Identifier: Apache-2.0
// Keeps two events of a shared machine out of a proof. Neither can happen to a person using the product.
import type { Page } from 'playwright'

export async function steady(page: Page) {
  // The dev server reloads the page when anybody saves a file of the core, which loses what the mock holds. It is not told.
  await page.routeWebSocket(() => true, () => {})
  // Chrome drops the files it is loading when a network interface comes or goes, as containers do; Node does not.
  await page.route('http://127.0.0.1:*/**', async (route) => route.fulfill({ response: await route.fetch() }))
}

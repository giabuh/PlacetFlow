// SPDX-License-Identifier: Apache-2.0
// The Studio of the earlier version opens an application it already has or one imported from a package; it no longer makes new ones.
import { fileURLToPath } from 'node:url'
import type { Page } from 'playwright'

const PACKAGE = fileURLToPath(new URL('../../../app/server/studio/enrollment/fixtures/valid.json', import.meta.url))

// Leaves the imported application open in its dialog, on the first tab.
export async function openEarlierVersion(page: Page) {
  const studio = (name: string) => page.locator('#studio-' + name)
  // The way to it shows to whoever has such an application, or has just tried to install a package of it.
  if (!(await studio('open').isVisible())) {
    await page.locator('#start-import').click()
    await page.locator('#start-install').click()
    await page.locator('#install-file').setInputFiles(PACKAGE)
    await studio('open').waitFor()
    await page.keyboard.press('Escape')
  }
  await studio('open').click()
  // Off while the list is read; a file picked then is dropped.
  await page.locator('#studio-file:enabled').waitFor({ state: 'attached' })
  await studio('file').setInputFiles(PACKAGE)
  await studio('import').click()
  await studio('import').waitFor({ state: 'detached' })
  if (!(await studio('review').isVisible())) await studio('open').click()
}

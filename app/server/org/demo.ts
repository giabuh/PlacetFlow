// SPDX-License-Identifier: Apache-2.0
// Which sample organization a demo deployment runs (DEMO_ORG, read only when DEMO_DATA is on). The enterprise unless it
// says truong; a school install from before keeps its data because app-migrate stops until its .env says truong.
import { join } from 'node:path'
import type { DemoOrg } from './types.ts'

export const demoOrgOf = (env: { DEMO_ORG?: string }): DemoOrg => (env.DEMO_ORG === 'truong' ? 'truong' : 'doanh-nghiep')
export const DEMO_ORG: DemoOrg = demoOrgOf(process.env)
export const ENTERPRISE_NAME = 'CÔNG TY CỔ PHẦN PLACETFLOW (BẢN DEMO)'

// The school's processes stay in processes/ (many tests read them there); the enterprise's sit in a subfolder, which
// deployBundled does not see in school mode because it reads one folder without recursing.
export const bundledDir = (root: string, org: DemoOrg = DEMO_ORG): string => (org === 'doanh-nghiep' ? join(root, 'processes', 'doanh-nghiep') : join(root, 'processes'))

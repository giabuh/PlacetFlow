// SPDX-License-Identifier: Apache-2.0
// Which sample organization a demo deployment runs (DEMO_ORG, read only when DEMO_DATA is on). Unset or unknown is the
// school, so an existing install and its upgrades never load enterprise silos on top of school data.
import { join } from 'node:path'

export const demoOrgOf = (env) => (env.DEMO_ORG === 'doanh-nghiep' ? 'doanh-nghiep' : 'truong')
export const DEMO_ORG = demoOrgOf(process.env)
export const ENTERPRISE_NAME = 'CÔNG TY CỔ PHẦN DX-OS (BẢN DEMO)'

// The school's processes stay in processes/ (many tests read them there); the enterprise's sit in a subfolder, which
// deployBundled does not see in school mode because it reads one folder without recursing.
export const bundledDir = (root, org = DEMO_ORG) => (org === 'doanh-nghiep' ? join(root, 'processes', 'doanh-nghiep') : join(root, 'processes'))

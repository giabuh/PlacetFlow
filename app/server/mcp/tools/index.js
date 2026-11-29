// SPDX-License-Identifier: Apache-2.0
// Every tool the door can offer; routes.js filters them by the person's roles.
import { congViecTools } from './cong-viec.js'
import { ekgTools } from './ekg.js'
import { quanTriTools } from './quan-tri.js'
import { heThongTools } from './he-thong.js'
import { nhacTools } from './nhac.js'
import { theCongViecTools } from './the-cong-viec.js'
import { theQuyTrinhTools } from './the-quy-trinh.js'
import { theToChucTools } from './the-to-chuc.js'
import { docTools } from './doc.js'
import { ghiTools } from './ghi.js'
import { thietKeTools } from './thiet-ke.js'

export const allTools = [...docTools, ...ghiTools, ...thietKeTools, ...congViecTools, ...ekgTools, ...quanTriTools, ...heThongTools,
  ...nhacTools, ...theCongViecTools, ...theQuyTrinhTools, ...theToChucTools]

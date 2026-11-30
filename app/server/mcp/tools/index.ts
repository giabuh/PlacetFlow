// SPDX-License-Identifier: Apache-2.0
// Every tool the door can offer; routes.ts filters them by the person's roles.
import { congViecTools } from './cong-viec.ts'
import { ekgTools } from './ekg.ts'
import { quanTriTools } from './quan-tri.ts'
import { heThongTools } from './he-thong.ts'
import { nhacTools } from './nhac.ts'
import { theCongViecTools } from './the-cong-viec.ts'
import { theQuyTrinhTools } from './the-quy-trinh.ts'
import { theToChucTools } from './the-to-chuc.ts'
import { docTools } from './doc.ts'
import { ghiTools } from './ghi.ts'
import { thietKeTools } from './thiet-ke.ts'
import type { McpTool } from '../types.ts'

export const allTools: McpTool[] = [...docTools, ...ghiTools, ...thietKeTools, ...congViecTools, ...ekgTools, ...quanTriTools, ...heThongTools,
  ...nhacTools, ...theCongViecTools, ...theQuyTrinhTools, ...theToChucTools]

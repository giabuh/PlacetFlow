// SPDX-License-Identifier: Apache-2.0
import keycloakIcon from './icons/keycloak.svg'
import postgresqlIcon from './icons/postgresql.svg'
import ollamaIcon from './icons/ollama.svg'
import mcpIcon from './icons/model-context-protocol-icon.svg'
import mattermostIcon from './icons/mattermost-icon.svg'
import noderedIcon from './icons/nodered.svg'
import jsonldIcon from './icons/json-ld.svg'

import workflowGlyph from './icons/ui/workflow.svg?raw'
import waypointsGlyph from './icons/ui/waypoints.svg?raw'
import bracesGlyph from './icons/ui/braces.svg?raw'
import hardDriveGlyph from './icons/ui/hard-drive.svg?raw'

export type HeroTint = 'blue' | 'amber' | 'teal'

export interface HeroEntity {
  id: string
  ring: 'inner' | 'outer'
  name: string
  layer: string
  desc: string
  tint: HeroTint
  icon?: string
  glyph?: string
}

export const HERO_ENTITIES: HeroEntity[] = [
  // Inner orbit (5 core engines)
  {
    id: 'keycloak',
    ring: 'inner',
    name: 'Keycloak',
    layer: 'ĐỊNH DANH',
    desc: 'Đăng nhập một lần (SSO) và xác nhận Passkey cho mọi phân hệ.',
    tint: 'blue',
    icon: keycloakIcon,
  },
  {
    id: 'postgresql',
    ring: 'inner',
    name: 'PostgreSQL',
    layer: 'DỮ LIỆU',
    desc: 'Lưu hồ sơ, phân quyền tận dòng bằng RLS và sổ cái SHA-256.',
    tint: 'blue',
    icon: postgresqlIcon,
  },
  {
    id: 'flowable',
    ring: 'inner',
    name: 'Flowable',
    layer: 'QUY TRÌNH',
    desc: 'Chạy quy trình BPMN 2.0, bảng quyết định DMN 1.3 và worker plugin.',
    tint: 'amber',
    glyph: workflowGlyph,
  },
  {
    id: 'ollama',
    ring: 'inner',
    name: 'Ollama Qwen3',
    layer: 'AI TẠI CHỖ',
    desc: 'Chạy mô hình qwen3:4b-instruct ngay trên máy chủ của doanh nghiệp.',
    tint: 'teal',
    icon: ollamaIcon,
  },
  {
    id: 'mcp',
    ring: 'inner',
    name: 'MCP · 39 tools',
    layer: 'TRỢ LÝ',
    desc: 'Cửa MCP cho trợ lý AI đọc, chuẩn bị và xác nhận theo đúng quyền người dùng.',
    tint: 'amber',
    icon: mcpIcon,
  },

  // Outer orbit (6 ecosystem layers)
  {
    id: 'apisix',
    ring: 'outer',
    name: 'Apache APISIX',
    layer: 'CỔNG API',
    desc: 'Cổng vào duy nhất kiểm JWT zero-trust và định tuyến API.',
    tint: 'blue',
    glyph: waypointsGlyph,
  },
  {
    id: 'postgrest',
    ring: 'outer',
    name: 'PostgREST',
    layer: 'API DỮ LIỆU',
    desc: 'Sinh REST API trực tiếp từ PostgreSQL giữ nguyên chính sách RLS.',
    tint: 'teal',
    glyph: bracesGlyph,
  },
  {
    id: 'seaweedfs',
    ring: 'outer',
    name: 'SeaweedFS',
    layer: 'LƯU TRỮ',
    desc: 'Lưu tệp đính kèm và bằng chứng hồ sơ theo chuẩn S3.',
    tint: 'amber',
    glyph: hardDriveGlyph,
  },
  {
    id: 'mattermost',
    ring: 'outer',
    name: 'Mattermost',
    layer: 'THÔNG BÁO',
    desc: 'Kênh chat nội bộ nhắc việc quá hạn và trợ lý chat theo quyền xử lý.',
    tint: 'blue',
    icon: mattermostIcon,
  },
  {
    id: 'nodered',
    ring: 'outer',
    name: 'Node-RED',
    layer: 'LIÊN THÔNG',
    desc: 'Nối webhook có chữ ký và luồng dữ liệu với phần mềm sẵn có.',
    tint: 'amber',
    icon: noderedIcon,
  },
  {
    id: 'jsonld',
    ring: 'outer',
    name: 'JSON-LD / NGSI-LD',
    layer: 'DỮ LIỆU MỞ',
    desc: 'Xuất đồ thị tổ chức EKG theo chuẩn W3C JSON-LD 1.1 và ETSI NGSI-LD.',
    tint: 'teal',
    icon: jsonldIcon,
  },
]

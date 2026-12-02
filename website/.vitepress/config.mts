// SPDX-License-Identifier: Apache-2.0
import { defineConfig } from 'vitepress'
import { applyTableLayoutPlugin } from './tableLayout.ts'

export default defineConfig({
  base: '/PlacetFlow/',
  lang: 'vi-VN',
  title: 'PlacetFlow Docs',
  description: 'Tài liệu nền tảng quy trình số nguồn mở DX-OS Open-Core — Mỗi chữ ký đều có căn cứ.',
  srcDir: '.src',
  outDir: '.vitepress/dist',
  cleanUrls: true,
  ignoreDeadLinks: true,

  markdown: {
    config(md) {
      const orig = md.renderer.rules.code_inline
      md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
        const token = tokens[idx]
        token.attrSet('v-pre', '')
        const rendered = orig
          ? orig(tokens, idx, options, env, self)
          : self.renderToken(tokens, idx, options)
        // Inside tables, insert lossless <wbr> break points in long paths/env vars so lines wrap at / or _ instead of mid-word.
        if (token.meta?.inTable && token.content.length >= 18) {
          return rendered.replace(/^(<code[^>]*>)([\s\S]*)(<\/code>)$/, (_m, open, body: string, close) => {
            const withSlashes = body.replace(/(?<=\S)\/+(?=\S)/g, '$&<wbr>')
            const withUnderscores =
              !body.includes(' ') && token.content.length >= 22
                ? withSlashes.replace(/(?<=\S)_(?=\S)/g, '_<wbr>')
                : withSlashes
            return `${open}${withUnderscores}${close}`
          })
        }
        return rendered
      }
      const origFence = md.renderer.rules.fence
      md.renderer.rules.fence = (tokens, idx, options, env, self) => {
        const token = tokens[idx]
        if (token.info.trim() === 'mermaid') {
          return `<MermaidDiagram encoded="${encodeURIComponent(token.content)}" />\n`
        }
        return origFence ? origFence(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
      }
      applyTableLayoutPlugin(md)
    },
  },

  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/PlacetFlow/logo.svg' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    ['link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;700;800&family=JetBrains+Mono:wght@500;700&display=swap' }],
    ['script', {}, "document.documentElement.classList.add('pf-js')"],
  ],

  themeConfig: {
    logo: '/logo.svg',
    siteTitle: 'PlacetFlow Docs',

    nav: [
      { text: 'Tài liệu', link: '/README' },
      { text: 'Chấm thi OLP', link: '/guides/JUDGING_GUIDE' },
      { text: 'Kiến trúc', link: '/ARCHITECTURE' },
      { text: '15 ADR', link: '/adr/0001-keycloak' },
      { text: 'PlacetFlow Hub', link: 'https://placetflow-hub.baoluu674.workers.dev/' },
      { text: 'Dùng thử', link: 'https://placetflow.hutech.online:8443' },
    ],

    sidebar: [
      {
        text: 'Dành cho Giám khảo',
        items: [
          { text: 'Mục lục tài liệu', link: '/README' },
          { text: 'Hướng dẫn chấm thi (OLP 2026)', link: '/guides/JUDGING_GUIDE' },
          { text: 'Bài toán và điểm mới', link: '/PROBLEM' },
          { text: 'Lộ trình trải nghiệm nhanh', link: '/DEMO_SCRIPT' },
          { text: 'Mô hình AI và kết quả đo', link: '/AI_EVALUATION' },
          { text: 'Hạn chế đã biết', link: '/LIMITATIONS' },
        ],
      },
      {
        text: 'Người dùng & Triển khai',
        items: [
          { text: 'Hướng dẫn sử dụng', link: '/USER_GUIDE' },
          { text: 'Môi trường phát triển', link: '/DEVELOPMENT_SETUP' },
          { text: 'Triển khai sạch cho tổ chức', link: '/guides/DEPLOY_FOR_ORGANIZATION' },
          { text: 'Cấu hình hệ thống (.env)', link: '/guides/CONFIGURATION' },
          { text: 'Vận hành & Khắc phục sự cố', link: '/guides/VAN_HANH' },
          { text: 'Nâng cấp phiên bản', link: '/guides/UPGRADING' },
          { text: 'Đăng nhập Google Workspace', link: '/guides/SSO_GOOGLE' },
        ],
      },
      {
        text: 'Kiến trúc & Mở rộng Tầng 3',
        items: [
          { text: 'Kiến trúc & 4 nguyên lý DX-OS', link: '/ARCHITECTURE' },
          { text: 'Thêm quy trình BPMN / DMN', link: '/guides/ADD_A_PROCESS' },
          { text: 'Viết plugin ngoài lõi', link: '/guides/VIET_PLUGIN' },
          { text: 'Tài liệu API (BFF)', link: '/API_REFERENCE' },
          { text: 'Hệ thống giao diện', link: '/design/DESIGN_SYSTEM' },
          { text: 'Quy ước mã nguồn', link: '/CODE_STYLE_GUIDE' },
          { text: 'Giấy phép bên thứ ba', link: '/THIRD_PARTY_LICENSES' },
        ],
      },
      {
        text: 'Quyết định kiến trúc (ADR)',
        collapsed: true,
        items: [
          { text: '0001 · Keycloak SSO', link: '/adr/0001-keycloak' },
          { text: '0002 · Apache APISIX', link: '/adr/0002-apisix' },
          { text: '0003 · PostgreSQL + PostgREST', link: '/adr/0003-postgrest' },
          { text: '0004 · SeaweedFS S3', link: '/adr/0004-seaweedfs' },
          { text: '0005 · Flowable BPMN/DMN', link: '/adr/0005-flowable' },
          { text: '0006 · Ollama + Qwen3-4B', link: '/adr/0006-ollama-qwen3' },
          { text: '0007 · Sổ ghi trong PostgreSQL', link: '/adr/0007-so-ghi-postgresql' },
          { text: '0008 · Mốc sổ ghi chống sửa lén', link: '/adr/0008-moc-so-ghi' },
          { text: '0009 · Hộp đen quyết định', link: '/adr/0009-hop-den-quyet-dinh' },
          { text: '0010 · Bản sao số & JSON-LD', link: '/adr/0010-ban-sao-so' },
          { text: '0011 · Khung vẽ tập con BPMN', link: '/adr/0011-khung-ve-tap-con-bpmn' },
          { text: '0012 · Plugin chạy ngoài lõi', link: '/adr/0012-plugin-ngoai-loi' },
          { text: '0013 · Năng lực thiết bị & Passkey', link: '/adr/0013-nang-luc-thiet-bi' },
          { text: '0014 · Danh mục plugin ký số', link: '/adr/0014-danh-muc-plugin' },
          { text: '0015 · Cổng MCP OAuth 2.1', link: '/adr/0015-mcp' },
        ],
      },
      {
        text: 'Dự án & Cộng đồng',
        items: [
          { text: 'Lộ trình phát triển', link: '/du-an/ROADMAP' },
          { text: 'Lịch sử thay đổi', link: '/du-an/CHANGELOG' },
          { text: 'Hướng dẫn đóng góp', link: '/du-an/CONTRIBUTING' },
          { text: 'Chính sách bảo mật', link: '/du-an/SECURITY' },
          { text: 'Quy tắc ứng xử', link: '/du-an/CODE_OF_CONDUCT' },
        ],
      },
    ],

    socialLinks: [
      { icon: 'github', link: 'https://github.com/giabuh/PlacetFlow' },
    ],

    search: {
      provider: 'local',
      options: {
        translations: {
          button: { buttonText: 'Tìm tài liệu', buttonAriaLabel: 'Tìm tài liệu' },
          modal: {
            noResultsText: 'Không tìm thấy kết quả cho',
            resetButtonTitle: 'Xóa tìm kiếm',
            footer: { selectText: 'chọn', navigateText: 'di chuyển', closeText: 'đóng' },
          },
        },
      },
    },

    outline: { label: 'Trên trang này', level: [2, 3] },
    docFooter: { prev: 'Trang trước', next: 'Trang tiếp' },
    darkModeSwitchLabel: 'Giao diện',
    sidebarMenuLabel: 'Danh mục',
    returnToTopLabel: 'Lên đầu trang',

    footer: {
      message: 'Phát hành theo giấy phép <a href="https://github.com/giabuh/PlacetFlow/blob/main/LICENSE">Apache-2.0</a> · Tuân thủ chuẩn <a href="https://github.com/giabuh/PlacetFlow/blob/main/REUSE.toml">REUSE 3.3</a>.',
      copyright: 'PlacetFlow · Bài dự thi OLP Phần mềm Nguồn mở 2026 (DX-OS Open-Core)',
    },
  },
})

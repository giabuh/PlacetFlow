// SPDX-License-Identifier: Apache-2.0
// Stages canonical Markdown docs and brand assets from the repository root into website/.src/
// so VitePress always publishes a single source of truth without duplicating files in git.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(WEB, '..')
const SRC = join(WEB, '.src')
const DOCS = join(ROOT, 'docs')
const GH_BLOB = 'https://github.com/giabuh/PlacetFlow/blob/main'
const GH_TREE = 'https://github.com/giabuh/PlacetFlow/tree/main'

const ROOT_DOCS = ['ROADMAP.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md']
const ROOT_DOC_SET = new Set(ROOT_DOCS)

// Escape angle-bracket placeholders like <tên đơn vị> outside fenced/inline code so Vue SFC parsing never fails.
const HTML_TAG_RE = /^<\/?(?:a|abbr|b|br|code|details|div|em|figure|figcaption|h[1-6]|hr|i|img|kbd|li|ol|p|picture|pre|small|source|span|strong|sub|summary|sup|table|tbody|td|th|thead|tr|u|ul)\b/i
function sanitizeForVue(md: string): string {
  const lines = md.split(/\r?\n/)
  let inFence = false
  return lines.map((line) => {
    if (/^\s*```/.test(line)) { inFence = !inFence; return line }
    if (inFence) return line
    // Split by inline code spans so backticked code stays untouched.
    return line.split(/(`[^`]*`)/g).map((seg, idx) => {
      if (idx % 2 === 1) return seg
      return seg
        .replace(/\{\{/g, '&#123;&#123;')
        .replace(/\}\}/g, '&#125;&#125;')
        .replace(/<([A-Za-zÀ-ỹ][^<>\n]{0,60})>/g, (full) => {
          if (/^https?:\/\//i.test(full.slice(1, -1)) || HTML_TAG_RE.test(full)) return full
          return full.replace('<', '&lt;').replace('>', '&gt;')
        })
    }).join('')
  }).join('\n')
}

function rewriteDocLinks(md: string, depth: number): string {
  const upPrefix = depth === 0 ? '../' : '../../'
  const out = md.replace(/\]\(([^)\s]+)\)/g, (full, target: string) => {
    if (/^(https?:|mailto:|#)/.test(target)) return full
    const [rawPath, hash] = target.split('#')
    const suffix = hash ? `#${hash}` : ''
    if (rawPath.startsWith(upPrefix)) {
      const rootRel = rawPath.slice(upPrefix.length)
      if (ROOT_DOC_SET.has(rootRel)) return `](/du-an/${rootRel}${suffix})`
      if (rootRel === 'README.md') return `](/${suffix})`
      const base = rootRel.endsWith('/') ? GH_TREE : GH_BLOB
      return `](${base}/${rootRel}${suffix})`
    }
    // Directory links like `adr/` -> link to index or GitHub tree.
    if (rawPath === 'adr/' || rawPath === './adr/') return `](/adr/0001-keycloak)`
    return full
  })
  return sanitizeForVue(out)
}

function copyMdTree(srcDir: string, destDir: string, depth = 0): void {
  mkdirSync(destDir, { recursive: true })
  for (const ent of readdirSync(srcDir, { withFileTypes: true })) {
    const from = join(srcDir, ent.name)
    const to = join(destDir, ent.name)
    if (ent.isDirectory()) {
      if (['thuyet_trinh', 'notes', 'superpowers', 'phac-thao', 'logos', 'logos-chi-tiet', 'qa'].includes(ent.name)) continue
      copyMdTree(from, to, depth + 1)
    } else if (ent.name.endsWith('.md')) {
      if (ent.name === 'JUDGING_GUIDE.md') continue
      let content = readFileSync(from, 'utf8')
      // Tuck the long one-liner SVG->PNG Playwright export command into a collapsible block on the web portal.
      if (ent.name === 'ARCHITECTURE.md') {
        content = content.replace(
          / Xuất lại ảnh tĩnh \[design\/so-do-kien-truc\.png\]\(design\/so-do-kien-truc\.png\) dùng khi trình chiếu: `([^`]+)`\./,
          '\n\n<details>\n<summary>Lệnh xuất lại ảnh tĩnh PNG từ sơ đồ SVG (dành cho người bảo trì)</summary>\n\n```bash\n$1\n```\n\n</details>',
        )
      }
      // Keep the public web docs index product-focused while preserving JUDGING_GUIDE.md in GitHub docs/.
      if (depth === 0 && ent.name === 'README.md') {
        content = content
          .replace(
            'J["Giám khảo OLP<br/>Chấm thi · Bài toán · Demo"]',
            'J["Tổng quan<br/>Bài toán · Kiến trúc · Demo"]',
          )
          .replace(/^## Giám khảo$/m, '## Tổng quan')
          .replace(/^\| \[Hướng dẫn chấm thi\]\(guides\/JUDGING_GUIDE\.md\)[^\n]*\n/m, '')
      }
      if (depth === 0 && ent.name === 'PROBLEM.md') {
        content = content.replace(
          /\[JUDGING_GUIDE\.md\]\(guides\/JUDGING_GUIDE\.md\)/g,
          '[DEPLOY_FOR_ORGANIZATION.md](guides/DEPLOY_FOR_ORGANIZATION.md)',
        )
      }
      writeFileSync(to, rewriteDocLinks(content, depth), 'utf8')
    } else if (/\.(png|svg|jpg|jpeg|webp)$/i.test(ent.name) && (srcDir.endsWith('brand') || /^(anh-|so-do-kien-truc|giao-dien-v2)/.test(ent.name))) {
      cpSync(from, to)
    }
  }
}

rmSync(SRC, { recursive: true, force: true })
mkdirSync(join(SRC, 'public'), { recursive: true })
mkdirSync(join(SRC, 'du-an'), { recursive: true })

copyMdTree(DOCS, SRC, 0)

for (const name of ROOT_DOCS) {
  const from = join(ROOT, name)
  if (!existsSync(from)) continue
  let content = readFileSync(from, 'utf8')
  // Rewrite repo-root relative links inside ROADMAP/CHANGELOG/CONTRIBUTING/SECURITY.
  content = content.replace(/\]\(([^)\s]+)\)/g, (full, target: string) => {
    if (/^(https?:|mailto:|#)/.test(target)) return full
    const [rawPath, hash] = target.split('#')
    const suffix = hash ? `#${hash}` : ''
    if (rawPath.startsWith('docs/')) return `](/${rawPath.slice(5)}${suffix})`
    if (ROOT_DOC_SET.has(rawPath)) return `](/du-an/${rawPath}${suffix})`
    const base = rawPath.endsWith('/') ? GH_TREE : GH_BLOB
    return `](${base}/${rawPath}${suffix})`
  })
  writeFileSync(join(SRC, 'du-an', name), sanitizeForVue(content), 'utf8')
}

const homeMd = readFileSync(join(WEB, 'home.md'), 'utf8')
writeFileSync(join(SRC, 'index.md'), homeMd, 'utf8')
cpSync(join(DOCS, 'brand', 'logo.svg'), join(SRC, 'public', 'logo.svg'))
cpSync(join(DOCS, 'design', 'anh-duyet-ho-so.png'), join(SRC, 'public', 'hero.png'))
cpSync(join(DOCS, 'design', 'so-do-kien-truc.svg'), join(SRC, 'public', 'so-do-kien-truc.svg'))
console.log('Prepared VitePress docs in website/.src/')

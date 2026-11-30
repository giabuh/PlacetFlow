#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Run from the repo root: node --env-file=.env scripts/seed-demo.mts [--force]
import { execFileSync } from 'node:child_process'
import { seed, checkShape, shouldSeed } from '../app/data/demo-seed/runner.mts'

if (!shouldSeed(process.env)) {
  console.log(process.env.DEMO_DATA === 'false' ? 'Bản sạch: không nạp dữ liệu mẫu.' : 'Gói này tự nạp dữ liệu riêng, bỏ qua seed đề nghị mẫu.')
  process.exit(0)
}
if (!process.env.DEMO_USER_PASSWORD) { console.error('Thiếu DEMO_USER_PASSWORD trong .env.'); process.exit(1) }
if (!process.argv.includes('--force')) {
  const count = execFileSync('docker', ['compose', 'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-tAc', 'SELECT count(*) FROM api.requests'], { encoding: 'utf8' }).trim()
  if (count !== '0') { console.log('Đã có đề nghị, bỏ qua seed (--force để chạy lại).'); process.exit(0) }
}
const org = process.env.DEMO_ORG === 'truong' ? 'truong' : 'doanh-nghiep'
const { SCENARIOS } = await import(`../app/data/demo-seed/${org}.mts`)
checkShape(SCENARIOS)
// Made inside the app container: the Vietnamese font is there (FONT_PATH in app/Dockerfile), not on a Windows or macOS host.
const pdf = org === 'truong'
  ? execFileSync('docker', ['compose', 'exec', '-T', 'app', 'node', 'eval/make-pdf.ts', 'eval/fixtures/dev/de-cuong-tot.txt'], { maxBuffer: 16 << 20 })
  : undefined
const r = await seed({ base: process.env.PUBLIC_URL ?? 'http://localhost:9080', password: process.env.DEMO_USER_PASSWORD, scenarios: SCENARIOS, pdf })
console.log(`Seed dữ liệu mẫu xong: ${r.done} đề nghị, bỏ qua ${r.skipped}.`)

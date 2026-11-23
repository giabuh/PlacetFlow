#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Usage: node scripts/plugin-kiem.mjs <plugin.json>  — the same manifest checks the BFF runs on install, offline.
import { readFileSync } from 'node:fs'
import { checkManifest } from '../app/server/plugins/manifest.js'

const file = process.argv[2]
if (!file) { console.error('Cách dùng: node scripts/plugin-kiem.mjs <plugin.json>'); process.exit(2) }
let problems
try { problems = checkManifest(JSON.parse(readFileSync(file, 'utf8'))).problems } catch (e) { problems = [`Không đọc được ${file}: ${e.message}`] }
if (problems.length) { console.error(problems.map((p) => `- ${p}`).join('\n')); process.exit(1) }
console.log('Bản kê khai hợp lệ')

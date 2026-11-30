// SPDX-License-Identifier: Apache-2.0
// The running core's version: app/package.json, read once.
import { readFileSync } from 'node:fs'

const version: string = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version
export const coreVersion = (): string => version

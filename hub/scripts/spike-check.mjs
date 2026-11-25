// SPDX-License-Identifier: Apache-2.0
import { parseTrustedKeys, verifyIndex } from '../../app/server/plugins/signing.js'
const r = await (await fetch('http://127.0.0.1:8787/api/spike')).json()
const keyId = r.line.split(' ')[0]
verifyIndex(Buffer.from(r.text, 'utf8'), r.line, parseTrustedKeys(`${keyId}:${r.publicKey}`))
if (!r.manifestProblems || !r.indexProblems || r.graph.start !== 's' || r.graph.edges.length !== 1) throw new Error('core modules misbehave: ' + JSON.stringify(r))
console.log('spike ok', keyId)

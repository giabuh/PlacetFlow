// SPDX-License-Identifier: Apache-2.0
import { loadKey, signLine } from './sign.js'
import { checkManifest } from '../../../app/server/plugins/manifest.js'
import { parseIndex } from '../../../app/server/plugins/catalog-index.js'
import { parseXml } from '../../../app/server/workflow/bpmn.js'
import { flowGraph, graphJson } from '../../../app/server/workflow/progress.js'

export default {
  async fetch(req, env) {
    const url = new URL(req.url)
    if (url.pathname === '/api/spike') {
      const key = await loadKey(env.HUB_SIGNING_KEY)
      const text = '{"spike":"Kiểm tra"}\n'
      const xml = '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="p"><startEvent id="s"/><endEvent id="e"/><sequenceFlow id="f" sourceRef="s" targetRef="e"/></process></definitions>'
      return Response.json({
        text, line: await signLine(text, key), publicKey: key.publicKey,
        manifestProblems: checkManifest({}).problems.length > 0,
        indexProblems: parseIndex(new TextEncoder().encode('{}')).problems.length > 0,
        graph: graphJson(flowGraph(parseXml(xml))),
      })
    }
    return new Response('Không tìm thấy', { status: 404 })
  },
}

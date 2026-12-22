// SPDX-License-Identifier: Apache-2.0
// What the checks of a generic application read from the platform, the same things an ordinary Canvas deployment reads.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { loadOrg, orgFindings } from '../canvas/org.ts'
import { labelCtx } from '../canvas/structure.ts'
import type { CanvasFinding, CanvasGraph, CanvasOrg, CanvasRole } from '../canvas/types.ts'
import { loadConfig } from '../org/config.ts'
import { keycloak } from '../org/users.ts'
import { enabledPlugins } from '../plugins/registry.ts'
import { access, type Book } from '../registers/model.ts'
import { loadSources } from '../sources/lookup.ts'
import type { Env } from './generic.ts'
import { studioKey, type Workspace } from './workspace.ts'

// The register a workflow writes to, when this administrator owns it or its owner already allowed this application.
async function linkedBook(gw: Ctx['gw'], svc: string, req: FastifyRequest, workspace: Workspace | undefined, app: string): Promise<Book | undefined> {
  const id = workspace?.record?.register
  if (!id) return
  const [book] = await gw<Book[]>(svc, '/data/register_book?id=eq.' + id)
  if (!book || access(book, req.user)?.manage) return book
  const allowed = await gw<unknown[]>(svc, `/data/register_workflow?select=book&book=eq.${id}&process_key=eq.${studioKey(app)}&owner=eq.${encodeURIComponent(book.owner)}`)
  return allowed.length ? book : undefined
}

export async function platformOf(app: FastifyInstance, { gw, bffToken, idp }: Pick<Ctx, 'gw' | 'bffToken' | 'idp'>, req: FastifyRequest,
  svc: string, id: string, graph: CanvasGraph, roleList: CanvasRole[]): Promise<Omit<Env, 'id' | 'roles' | 'actor'>> {
  const service = graph.process.congKhai
  // An unreadable source, plugin or service list stops the request: a release must not pass a check nobody could run.
  const [sources, plugins, services, { terms }, book] = await Promise.all([
    loadSources(gw, svc),
    graph.nodes.some((n) => n.kind === 'plugin') ? enabledPlugins({ gw, bffToken }) : undefined,
    service ? app.dichVu.list() : [],
    loadConfig(gw, svc, req.log),
    linkedBook(gw, svc, req, graph.process.workspace, id),
  ])
  // Who holds each group only adds warnings.
  let org: CanvasOrg | null = null
  try {
    org = await loadOrg({ gw, svc, kc: keycloak(idp), log: req.log })
  } catch (err) {
    req.log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'organization unavailable for the release check')
  }
  const also = (g: CanvasGraph): CanvasFinding[] => {
    const others = services.filter((d) => d.key !== g.process.key)
    const taken = others.find((d) => d.ma === service?.ma)
    const prefix = others.find((d) => d.cfg.tienTo === service?.tienTo)
    return [
      ...(org ? orgFindings(g, org, labelCtx({ sources, roleList, terms })) : []),
      ...(taken ? [{ severity: 'error' as const, code: 'cong-khai-ma-trung', message: `Mã dịch vụ "${taken.ma}" đang được quy trình "${taken.ten}" dùng` }] : []),
      ...(prefix ? [{ severity: 'warning' as const, code: 'cong-khai-tien-to-trung', message: `Chữ đầu số "${prefix.cfg.tienTo}" đang được dịch vụ "${prefix.ten}" dùng: hai dịch vụ sẽ gọi số giống nhau trên màn hình sảnh` }] : []),
    ]
  }
  return { sources, plugins, terms, roleList, also, book }
}

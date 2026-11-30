// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Installed plugins and their run log, kept in api.plugin / api.plugin_run (028_plugin.sql) through the BFF's service token.
import { topicOf } from './manifest.ts'

const enc = encodeURIComponent
const call = async (db, path, opts) => db.gw(await db.bffToken(), path, opts)

export const listPlugins = (db, { includeRemoved = false } = {}) =>
  call(db, `/data/plugin?select=*${includeRemoved ? '' : '&removed_at=is.null'}&order=id`)

const patch = async (db, id, body) => {
  const rows = await call(db, `/data/plugin?id=eq.${enc(id)}`, { method: 'PATCH', prefer: 'return=representation', body: { ...body, updated_at: new Date().toISOString() } })
  return rows[0] ?? null
}
export const markRemoved = (db, id) => patch(db, id, { removed_at: new Date().toISOString(), enabled: false })
export const setDisabled = (db, id, reason) => patch(db, id, { enabled: false, disabled_reason: reason })
export const setSource = (db, id, source) => patch(db, id, { source })

export async function getPlugin(db, id) {
  const rows = await call(db, `/data/plugin?id=eq.${enc(id)}`)
  return rows[0] ?? null
}

export async function savePlugin(db, { manifest, enabled, user }) {
  const rows = await call(db, '/data/plugin?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: { id: manifest.id, version: manifest.version, manifest, enabled, installed_by: user, removed_at: null, disabled_reason: null, updated_at: new Date().toISOString() },
  })
  return rows[0]
}

export async function setEnabled(db, id, enabled) {
  const rows = await call(db, `/data/plugin?id=eq.${enc(id)}`, {
    method: 'PATCH', prefer: 'return=representation', body: { enabled, ...(enabled ? { disabled_reason: null } : {}), updated_at: new Date().toISOString() },
  })
  return rows[0] ?? null
}

export async function enabledPlugins(db) {
  const rows = await call(db, '/data/plugin?select=*&enabled=eq.true&order=id')
  return new Map(rows.map((r) => [topicOf(r.manifest), r.manifest]))
}

// A failed log write must never fail the job that already ran.
export async function logRun(db, { log, ...run }) {
  try { await call(db, '/data/plugin_run', { method: 'POST', prefer: 'return=minimal', body: run }) }
  catch (err) { log?.error?.({ err, plugin: run.plugin_id, job: run.job_id }, 'plugin run not logged') }
}

// Runs made with one of these versions, from the run log: finished runs only (not the broker's "thu-hoi" rejection line, not failed attempts). Capped at RUNS_CAP rows.
export const RUNS_CAP = 500
export async function runsWithVersions(db, id, versions) {
  if (!versions.length) return []
  const list = enc(`(${versions.map((v) => `"${v}"`).join(',')})`)
  return call(db, `/data/plugin_run?select=process_instance_id,version,at&plugin_id=eq.${enc(id)}&version=in.${list}&job_id=neq.thu-hoi&outcome=eq.done&order=at.desc&limit=${RUNS_CAP}`)
}

export const recentRuns = (db, id, limit = 20) =>
  call(db, `/data/plugin_run?plugin_id=eq.${enc(id)}&order=at.desc&limit=${Number(limit) || 20}`)

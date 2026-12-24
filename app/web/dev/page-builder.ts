// SPDX-License-Identifier: Apache-2.0
// Development-only host of the page builder (not part of the build): it owns the workspace and an undo list, as the Canvas does.
// ?app=<template id>  ?state=no-step|broken|readonly|arranged (the last two with a home page of three blocks)
import { createApp, defineComponent, h, ref } from 'vue'
import '../src/fonts.ts'
import '../src/theme.css'
import PageBuilder from '../src/features/page-builder/PageBuilder.vue'
import { flowOf, repair } from '../../server/studio/app.ts'
import { instantiate } from '../../server/studio/solution.ts'
import { templates } from '../../server/studio/templates.ts'
import type { Workspace } from '../../server/studio/workspace.ts'

const query = new URLSearchParams(location.search)
const state = query.get('state')
const template = templates.find((m) => m.id === (query.get('app') ?? 'nhap-kho'))!
const graph = instantiate(template, 'quan-ly', 'nhan-vien', template.steps.map(() => 'nhan-vien'))
if (state === 'no-step') graph.nodes = graph.nodes.filter((n) => n.kind !== 'staff')
const start: Workspace = state === 'arranged' || state === 'readonly' ? { ...template.workspace, pages: [{ id: 'home', kind: 'home', title: template.name, audience: [], nav: true,
  blocks: [{ id: 'stats', type: 'stats' }, { id: 'tasks', type: 'tasks' }, { id: 'records', type: 'records', view: 'list', scope: 'all' }] }] } : state !== 'broken' ? template.workspace : { ...template.workspace, pages: [
  { id: 'home', kind: 'home', title: template.name, audience: [], nav: true, blocks: [{ id: 'records', type: 'records', view: 'table', stages: ['stage-gone'], fields: { hide: ['gone'] } }, { id: 'button', type: 'button', title: 'Mở' }] },
  { id: 'step-gone', kind: 'step', step: 'gone', title: 'Bước đã bỏ', audience: [], nav: false, blocks: [{ id: 'form', type: 'form' }] }] }

const Host = defineComponent(() => {
  const past = ref<Workspace[]>([])
  const now = ref<Workspace>(start)
  const set = (next: Workspace) => { past.value = [...past.value, now.value]; now.value = next }
  Object.assign(globalThis, { builder: { get workspace() { return now.value }, get edits() { return past.value.length } } })
  return () => h('main', { class: 'flex h-screen flex-col' }, [h('div', { class: 'flex min-h-0 flex-1 flex-col' }, [
    h('div', { class: 'flex items-center gap-3 border-b border-ash px-3 py-1 text-small' }, [
      h('button', { id: 'dev-undo', type: 'button', disabled: !past.value.length, class: 'min-h-8 px-2 font-semibold', onClick: () => { now.value = past.value.at(-1)!; past.value = past.value.slice(0, -1) } }, 'Hoàn tác'),
      h('span', { id: 'dev-edits' }, past.value.length + ' thay đổi')]),
    h('div', { class: 'min-h-0 flex-1' }, h(PageBuilder, { graph, workspace: now.value, readonly: state === 'readonly',
      roles: [{ ma: 'quan-ly', ten: 'Quản lý' }, { ma: 'nhan-vien', ten: 'Nhân viên' }],
      registers: [{ id: '11111111-1111-4111-8111-111111111111', name: 'Kho hàng' }],
      workflows: [{ key: 'ban-hang', name: 'Cơ hội bán hàng', fields: [{ id: 'title', name: 'Khách hàng' }, { id: 'product', name: 'Sản phẩm' }] }, { key: 'de-nghi-mua-sam', name: 'Bàn giao' }],
      'onUpdate:workspace': set, onRepair: () => set(repair(flowOf(graph), now.value)) })),
  ])])
})
createApp(Host).mount('#app')

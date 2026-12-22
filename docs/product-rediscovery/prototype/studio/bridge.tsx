// SPDX-License-Identifier: Apache-2.0
import { createApp, h, shallowRef, ref, watch, nextTick } from 'vue'
import { useLayoutEffect, useRef } from 'react'
import CanvasBoard from '../web/src/features/canvas/components/CanvasBoard.vue'
import Inspector from '../web/src/features/canvas/components/Inspector.vue'
import { partId, usedIds } from '../web/src/features/canvas/model/contract.ts'
import { toasts } from '../web/src/ui/toast.ts'
import type { CanvasBoardExpose } from '../web/src/features/canvas/components/types.ts'
import { store, catalog, patch, dispatch, visibleFields } from './model.ts'
export let canvas: CanvasBoardExpose | null = null
function snapshot() {
  const state = shallowRef(store.get())
  const unsubscribe = store.onChange((next) => (state.value = next))
  return { state, unsubscribe }
}
export function Board({
  open,
  notify,
}: {
  open: (id: string, setup: boolean) => void
  notify: (msg: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const handler = useRef(open)
  handler.current = open
  useLayoutEffect(() => {
    const { state, unsubscribe } = snapshot()
    const instance = ref<CanvasBoardExpose | null>(null)
    const app = createApp({
      setup() {
        watch(
          () => toasts.length,
          (n) => {
            if (n) notify(toasts[n - 1].title)
          },
        )
        return () =>
          h(CanvasBoard, {
            ref: instance,
            graph: state.value.graph,
            selection: state.value.selection,
            editing: !!state.value.selection.length,
            catalog,
            onOps: dispatch,
            onSelect: (id: string | null) => {
              if (id) handler.current(id, false)
              else store.clear()
            },
            onOpenSetup: (id: string) => handler.current(id, true),
            onToggle: store.toggle,
            onSelectMany: store.selectMany,
            onUndo: store.undo,
            onRedo: store.redo,
            onNoteText: ({ id, text }: { id: string; text: string }) => dispatch([patch(id, 'text', text)]),
            onNoteLink: ({ id, target }: { id: string; target: string | null }) => {
              const g = state.value.graph
              dispatch([
                patch(id, 'attachedTo', target),
                patch(
                  id,
                  'linkId',
                  target ? (g.notes.find((n) => n.id === id)?.linkId ?? partId(id, 'Link', usedIds(g))) : null,
                ),
              ])
            },
          })
      },
    })
    app.mount(host.current!)
    canvas = instance.value
    let timer = 0
    const resize = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = window.setTimeout(() => canvas?.fit(), 120)
    })
    resize.observe(host.current!)
    return () => {
      resize.disconnect()
      clearTimeout(timer)
      canvas = null
      unsubscribe()
      app.unmount()
    }
  }, [])
  return <div ref={host} data-theme-legacy="" data-canvas-screen="" className="pf-board" />
}
export function OldInspector({ id, close, setup }: { id: string; close: () => void; setup: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const { state, unsubscribe } = snapshot()
    const instance = ref<{ openSetup: () => void } | null>(null)
    const app = createApp({
      setup() {
        return () => {
          const graph = state.value.graph
          const node = graph.nodes.find((n) => n.id === id)
          const dataMap = node
            ? Object.fromEntries(
                visibleFields(graph, node).map((field) => [
                  field.id,
                  { producers: ['start'], users: [node.id], personal: !!field.personal },
                ]),
              )
            : {}
          return node
            ? h(Inspector, {
                ref: instance,
                graph,
                node,
                catalog,
                dataMap,
                onClose: close,
                onOps: dispatch,
                userRoles: ['quanly', 'quan-tri-quy-trinh'],
              })
            : null
        }
      },
    })
    app.mount(host.current!)
    if (setup) nextTick(() => instance.value?.openSetup())
    return () => {
      unsubscribe()
      app.unmount()
    }
  }, [id, setup])
  return <div className="pf-old" data-theme-legacy="" ref={host} />
}

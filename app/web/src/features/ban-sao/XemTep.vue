<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Đồ thị tổ chức › Xem tệp (#/xem-tep): opens a JSON-LD or NGSI-LD file in the browser (nothing is uploaded), checks it
     and lets the reader walk it item by item. ?xuat=jsonld|ngsi (the "Xem trước" button of Toàn cảnh) loads the current export. -->
<script setup lang="ts">
import { ref, computed, inject, onMounted } from 'vue'
import { api } from '../../core/api.ts'
import { RUN, ROUTE } from '../../core/run.ts'
import { input } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'
import GraphView from './GraphView.vue'
import { kindLabel, exportName } from './ban-sao.ts'
import { MAX_BYTES, readLinkedData, termHint, neighbourhood, filterItems, type LinkedDataView } from './xem-tep.ts'

defineProps({ busy: String })
const run = inject(RUN)!
const route = inject(ROUTE, null)
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())

const view = ref<LinkedDataView | null>(null)
const fileName = ref('')
const error = ref('')
const q = ref('')
const kind = ref('')
const selected = ref<string | null>(null)
const over = ref(false)
const picker = ref<HTMLInputElement>(null!)

function show(text: string, name: string) {
  try {
    view.value = readLinkedData(text)
    fileName.value = name
    error.value = ''
    q.value = ''
    kind.value = ''
    selected.value = view.value.items.find((i) => i.kind === 'Organization')?.id ?? view.value.items[0]?.id ?? null
  } catch (e) {
    error.value = (e as Error).message
  }
}
async function openFile(file: File | null | undefined) {
  if (!file) return
  if (file.size > MAX_BYTES) { error.value = `Tệp lớn hơn ${MAX_BYTES / 1024 / 1024} MB, trang này không mở.`; return }
  show(await file.text(), file.name)
}
const drop = (e: DragEvent) => { over.value = false; openFile(e.dataTransfer?.files?.[0]) }
// ?ngay= (a past day picked on Toàn cảnh) is kept for the first load only; the buttons here fetch today's export.
function fromExport(dang: string, ngay = '') {
  run('Đang lấy bản xuất…', async () => {
    const file = await api<Blob>(`/ban-sao/xuat?dang=${dang}${ngay && `&ngay=${ngay}`}`, { raw: true })
    show(await file.text(), exportName(dang, ngay, today))
  })
}
onMounted(() => {
  const { xuat, ngay = '' } = route?.value.query ?? {}
  if (xuat === 'jsonld' || xuat === 'ngsi') fromExport(xuat, /^\d{4}-\d{2}-\d{2}$/.test(ngay) && ngay < today ? ngay : '')
})

const rows = computed(() => (view.value ? filterItems(view.value.items, q.value, kind.value) : []))
const columns = [
  { key: 'label', label: 'Tên', primary: true },
  { key: 'kind', label: 'Loại', class: 'min-w-32' },
]
const item = computed(() => (selected.value ? view.value?.byId.get(selected.value) : null))
const incoming = computed(() => (item.value ? view.value!.incoming.get(item.value.id) ?? [] : []))
const drawn = computed(() => (item.value ? neighbourhood(view.value!, item.value.id) : { nodes: [], edges: [] }))
const labelOf = (id: string) => view.value!.byId.get(id)?.label ?? id
const kindOfId = (id: string) => view.value!.byId.get(id)?.kind ?? ''
const hint = (term: string) => termHint(term, view.value!.prefixes)
const pick = (id: string) => { if (view.value!.byId.has(id)) selected.value = id }
const raw = computed(() => (item.value ? JSON.stringify(item.value.raw, null, 2) : ''))
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel>
      <div class="flex flex-col gap-3 rounded-card border-2 border-dashed px-4 py-5 text-center"
        :class="over ? 'border-blue bg-blue-tint' : 'border-ash bg-paper-soft'"
        @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="drop">
        <p class="text-body font-semibold text-charcoal">Kéo một tệp .jsonld hoặc .json vào đây</p>
        <p class="text-small text-fog">Tệp chỉ được đọc trong trình duyệt của bạn, không gửi lên máy chủ. Đọc được JSON-LD và NGSI-LD, tối đa {{ MAX_BYTES / 1024 / 1024 }} MB.</p>
        <div class="flex flex-wrap justify-center gap-2">
          <UiButton variant="primary" @click="picker.click()">Chọn tệp</UiButton>
          <UiButton :disabled="!!busy" @click="fromExport('jsonld')">Xem bản xuất JSON-LD hiện tại</UiButton>
          <UiButton :disabled="!!busy" @click="fromExport('ngsi')">Xem bản xuất NGSI-LD hiện tại</UiButton>
        </div>
        <input ref="picker" type="file" accept=".jsonld,.json,application/ld+json,application/json" class="sr-only" aria-label="Chọn tệp JSON-LD" @change="openFile(($event.target as HTMLInputElement).files![0]); ($event.target as HTMLInputElement).value = ''" />
      </div>
      <UiAlert v-if="error" tone="error" class="mt-3">{{ error }}</UiAlert>
    </UiPanel>

    <template v-if="view">
      <UiPanel :title="fileName" :description="`${view.format} · ${view.items.length.toLocaleString('vi-VN')} mục · ${view.links.toLocaleString('vi-VN')} liên kết`">
        <div class="grid gap-4 lg:grid-cols-2">
          <section>
            <h3 class="mb-1.5 text-small font-semibold text-charcoal">Kiểm tra</h3>
            <ul class="flex flex-col gap-1 text-small">
              <li v-for="c in view.checks" :key="c.text" class="flex gap-2">
                <UiIcon :name="c.info ? 'info' : c.ok ? 'check' : 'triangle-alert'" class="mt-0.5" :class="c.info ? 'text-fog' : c.ok ? 'text-green' : 'text-red'" />
                <span :class="c.ok || c.info ? 'text-charcoal' : 'font-medium text-red'">{{ c.text }}</span>
              </li>
            </ul>
            <dl v-if="Object.keys(view.meta).length" class="mt-2 flex flex-col gap-0.5 text-micro text-fog">
              <div v-for="(v, k) in view.meta" :key="k"><dt class="inline">{{ k }}: </dt><dd class="inline font-medium text-charcoal">{{ v || '—' }}</dd></div>
            </dl>
          </section>
          <section>
            <h3 class="mb-1.5 text-small font-semibold text-charcoal">Từ vựng dùng trong tệp</h3>
            <ul class="flex flex-wrap gap-1.5">
              <li v-for="v in view.vocabs" :key="v.iri" class="rounded-full border border-ash bg-paper-soft px-2.5 py-0.5 text-micro">
                <a v-if="v.url" :href="v.url" target="_blank" rel="noopener" class="font-medium text-blue hover:underline">{{ v.name }}</a>
                <span v-else class="font-medium text-charcoal" :title="v.iri">{{ v.prefix || v.iri }} (riêng của tệp)</span>
                <span class="text-fog"> · {{ v.count.toLocaleString('vi-VN') }}</span>
              </li>
            </ul>
          </section>
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-1.5 border-t border-ash pt-3" role="group" aria-label="Lọc theo loại">
          <span class="mr-1 text-micro font-medium text-fog">Loại:</span>
          <button v-for="k in view.kinds" :key="k.kind" type="button" :aria-pressed="kind === k.kind"
            class="rounded-full border px-2.5 py-0.5 text-micro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            :class="kind === k.kind ? 'border-blue bg-blue-tint font-semibold text-charcoal' : 'border-ash text-charcoal'" @click="kind = kind === k.kind ? '' : k.kind">
            {{ kindLabel(k.kind) }} {{ k.count.toLocaleString('vi-VN') }}
          </button>
        </div>
      </UiPanel>

      <div class="grid gap-4 lg:grid-cols-5">
        <UiPanel flush class="lg:col-span-2">
          <div class="border-b border-ash px-4.5 py-3">
            <label class="flex flex-col gap-1.5 text-small font-medium">
              Tìm theo tên, định danh hoặc loại
              <input v-model="q" type="search" :class="input" placeholder="Ví dụ: Vân Khê" />
            </label>
          </div>
          <UiTable :columns="columns" :rows="rows" row-key="id" :page-size="15" empty="Không có mục nào khớp.">
            <template #cell-label="{ row }"><UiButton variant="quiet" :aria-pressed="row.id === selected" @click="pick(row.id)">{{ row.label }}</UiButton></template>
            <template #cell-kind="{ row }">{{ kindLabel(row.kind) }}</template>
          </UiTable>
        </UiPanel>

        <UiPanel v-if="item" class="lg:col-span-3" :title="item.label">
          <dl class="flex flex-col gap-1.5 text-small">
            <div class="flex justify-between gap-3"><dt class="shrink-0 text-fog">@id</dt><dd class="min-w-0 text-right font-mono text-micro text-charcoal wrap-anywhere">{{ item.id }}</dd></div>
            <div class="flex justify-between gap-3">
              <dt class="shrink-0 text-fog">@type</dt>
              <dd class="flex flex-wrap justify-end gap-1.5">
                <UiBadge v-for="t in item.types" :key="t" :title="hint(t)">{{ t }}<template v-if="hint(t)"> · {{ hint(t) }}</template></UiBadge>
              </dd>
            </div>
          </dl>

          <div class="mt-3 border-t border-ash pt-2" style="height: 420px">
            <GraphView :nodes="drawn.nodes" :edges="drawn.edges" :selected="item.id" @select="pick" />
          </div>

          <section v-if="item.props.length" class="mt-3 border-t border-ash pt-3">
            <h4 class="mb-1.5 text-small font-semibold text-charcoal">Thuộc tính</h4>
            <dl class="flex flex-col gap-1.5 text-small">
              <div v-for="([k, v], i) in item.props" :key="`${k}|${i}`" class="flex justify-between gap-3">
                <dt class="shrink-0 text-fog"><span class="font-mono text-micro">{{ k }}</span><span v-if="hint(k)" class="block text-micro">{{ hint(k) }}</span></dt>
                <dd class="min-w-0 text-right font-medium text-charcoal wrap-anywhere">{{ v }}</dd>
              </div>
            </dl>
          </section>

          <section v-for="[title, links, outward] in [['Trỏ tới', item.links, true] as const, ['Được trỏ từ', incoming, false] as const]" :key="title" class="mt-3 border-t border-ash pt-3">
            <template v-if="links.length">
              <h4 class="mb-1.5 text-small font-semibold text-charcoal">{{ title }} ({{ links.length }})</h4>
              <ul class="flex flex-col gap-1.5">
                <li v-for="(l, i) in links.slice(0, 40)" :key="`${l.pred}|${l.id}|${i}`" class="flex items-baseline justify-between gap-2 rounded-input bg-paper-soft px-2.5 py-1.5 text-small">
                  <span class="min-w-0">
                    <span class="font-mono text-micro text-fog">{{ outward ? '' : '← ' }}{{ l.pred }}{{ outward ? ' →' : '' }}</span>
                    <UiButton v-if="view.byId.has(l.id)" variant="quiet" class="ml-1.5 font-medium" @click="pick(l.id)">{{ labelOf(l.id) }}</UiButton>
                    <span v-else class="ml-1.5 text-red">{{ l.id }} (không có trong tệp)</span>
                  </span>
                  <span class="shrink-0 text-micro text-fog">{{ kindLabel(kindOfId(l.id)) }}</span>
                </li>
              </ul>
              <p v-if="links.length > 40" class="mt-1.5 text-micro text-fog">+ {{ links.length - 40 }} liên kết nữa.</p>
            </template>
          </section>

          <UiDisclosure summary="Xem JSON gốc của mục này" class="mt-3 border-t border-ash pt-3">
            <pre class="mt-2 max-h-80 overflow-auto rounded-input bg-paper-soft p-3 text-micro text-charcoal">{{ raw }}</pre>
          </UiDisclosure>
        </UiPanel>
      </div>
    </template>
  </div>
</template>

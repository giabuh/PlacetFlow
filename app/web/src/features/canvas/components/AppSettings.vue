<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The settings of the application the open workflow becomes. Each change is one edit of the draft; nothing is written until one
     is made, and an empty name shows what the workflow generates. `inline` is for a test, as in DeployDialog. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { palettes } from '../../../../../server/studio/presentation.ts'
import { views, type View, type Workspace } from '../../../../../server/studio/workspace.ts'
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { control } from '../../../ui/classes.ts'
import { t, T } from '../../../core/terms.ts'

export type LinkList<X = { id: string; name: string }> = { items: X[]; error: string; loading: boolean }
const props = defineProps({
  open: Boolean,
  workspace: { type: Object as PropType<Workspace>, required: true },
  defaults: { type: Object as PropType<{ subject: string; create: string }>, required: true },
  registers: { type: Object as PropType<LinkList>, required: true },
  workflows: { type: Object as PropType<LinkList>, required: true },
  error: { type: String, default: '' },
  readonly: Boolean,
  inline: Boolean,
})
const emit = defineEmits(['change', 'close', 'retry'])
const VIEW: Record<View, string> = { list: 'Danh sách', table: 'Bảng', board: 'Bảng cột theo bước', calendar: 'Lịch', gallery: 'Thẻ' }
const OPEN: Record<Workspace['open'], string> = { page: 'Trang riêng', panel: 'Khung bên cạnh danh sách', dialog: 'Hộp thoại' }
const PALETTE: Record<Workspace['palette'], string> = { blue: 'Xanh dương', teal: 'Xanh ngọc', indigo: 'Chàm' }
const options = <K extends string>(names: Record<K, string>, keys: readonly K[]) => keys.map((value) => ({ value, label: names[value] }))
const MAX = 10
// The register each case belongs to stays linked until that is changed in its own section.
const holds = computed(() => props.workspace.record?.register)
// What is linked stays listed even when it can no longer be read, so it can be taken off.
const links = computed(() => ([
  { key: 'registers' as const, title: 'Sổ dữ liệu liên kết', empty: 'Chưa có sổ dữ liệu nào.', gone: 'Sổ không còn mở được', list: props.registers },
  { key: 'workflows' as const, title: `${T('quyTrinh')} liên kết`, empty: `Chưa có ${t('quyTrinh')} nào khác.`, gone: 'Không còn mở được', list: props.workflows },
]).map((l) => {
  const chosen = props.workspace[l.key]
  const lost = l.list.loading || l.list.error ? [] : chosen.filter((id) => !l.list.items.some((x) => x.id === id)).map((id) => ({ id, name: l.gone }))
  return { ...l, chosen, rows: [...l.list.items, ...lost] }
}))
function link(key: 'registers' | 'workflows', id: string, on: boolean) {
  const chosen = props.workspace[key]
  emit('change', { [key]: on ? [...chosen, id] : chosen.filter((x) => x !== id) })
}
// The box shows what was kept, also when the edit was refused or cleaned to the same text.
const redraw = ref(0)
function name(key: 'subject' | 'create', e: Event) {
  emit('change', { [key]: (e.target as HTMLInputElement).value })
  redraw.value++
}
const dialog = () => ({ open: props.open, title: 'Thiết lập ứng dụng', wide: true, info: true, closeLabel: props.readonly ? 'Đóng' : 'Xong', closeId: 'app-settings-done', onClose: () => emit('close') })
</script>

<template>
  <component :is="inline ? 'div' : UiDialog" v-bind="inline ? {} : dialog()">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <fieldset :disabled="readonly" class="grid min-w-0 items-start gap-4 md:grid-cols-2 md:gap-x-7">
      <UiField id="app-subject" label="Tên gọi của một mục" hint="Hiện ở đầu trang chi tiết.">
        <input id="app-subject" :key="`s${redraw}`" :class="control" maxlength="60" :placeholder="defaults.subject" :value="workspace.subject" @change="name('subject', $event)" />
      </UiField>
      <UiField id="app-create" label="Nhãn nút tạo mới">
        <input id="app-create" :key="`c${redraw}`" :class="control" maxlength="60" :placeholder="defaults.create" :value="workspace.create" @change="name('create', $event)" />
      </UiField>
      <UiField id="app-view" label="Cách xem mặc định">
        <UiSelect id="app-view" compact :disabled="readonly" :options="options(VIEW, views)" :model-value="workspace.view" @update:model-value="emit('change', { view: $event })" />
      </UiField>
      <UiField id="app-open" :label="`Mở một ${t('hoSo')} bằng`">
        <UiSelect id="app-open" compact :disabled="readonly" :options="options(OPEN, ['page', 'panel', 'dialog'])" :model-value="workspace.open" @update:model-value="emit('change', { open: $event })" />
      </UiField>
      <UiField id="app-palette" label="Màu ứng dụng">
        <UiSelect id="app-palette" compact :disabled="readonly" :options="options(PALETTE, palettes)" :model-value="workspace.palette" @update:model-value="emit('change', { palette: $event })" />
      </UiField>
    </fieldset>
    <div class="grid gap-4 border-t border-ash pt-4 md:grid-cols-2 md:gap-x-7">
      <fieldset v-for="l in links" :key="l.key" :disabled="readonly" class="flex min-w-0 flex-col gap-1.5">
        <legend class="mb-1.5 text-small font-medium">{{ l.title }}</legend>
        <p v-if="l.list.loading" class="text-small text-fog" role="status">Đang tải…</p>
        <UiAlert v-else-if="l.list.error" tone="error">
          <p>Chưa tải được danh sách: {{ l.list.error }}</p>
          <p v-if="l.chosen.length">{{ l.chosen.length }} liên kết đang có vẫn được giữ.</p>
          <UiButton :id="`app-retry-${l.key}`" class="mt-2" size="sm" @click="emit('retry')">Tải lại</UiButton>
        </UiAlert>
        <p v-else-if="!l.rows.length" class="text-small text-fog">{{ l.empty }}</p>
        <ul v-else class="max-h-52 overflow-y-auto rounded-input border border-smoke py-1">
          <li v-for="x in l.rows" :key="x.id">
            <label class="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-body hover:bg-paper">
              <input :id="`app-${l.key}-${x.id}`" type="checkbox" class="shrink-0" :checked="l.chosen.includes(x.id)" :disabled="x.id === holds || (!l.chosen.includes(x.id) && l.chosen.length >= MAX)"
                @change="link(l.key, x.id, ($event.target as HTMLInputElement).checked)" />
              <span class="min-w-0 wrap-anywhere">{{ x.name }}<span v-if="x.id === holds" class="text-small text-fog"> (đang lưu {{ t('hoSo') }})</span></span>
            </label>
          </li>
        </ul>
        <p v-if="l.chosen.length >= MAX" class="text-micro text-fog">Tối đa {{ MAX }} liên kết.</p>
      </fieldset>
    </div>
    <slot />
  </component>
</template>

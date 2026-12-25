<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Who sees the register and who corrects it. Everybody else does not know it is there. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Sheet, Team } from '../../../../server/registers/model.ts'
import { t } from '../../core/terms.ts'
import type { RoleCatalogItem } from '../../layout/nav.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiSheet from '../../ui/UiSheet.vue'
import GroupPicker from '../canvas/forms/GroupPicker.vue'
import RegisterWorkflows from './RegisterWorkflows.vue'
import type { Send } from './book.ts'
import type { Sees } from '../../../../server/registers/service.ts'
import { ownName, seenLines, sharedWords, type Shared } from './share.ts'

const props = defineProps<{ sheet: Sheet; teams: Team[]; roles: RoleCatalogItem[]; own: string[]; send: Send; busy: boolean }>()
// shared: the register is open to somebody. lines: to whom, and how many people that is; alone: nobody but the owner is among them.
const emit = defineEmits<{ close: []; shared: [lines: string[], alone: boolean] }>()
const readers = ref(props.sheet.readers ?? [])
const editor = ref(props.sheet.editor ?? '')
const units = computed(() => props.sheet.units ?? [])
// A unit and what its people may do are one choice.
const EDIT = 'sua:', READ = 'xem:'
const unit = ref(props.sheet.unit ? (props.sheet.unit_edit ? EDIT : READ) + props.sheet.unit : '')
const error = ref('')
// Under their department, as an administrator lists them. A group that may edit reads already.
const choices = computed(() => props.roles.map((r) => ({ ma: r.ma, ten: ownName({ id: r.ma, name: name(r.ma) }, props.own), phong_ban: r.phong_ban })))
const groups = computed(() => choices.value.map((x) => ({ value: x.ma, label: x.ten })))
// The right comes first: a long name of a unit is cut at its end. Hardly anybody heads two.
const only = computed(() => (units.value.length === 1 ? units.value[0]!.name : ''))
const unitOptions = computed(() => [{ value: '', label: 'Không thấy sổ' }, ...units.value.flatMap((u) => [{ value: READ + u.id, label: 'Được xem' }, { value: EDIT + u.id, label: 'Được xem và sửa' }].map((o) => (only.value ? o : { ...o, label: `${o.label}: ${u.name}` })))])
const name = (id: string) => props.teams.find((x) => x.id === id)?.name ?? id
const wanted = computed((): Shared => ({ readers: readers.value, editor: editor.value || null, unit: unit.value.slice(READ.length) || null, unit_edit: unit.value.startsWith(EDIT) }))
async function save() {
  error.value = ''
  const to = wanted.value
  try {
    const { sees } = await props.send<{ sees: Sees[] }>(() => ({ action: 'share', ...to }))
    if (to.readers!.length || to.editor || to.unit) emit('shared', seenLines(to, sees, name), sees.every((x) => x.others === 0))
    else toast({ title: `Chỉ còn bạn thấy ${props.sheet.name}` })
    emit('close')
  } catch (e) { error.value = (e as Error).message }
}
</script>

<template>
  <UiSheet open title="Chia sẻ" :description="sheet.name" :busy="busy" full @close="emit('close')" @submit="save">
    <UiAlert v-if="error" tone="error">{{ error }}</UiAlert>
    <p tabindex="-1" data-autofocus class="rounded-md bg-paper px-3.5 py-2.5 text-body wrap-anywhere focus:outline-none">{{ sharedWords(wanted, name) || 'Chỉ bạn thấy sổ này' }}.</p>
    <UiField v-if="units.length" id="unit" :label="`Mọi người trong ${only || `${t('donVi')} của bạn`}`" :hint="`Ai chuyển sang ${t('donVi')} khác thì không còn thấy sổ.`"><UiSelect id="unit" v-model="unit" :options="unitOptions" /></UiField>
    <UiField v-if="!sheet.head || sheet.editor" id="editor" label="Ai được sửa" hint="Nhóm này xem, thêm và sửa các dòng. Xóa dòng, đổi cột và đổi trạng thái vẫn chỉ mình bạn làm được."><UiSelect id="editor" v-model="editor" :options="[{ value: '', label: 'Chỉ mình tôi' }, ...groups.filter((x) => !sheet.head || x.value === sheet.editor)]" /></UiField>
    <!-- Last of the fields: its list is in the page and would push away what stands below it. For the same reason the sheet opens on the sentence. -->
    <div class="flex flex-col gap-1">
      <GroupPicker id-prefix="readers" :legend="units.length ? 'Nhóm khác được xem' : 'Ai được xem'" :choices="choices" :model-value="readers" @change="readers = $event" />
      <p class="text-micro text-fog">Chọn được nhiều nhóm. Các nhóm này chỉ xem, không sửa được. Bỏ nhóm nào thì nhóm đó không còn thấy sổ.</p>
    </div>
    <RegisterWorkflows :book="sheet.id" />
    <template #footer><UiButton :disabled="busy" @click="emit('close')">Hủy</UiButton><UiButton id="save-share" type="submit" variant="primary" :loading="busy">Lưu</UiButton></template>
  </UiSheet>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Step 3 (§9.2): data sources. Every card reads from a source in the catalog; the not-found choice waits for the name the
     server gives a source on its first preview. -->
<script setup>
import { ref, computed } from 'vue'
import { t, T } from '../../terms.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import UiButton from '../../ui/UiButton.vue'
import { control } from '../../ui/classes.js'
import { stepProps } from './step-props.js'
import { GUIDE_URL, addLookup, patchLookup, removeLookup, notFoundChoice, notFoundRow, setNotFound, patchRule, fromOptions, columnLabels, errorAt, cardFootErrors } from './form-state.js'

const props = defineProps(stepProps)
const emit = defineEmits(['update', 'preview'])

const sourceOf = (view) => props.catalog.sources.find((s) => s.view === view)
const adding = ref('')
const addingSource = computed(() => sourceOf(adding.value))
const sourceText = (s) => (s.phong_ban ? `${s.nhan} · ${s.phong_ban}` : s.nhan)
const seen = (source) => `${T('nguoiDuyet')} sẽ thấy: ${columnLabels(source).join(', ')}`
const fromLabel = (o) => (o.kind === 'initiator' ? T('nguoiGui') : o.label)

function add() {
  if (!addingSource.value) return
  emit('update', addLookup(props.spec, adding.value, props.catalog))
  adding.value = ''
  emit('preview')
}
const setFrom = (i, from) => emit('update', patchLookup(props.spec, i, { from }))
const choose = (i, choice) => emit('update', setNotFound(props.spec, i, choice, choice === 'reason' ? `Không tìm thấy dữ liệu: ${sourceOf(props.spec.lookups[i].view)?.nhan ?? ''}` : ''))
const setReason = (i, reason) => emit('update', patchRule(props.spec, notFoundRow(props.spec, i), { reason }))
</script>

<template>
  <UiPanel title="Nguồn dữ liệu">
    <p class="text-body text-charcoal">
      {{ `Có thể tạo ${t('quyTrinh')} không cần nguồn dữ liệu. Muốn thêm nguồn của riêng ${t('donVi')} thì làm theo ` }}<a :href="GUIDE_URL" target="_blank" rel="noopener" class="text-blue underline">hướng dẫn</a>.
    </p>

    <p v-if="errorAt(errors, 'lookups')" role="alert" class="mt-3 text-small text-red-deep">{{ errorAt(errors, 'lookups') }}</p>

    <div class="mt-4 flex flex-col gap-4">
      <section v-for="(l, i) in spec.lookups" :key="i" class="flex flex-col gap-3 rounded-card border border-ash p-4" :aria-label="sourceOf(l.view)?.nhan ?? 'Nguồn không còn trong danh mục'">
        <h4 class="text-body font-semibold">{{ sourceOf(l.view)?.nhan ?? 'Nguồn không còn trong danh mục' }}</h4>
        <p v-if="sourceOf(l.view)" class="text-small text-fog">{{ seen(sourceOf(l.view)) }}</p>

        <UiField :id="`d-lookup-${i}-from`" label="Tra theo" :error="errorAt(errors, `lookups.${i}.from`)" v-slot="{ attrs }">
          <select :id="`d-lookup-${i}-from`" v-bind="attrs" :class="control" :value="l.from" @change="setFrom(i, $event.target.value)">
            <option v-for="o in fromOptions(spec, i, catalog)" :key="o.value" :value="o.value">{{ fromLabel(o) }}</option>
          </select>
        </UiField>

        <fieldset class="flex flex-col gap-2">
          <legend class="text-small font-medium">Không tìm thấy thì</legend>
          <label class="flex items-center gap-2 text-body">
            <input type="radio" :name="`d-lookup-${i}-missing`" value="reason" :checked="notFoundChoice(spec, i) === 'reason'" :disabled="!l.name" @change="choose(i, 'reason')" />
            Báo lý do
          </label>
          <label class="flex items-center gap-2 text-body">
            <input type="radio" :name="`d-lookup-${i}-missing`" value="skip" :checked="notFoundChoice(spec, i) === 'skip'" :disabled="!l.name" @change="choose(i, 'skip')" />
            Bỏ qua
          </label>
          <small v-if="!l.name" class="text-micro text-fog">Đang chuẩn bị…</small>
        </fieldset>

        <UiField v-if="notFoundChoice(spec, i) === 'reason' && notFoundRow(spec, i) >= 0" :id="`d-lookup-${i}-reason`" label="Lý do" :error="errorAt(errors, `rules.${notFoundRow(spec, i)}.reason`)" v-slot="{ attrs }">
          <input :id="`d-lookup-${i}-reason`" v-bind="attrs" type="text" :class="control" :value="spec.rules[notFoundRow(spec, i)].reason" @change="setReason(i, $event.target.value)" />
        </UiField>

        <p v-for="m in cardFootErrors(errors, spec, 'lookups', i)" :key="m" role="alert" class="text-small text-red-deep">{{ m }}</p>

        <div><UiButton variant="link-danger" @click="emit('update', removeLookup(spec, i))">Bỏ nguồn này</UiButton></div>
      </section>
    </div>

    <div class="mt-4 flex flex-col gap-3">
      <UiField id="d-source-add" label="Thêm nguồn" v-slot="{ attrs }">
        <select id="d-source-add" v-bind="attrs" v-model="adding" :class="control">
          <option value="">Chọn nguồn…</option>
          <option v-for="s in catalog.sources" :key="s.view" :value="s.view">{{ sourceText(s) }}</option>
        </select>
      </UiField>
      <p v-if="addingSource" class="text-small text-fog">{{ seen(addingSource) }}</p>
      <div v-if="addingSource"><UiButton @click="add">Thêm nguồn này</UiButton></div>
    </div>
  </UiPanel>
</template>

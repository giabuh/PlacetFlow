<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Step 6 (§9.2): the AI that screens, and the document the process issues. -->
<script setup>
import { shallowRef } from 'vue'
import { t } from '../../terms.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import { control, area } from '../../ui/classes.js'
import { stepProps } from './step-props.js'
import { setAiOn, patchAi, patchDocument, listToLines, linesToList, aiFieldChoices, hasRequiredFile, toggled, errorAt } from './form-state.js'

const props = defineProps(stepProps)
const emit = defineEmits(['update', 'preview'])

// The last `ai` before the switch went off, so a slip of the switch loses nothing.
const remembered = shallowRef(null)
function switchAi(on) {
  if (!on && props.spec.ai) remembered.value = props.spec.ai
  emit('update', setAiOn(props.spec, on, remembered.value))
}
const patch = (p) => emit('update', patchAi(props.spec, p))
const lines = (key, text) => patch({ [key]: linesToList(text) })
const named = (l) => props.catalog.sources.find((s) => s.view === l.view)?.nhan ?? l.view
const templateKnown = () => !props.spec.document.template || props.catalog.templates.some((x) => x.code === props.spec.document.template)
const setStepName = (v) => emit('update', patchDocument(props.spec, { stepName: v.trim() ? v : undefined }))
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel title="AI">
      <label for="d-ai" class="flex items-center gap-2 text-body">
        <input id="d-ai" type="checkbox" :checked="!!spec.ai" @change="switchAi($event.target.checked)" />
        Dùng AI để sàng lọc
      </label>
      <p class="mt-1 text-small text-fog">AI chỉ góp ý, không tự từ chối.</p>

      <div v-if="spec.ai" class="mt-4 flex flex-col gap-4">
        <UiField id="d-ai-criteria" label="Tiêu chí cần lưu ý (mỗi dòng một ý)" required :hint="`Tiêu chí nên đo thử trên các ${t('hoSo')} mẫu trước khi dùng thật.`" :error="errorAt(errors, 'ai.criteria')" v-slot="{ attrs }">
          <textarea id="d-ai-criteria" v-bind="attrs" rows="4" :class="area" :value="listToLines(spec.ai.criteria)" @change="lines('criteria', $event.target.value)" />
        </UiField>

        <UiField id="d-ai-normal" label="Những điều bình thường, không cần báo (mỗi dòng một ý)" :error="errorAt(errors, 'ai.normal')" v-slot="{ attrs }">
          <textarea id="d-ai-normal" v-bind="attrs" rows="3" :class="area" :value="listToLines(spec.ai.normal)" @change="lines('normal', $event.target.value)" />
        </UiField>

        <fieldset class="flex flex-col gap-2">
          <legend class="text-small font-medium">AI được đọc các mục</legend>
          <label v-for="f in aiFieldChoices(spec)" :key="f.id" class="flex items-center gap-2 text-body">
            <input type="checkbox" :value="f.id" :checked="(spec.ai.fields ?? []).includes(f.id)" @change="patch({ fields: toggled(spec.ai.fields, f.id, $event.target.checked) })" />
            {{ f.name || 'Mục chưa đặt tên' }}
          </label>
          <small v-if="errorAt(errors, 'ai.fields')" role="alert" class="text-small text-red-deep">{{ errorAt(errors, 'ai.fields') }}</small>
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <legend class="text-small font-medium">AI được đọc dữ liệu từ</legend>
          <label v-for="l in spec.lookups.filter((x) => x.name)" :key="l.name" class="flex items-center gap-2 text-body">
            <input type="checkbox" :value="l.name" :checked="(spec.ai.context ?? []).includes(l.name)" @change="patch({ context: toggled(spec.ai.context, l.name, $event.target.checked) })" />
            {{ named(l) }}
          </label>
          <small v-if="!spec.lookups.some((x) => x.name)" class="text-small text-fog">Chưa chọn nguồn nào ở bước 3.</small>
          <small v-if="errorAt(errors, 'ai.context')" role="alert" class="text-small text-red-deep">{{ errorAt(errors, 'ai.context') }}</small>
        </fieldset>

        <div class="flex flex-col gap-1">
          <label class="flex items-center gap-2 text-body">
            <input type="checkbox" value="attachment" :checked="!!spec.ai.attachment" :disabled="!hasRequiredFile(spec)" @change="patch({ attachment: $event.target.checked ? true : undefined })" />
            Đọc cả tệp đính kèm
          </label>
          <small v-if="!hasRequiredFile(spec)" class="text-micro text-fog">Cần một mục tệp bắt buộc ở bước 2.</small>
          <small v-if="errorAt(errors, 'ai.attachment')" role="alert" class="text-small text-red-deep">{{ errorAt(errors, 'ai.attachment') }}</small>
        </div>
      </div>
    </UiPanel>

    <UiPanel :title="`Mẫu ${t('vanBan')}`">
      <div class="flex flex-col gap-4">
        <UiField id="d-template" :label="`Mẫu ${t('vanBan')}`" required :error="errorAt(errors, 'document.template')" v-slot="{ attrs }">
          <select id="d-template" v-bind="attrs" :class="control" :value="spec.document.template" @change="emit('update', patchDocument(spec, { template: $event.target.value }))">
            <option value="">Chọn mẫu…</option>
            <option v-if="!templateKnown()" :value="spec.document.template">{{ `${spec.document.template} (không còn dùng được)` }}</option>
            <option v-for="x in catalog.templates" :key="x.code" :value="x.code">{{ x.label }}</option>
          </select>
        </UiField>
        <UiField id="d-step-name" label="Tên bước cấp" :error="errorAt(errors, 'document.stepName')" v-slot="{ attrs }">
          <input id="d-step-name" v-bind="attrs" type="text" :class="control" :placeholder="`Ví dụ: Cấp ${t('vanBan')}`" :value="spec.document.stepName ?? ''" @change="setStepName($event.target.value)" />
        </UiField>
      </div>
    </UiPanel>
  </div>
</template>

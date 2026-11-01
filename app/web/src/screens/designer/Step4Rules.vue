<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Rules: a card per rule, "Nếu <conditions> thì báo <reason>". No rule at all is allowed. -->
<script setup>
import { computed } from 'vue'
import { T, t } from '../../terms.js'
import { control } from '../../ui/classes.js'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiPanel from '../../ui/UiPanel.vue'
import ConditionRows from './ConditionRows.vue'
import { addRule, conditionText, errorAt, patchRule, removeRule, variablesOf } from './form-state.js'
import { stepProps } from './step-props.js'

const props = defineProps(stepProps)
const emit = defineEmits(['update', 'preview'])

const variables = computed(() => variablesOf(props.spec, props.catalog, { initiator: T('nguoiGui'), found: 'có dữ liệu' }))
// cardFootErrors has no 'rules' list (it reads spec.approvals): the one error of a rule no control renders names the rule itself.
const footErrors = (i) => props.errors.filter((e) => String(e.field ?? '').replace(/\[(\d+)\]/g, '.$1') === `rules.${i}`).map((e) => e.message)
</script>

<template>
  <UiPanel title="Luật" :description="`Khi ${t('deNghi')} khớp một luật, ${t('nguoiDuyet')} thấy lý do. Có thể không cần luật nào.`">
    <div class="flex flex-col gap-4">
      <p v-if="spec.fields.some((f) => !f.id)" class="text-small text-fog">Các mục mới sẽ có ở đây sau khi hệ thống kiểm tra xong.</p>
      <p v-if="!spec.rules.length" class="text-fog">Chưa có luật nào.</p>
      <div v-for="(rule, i) in spec.rules" :key="i" class="flex flex-col gap-3 rounded-card border border-ash p-3.5">
        <div class="flex flex-col gap-2">
          <span class="text-small font-medium">Nếu</span>
          <ConditionRows :spec="spec" :path="`rules.${i}.when`" :variables="variables" :errors="errors" :prefix="`d-rule-${i}`" @update="emit('update', $event)" />
        </div>
        <UiField :id="`d-rule-${i}-reason`" label="thì báo" required :error="errorAt(errors, `rules.${i}.reason`)" v-slot="{ attrs }">
          <input :id="`d-rule-${i}-reason`" type="text" :value="rule.reason" v-bind="attrs" :class="control" placeholder="Ví dụ: Số tiền vượt mức được duyệt"
            @change="emit('update', patchRule(spec, i, { reason: $event.target.value }))" />
        </UiField>
        <p v-for="message in footErrors(i)" :key="message" role="alert" class="text-small text-red-deep">{{ message }}</p>
        <div><UiButton variant="link-danger" @click="emit('update', removeRule(spec, i))">Bỏ luật này</UiButton></div>
      </div>
      <div><UiButton @click="emit('update', addRule(spec))">Thêm luật</UiButton></div>
      <table v-if="spec.rules.length" class="hidden w-full text-small lg:table">
        <thead><tr><th class="px-2 py-1.5 text-left font-medium text-fog">Điều kiện</th><th class="px-2 py-1.5 text-left font-medium text-fog">Lý do</th></tr></thead>
        <tbody>
          <tr v-for="(rule, i) in spec.rules" :key="i" class="border-t border-ash">
            <td class="px-2 py-1.5">{{ rule.when.map((c) => conditionText(c, variables)).join(' và ') }}</td>
            <td class="px-2 py-1.5">{{ rule.reason }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </UiPanel>
</template>

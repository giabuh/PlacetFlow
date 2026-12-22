<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Under the field that holds a register row's code: rows the register already has for what was typed. Only a help: an answer
     that is late, refused or missing shows nothing, and the form can be sent at any time. -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Candidate } from '../../../../server/registers/link.ts'
import type { WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { ApiOptions } from '../../core/api.ts'
import { T } from '../../core/terms.ts'
import UiButton from '../../ui/UiButton.vue'
import type { FormFieldView } from './Fields.vue'
import { fitValue } from './start.ts'

const props = defineProps<{ record: NonNullable<WorkspaceView['record']>; definition: string; fields: FormFieldView[]; values: Record<string, string>
  callApi: <T = unknown>(path: string, opts?: ApiOptions) => Promise<T> }>()
const emit = defineEmits<{ choose: [values: Record<string, string>]; close: [] }>()

const rows = ref<Candidate[]>([])
const taken = ref('')
const code = computed(() => String(props.values[props.record.code] ?? '').trim())
let asked = ''
// The rows answer one code: with another one in the field they say nothing.
watch(code, (now) => { if (now !== asked) { rows.value = []; asked = '' } if (now !== taken.value) taken.value = '' })

async function ask() {
  const mine = code.value
  if (!mine || mine.length > 80 || mine === asked) return
  asked = mine
  const fields = Object.fromEntries(props.record.fields.flatMap((id) => { const v = String(props.values[id] ?? '').trim(); return v && v.length <= 500 && id !== props.record.code ? [[id, v]] : [] }))
  try {
    const found = await props.callApi<Candidate[]>(`/registers/${encodeURIComponent(props.record.register)}/match`, { method: 'POST', body: { processId: props.definition, code: mine, fields } })
    if (mine === code.value && mine === asked && Array.isArray(found)) rows.value = found.slice(0, 5)
  } catch {
    // Asked again the next time the field is left.
    if (mine === asked) asked = ''
  }
}
defineExpose({ ask })

const nameOf = (id: string, value: string | number) => props.fields.find((f) => f.id === id)?.enumValues?.find((v) => v.id === String(value))?.name ?? String(value)
const facts = (row: Candidate) => Object.entries(row.fields).filter(([id, v]) => id !== props.record.code && String(v ?? '').trim()).map(([id, v]) => nameOf(id, v)).join(' · ')
const same = computed(() => rows.value.some((r) => r.code.trim().toLowerCase() === code.value.toLowerCase()))
const says = computed(() => rows.value.length
  ? same.value ? `Mã này đã có. ${T('hoSo')} gửi đi sẽ gắn với dòng đó, nội dung trong sổ được giữ nguyên.` : 'Chọn dòng đúng để dùng mã của dòng đó, hoặc tiếp tục nếu đây là dòng mới.'
  : taken.value ? `Đã dùng mã ${taken.value} trong sổ. Bạn vẫn sửa được.` : '')
function choose(row: Candidate) {
  const values = Object.fromEntries(Object.entries({ ...row.fields, [props.record.code]: row.code }).flatMap(([id, v]) => {
    const field = props.fields.find((f) => f.id === id)
    const fitted = field && fitValue(field, v)
    return fitted === undefined ? [] : [[id, fitted] as const]
  }))
  asked = taken.value = row.code.trim()
  rows.value = []
  emit('choose', values)
}
function skip() {
  rows.value = []
  emit('close')
}
</script>

<template>
  <div class="md:col-span-2" :class="rows.length ? 'rounded-card border border-ash bg-paper-soft p-3.5' : !taken && 'sr-only'">
    <p v-if="rows.length" class="text-body font-semibold">Đã có trong sổ</p>
    <p role="status" class="text-small text-steel wrap-anywhere">{{ says }}</p>
    <template v-if="rows.length">
      <ul class="my-2.5 flex flex-col gap-1.5">
        <li v-for="r in rows" :key="r.code">
          <button type="button" :data-match="r.code" class="flex min-h-10 w-full cursor-pointer flex-col rounded-md border border-ash bg-canvas px-3 py-2 text-left hover:bg-paper" @click="choose(r)">
            <span class="text-body font-semibold wrap-anywhere">{{ r.code }}</span>
            <span v-if="facts(r)" class="text-small text-steel wrap-anywhere">{{ facts(r) }}</span>
          </button>
        </li>
      </ul>
      <UiButton size="sm" @click="skip">{{ same ? 'Tiếp tục với mã này' : 'Đây là dòng mới' }}</UiButton>
    </template>
  </div>
</template>

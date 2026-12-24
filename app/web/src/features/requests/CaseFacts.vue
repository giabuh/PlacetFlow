<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What the case holds: the sender's fields with what a supplement changed in place, what they left empty in one line, and
     what earlier steps entered. -->
<script setup lang="ts">
import { computed, inject } from 'vue'
import type { DeviceKind } from '../../../../server/canvas/types.ts'
import type { RevisionChange } from '../../../../server/requests/types.ts'
import type { EmptyField } from '../../../../server/workflow/types.ts'
import type { PageLayout } from '../../../../server/studio/presentation.ts'
import { RUN } from '../../core/run.ts'
import { T } from '../../core/terms.ts'
import UiButton from '../../ui/UiButton.vue'
import UiPanel from '../../ui/UiPanel.vue'
import BlockedTab from '../documents/BlockedTab.vue'
import { useOpenFile } from '../documents/open-file.ts'
import type { CallApi } from '../workspace/live.ts'
import DeviceValue from './device/DeviceValue.vue'
import { fileUrl } from './device/capture.ts'
import { namesOf } from './review-points.ts'
import StepNotes from './StepNotes.vue'

type Detail = { id: string; name?: string | null; value: unknown; named?: string; device?: DeviceKind }
const props = defineProps<{ task: string; title: string; details: Detail[]; empty?: EmptyField[]; changes?: RevisionChange[]; staffData?: { step: string | null; fields: Detail[] }[]; layout?: PageLayout; callApi: CallApi }>()
// A list of outcomes or recent titles is unreadable in half a card at 390 px.
const long = (value: unknown) => String(value).length > 60
const before = computed(() => new Map((props.changes ?? []).map((c) => [c.id, c.before])))

// A field without a value is named in the line at the end, unless a supplement has just emptied it.
const filled = computed(() => props.details.filter((d) => String(d.value ?? '').trim() || before.value.has(d.id)))
const missing = computed(() => namesOf(props.empty ?? []))

const run = inject(RUN, null)
const { blocked, open } = useOpenFile()
const show = (key: string) => {
  const work = () => open(key, key.split('/').pop()!, () => props.callApi<Blob>(fileUrl(key, props.task)))
  return run ? run('Đang mở tệp…', work) : work()
}
</script>

<template>
  <UiPanel id="case-details" :data-palette="layout?.palette" :title="title">
    <div class="flex flex-col gap-4">
      <StepNotes v-if="layout" :layout="layout" section="context" />
      <dl v-if="filled.length" class="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <div v-for="d in filled" :key="d.id" class="min-w-0" :class="long(d.value) && 'sm:col-span-2'">
          <dt class="mb-1 text-small text-steel">{{ d.name }}</dt>
          <dd class="font-medium wrap-anywhere">
            <UiButton v-if="d.id === 'attachment' && d.value && d.value !== '—'" variant="quiet" icon="paperclip" @click="show(String(d.value))">{{ String(d.value).split('/').pop() }}</UiButton>
            <DeviceValue v-else-if="d.device" :kind="d.device" :value="String(d.value ?? '')" :task="task" />
            <span v-else class="whitespace-pre-line">{{ d.named ?? d.value }}</span>
            <BlockedTab v-if="blocked && blocked.id === d.value" :url="blocked.url" />
            <small v-if="before.has(d.id)" class="mt-0.5 block text-small font-normal text-amber">{{ T('nguoiGui') }} vừa sửa. Trước: {{ before.get(d.id) || '(trống)' }}</small>
          </dd>
        </div>
      </dl>
      <p v-if="missing" class="text-small text-steel">Chưa có: {{ missing }}.</p>
      <section v-for="(entry, index) in staffData ?? []" :key="index" class="border-t border-ash pt-4" :aria-labelledby="`h-staff-${index}`">
        <h4 :id="`h-staff-${index}`" class="text-title font-semibold">Đã nhập ở bước “{{ entry.step }}”</h4>
        <dl class="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <div v-for="f in entry.fields" :key="f.id"><dt class="text-small text-steel">{{ f.name }}</dt><dd class="font-medium wrap-anywhere"><DeviceValue v-if="f.device" :kind="f.device" :value="String(f.value ?? '')" :task="task" /><template v-else>{{ f.value }}</template></dd></div>
        </dl>
      </section>
    </div>
  </UiPanel>
</template>

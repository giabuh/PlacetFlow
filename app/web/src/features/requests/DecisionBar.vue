<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The decision of a review step: its choices are buttons at the bottom of the page (decision.ts), each opens a sheet with its own text.
     A form with one choice and nothing to say is sent by that button. A person who sent the case themself reads who decides instead. -->
<script setup lang="ts">
import { computed, ref } from 'vue'
import type { TaskWriteSummary } from '../../../../server/requests/types.ts'
import UiActionBar from '../../ui/UiActionBar.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiSheet from '../../ui/UiSheet.vue'
import Fields, { type FormFieldView } from './Fields.vue'
import SendNotice from './SendNotice.vue'
import { barOf, choicesOf, fieldsOf, sendWord, type Choice } from './decision.ts'
import type { Gravest, Lead } from './review-points.ts'

const props = defineProps<{
  form: FormFieldView[]
  facts: string // the case in one line: name, amount, sender
  noun: string
  failed: boolean // the rules did not pass
  confirmation: boolean
  lead: Lead
  gravest?: Gravest // what weighs most against approving, said once more before it is done
  own?: string // the person sent this case: who decides it
  passkey?: boolean
  writes?: TaskWriteSummary[] // what approving changes in the data of a department
  draftable?: boolean // the assistant can draft the question
  filled?: boolean // the open decision is as the assistant wrote it
  inline?: boolean // inside a panel or a dialog, which has its own bottom
  busy?: boolean
  blocked?: boolean // the last send is not settled yet
  problem: string
  unsure: { state: 'unknown' | 'open'; reason?: string } | null
  ready: (choice: Choice) => boolean // what the page itself still asks for; it says so in place
}>()
const emit = defineEmits<{ send: []; check: []; draft: [] }>()
const texts = defineModel<Record<string, Record<string, string>>>('texts', { required: true })
const chosen = defineModel<string>('chosen', { required: true })

const choices = computed(() => choicesOf(props.form))
const bar = computed(() => barOf(choices.value, props.lead))
const choice = computed(() => choices.value.find((c) => c.id === chosen.value))
const fieldsFor = (c: Choice) => fieldsOf(props.form, c, props)
const fields = computed(() => (choice.value ? fieldsFor(choice.value) : []))
// Fields.vue writes into the object it is given, so each decision has one before its sheet opens.
const text = computed({ get: () => texts.value[chosen.value] ?? {}, set: (now) => { texts.value = { ...texts.value, [chosen.value]: now } } })
function choose(id: string) {
  if (!texts.value[id]) texts.value = { ...texts.value, [id]: {} }
  chosen.value = id
}
const wrote = computed(() => (choice.value && fields.value.some((f) => text.value[f.id]?.trim()) ? choice.value : undefined))

const open = ref<'' | 'decision' | 'more'>('')
function press(c: Choice) {
  if (!props.ready(c)) { open.value = ''; return }
  choose(c.id)
  if (choices.value.length === 1 && !fieldsFor(c).length) return emit('send')
  open.value = 'decision'
}
function close() {
  open.value = ''
  if (!wrote.value) chosen.value = ''
}
const form = ref<{ validate(): boolean } | null>(null)
const send = () => { if (!props.busy && !props.blocked && (!fields.value.length || form.value?.validate())) emit('send') }
defineExpose({ isOpen: computed(() => !!open.value), show: (id: string) => { choose(id); open.value = 'decision' } })
</script>

<template>
  <UiActionBar v-if="own && !inline" label="Quyết định"><template #info><p id="tu-duyet-bi-chan" class="text-body text-charcoal">{{ own }}</p></template></UiActionBar>
  <UiAlert v-else-if="own" id="tu-duyet-bi-chan">{{ own }}</UiAlert>
  <component :is="inline ? 'div' : UiActionBar" v-else v-bind="inline ? { class: 'flex flex-wrap items-center justify-end gap-2 border-t border-ash pt-4' } : { label: 'Quyết định' }">
    <template v-if="!inline && (wrote || passkey)" #info>
      <p v-if="wrote && !open">Bạn đang viết dở: {{ wrote.name }}.</p>
      <p v-if="passkey">Bước này cần xác nhận bằng vân tay hoặc khuôn mặt.</p>
    </template>
    <UiButton v-if="bar.more.length" id="quyet-dinh-khac" variant="quiet" :disabled="busy" @click="open = 'more'">Quyết định khác</UiButton>
    <UiButton v-for="b in bar.buttons" :id="`quyet-dinh-${b.choice.id}`" :key="b.choice.id" wrap :variant="b.variant" :disabled="busy || (blocked && !open)" @click="press(b.choice)">{{ b.choice.name }}</UiButton>
  </component>

  <UiSheet v-if="!own" :open="!!open" :title="open === 'more' ? 'Quyết định khác' : choice?.name ?? ''" :description="facts" :busy="busy" @close="close" @submit="send">
    <template v-if="open === 'more'">
      <UiButton v-for="c in bar.more" :id="`quyet-dinh-${c.id}`" :key="c.id" wrap @click="press(c)">{{ c.name }}</UiButton>
    </template>
    <template v-else-if="choice">
      <p v-if="filled" id="tro-ly-da-dien" class="text-small text-violet">Trợ lý đã điền theo lời bạn. Xem lại, sửa nếu cần rồi bấm “{{ sendWord(choice) }}”.</p>
      <p v-if="choice.kind === 'approve' && gravest" id="diem-nang-nhat" class="flex items-start gap-2 font-semibold" :class="gravest.tone === 'bad' ? 'text-red-deep' : 'text-amber'">
        <UiIcon :name="gravest.tone === 'bad' ? 'circle-alert' : 'triangle-alert'" class="mt-0.5" /><span class="min-w-0 wrap-anywhere">{{ gravest.text }}</span>
      </p>
      <Fields v-if="fields.length" ref="form" :key="choice.id" v-model="text" :fields="fields" />
      <UiButton v-if="draftable && choice.kind === 'ask'" id="soan-giup" icon="sparkles" class="self-start" :disabled="busy" @click="emit('draft')">Soạn giúp tôi</UiButton>
      <UiAlert v-if="choice.kind === 'approve' && writes?.length" tone="info">
        <p v-for="(w, i) in writes" :key="i">Duyệt xong, {{ noun }} sẽ {{ w.thaoTac === 'sua' ? 'sửa một dòng trong' : 'thêm một dòng vào' }} dữ liệu {{ w.nguon }}{{ w.phongBan ? ` của ${w.phongBan}` : '' }}.</p>
      </UiAlert>
      <p class="text-small text-fog">Quyết định được ghi lại và không rút lại được.</p>
      <p v-if="passkey" class="text-small text-steel">Bạn sẽ được hỏi vân tay hoặc khuôn mặt.</p>
      <SendNotice :problem="problem" :unsure="unsure" :busy="busy" @check="emit('check')" />
    </template>
    <template v-if="open === 'decision' && choice" #footer>
      <UiButton :disabled="busy" @click="close">Đóng</UiButton>
      <UiButton id="gui-quyet-dinh" type="submit" formnovalidate wrap :variant="choice.kind === 'refuse' ? 'danger' : 'primary'" :data-autofocus="fields.some((f) => f.required) ? undefined : ''" :loading="busy" :disabled="blocked">{{ sendWord(choice) }}</UiButton>
    </template>
  </UiSheet>
</template>

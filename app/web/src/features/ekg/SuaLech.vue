<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Two departments wrote a value differently and this unit is asked: follow the other one, or say that its own is right and why. The same
     step as on the task page (LienThongPanel.vue), done from the list. -->
<script setup lang="ts">
import { ref, watch } from 'vue'
import { api } from '../../core/api.ts'
import { textarea } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiSheet from '../../ui/UiSheet.vue'
import SendNotice from '../requests/SendNotice.vue'
import { closedStep } from '../requests/step-answers.ts'
import { useStepSend } from '../requests/use-step-send.ts'
import type { Differing } from './viec.ts'

const props = defineProps<{ id: string; what: Differing; follow: boolean }>()
const emit = defineEmits<{ close: []; done: [] }>()
const why = ref('')
const missing = ref(false)
const over = ref(false)
const values = (): Record<string, string> => (props.follow ? { decision: 'da-sua' } : { decision: 'chap-nhan', lyDo: why.value.trim() })
const { problem, unsure, checkSent, submit } = useStepSend({
  task: () => ({ id: props.id, name: props.what.title }), noun: () => 'việc', inRecord: () => false, callApi: api, over, values,
  body: () => ({ values: values() }), seen: () => undefined, resume: () => {},
  sent: async () => {
    toast(props.follow ? props.what.fix.said : { title: 'Đã giữ giá trị của phòng bạn' })
    emit('done')
  },
  // Somebody else in the unit was first: said here, because the list is what the person comes back to.
  left: () => { toast({ title: closedStep.value }); closedStep.value = ''; emit('done') },
})
const sending = ref(false)
async function send() {
  missing.value = !props.follow && !why.value.trim()
  if (missing.value) document.getElementById('ly-do-giu')?.focus()
  if (missing.value || sending.value) return
  sending.value = true
  await submit()
  sending.value = false
}
watch(why, () => { missing.value = false })
</script>

<template>
  <UiSheet open :title="what.title" :busy="sending" @close="emit('close')" @submit="send">
    <dl class="grid gap-3 rounded-card border border-ash bg-paper-soft p-4">
      <div><dt class="text-small text-fog">Phòng bạn ghi</dt><dd class="font-semibold wrap-anywhere">{{ what.ours }}</dd><dd class="text-small text-fog wrap-anywhere">{{ what.oursFrom }}</dd></div>
      <div><dt class="text-small text-fog">{{ what.other }} ghi</dt><dd class="font-semibold wrap-anywhere">{{ what.theirs }}</dd><dd class="text-small text-fog wrap-anywhere">{{ what.theirsFrom }}</dd></div>
    </dl>
    <div class="flex flex-col gap-1.5 text-small text-steel wrap-anywhere"><p v-for="d in what.doubts" :key="d">{{ d }}</p></div>
    <div v-if="follow" class="flex flex-col gap-1.5">
      <p>Bạn đồng ý sửa dữ liệu của phòng thành <b class="font-semibold wrap-anywhere">{{ what.theirs }}</b>.</p>
      <p id="ai-sua" class="wrap-anywhere">{{ what.fix.before }}</p>
    </div>
    <UiField v-else id="ly-do-giu" v-slot="{ attrs }" label="Vì sao giá trị của phòng bạn đúng?" required :error="missing ? 'Hãy ghi lý do.' : undefined">
      <textarea id="ly-do-giu" v-bind="attrs" v-model="why" :class="textarea" rows="3" maxlength="500"></textarea>
    </UiField>
    <SendNotice :problem="problem" :unsure="unsure" :busy="sending" @check="checkSent" />
    <template #footer>
      <UiButton :disabled="sending" @click="emit('close')">Đóng</UiButton>
      <UiButton id="sua-lech-gui" variant="primary" type="submit" :loading="sending" :disabled="unsure?.state === 'unknown'">{{ follow ? what.fix.press : 'Giữ giá trị của phòng tôi' }}</UiButton>
    </template>
  </UiSheet>
</template>

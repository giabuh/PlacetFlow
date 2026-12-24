<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref } from 'vue'
import type { Draft,Saved } from '../../../../../server/studio/enrollment/application.ts'
import { proposedPage,type Proposal } from '../../../../../server/studio/enrollment/proposal.ts'
import type { StepPage } from '../../../../../server/studio/enrollment/manifest.ts'
import type { Destination } from '../../../../../server/studio/presentation.ts'
import { api } from '../../../core/api.ts'
import UiButton from '../../../ui/UiButton.vue'
import { input } from '../../../ui/classes.ts'
import UiDisclosure from '../../../ui/UiDisclosure.vue'

const props = defineProps<{current:Saved;candidate:()=>Draft;destinations:Record<Destination,string>}>()
const emit = defineEmits<{accept:[page:StepPage]}>()
const result = ref<{proposal:Proposal;issues:string[]}>()
const goal = ref('concise')
const busy = ref(false)
const feedback = ref('')
let signature = ''
function reset() {
  result.value = undefined
  feedback.value = ''
}
async function request() {
  reset()
  busy.value = true
  try {
    const {id,revision,active} = props.current
    const source = props.candidate()
    signature = JSON.stringify(source)
    result.value = await api('/admin/studio/'+id+'/suggest',{method:'POST',body:{source,revision,base:active,goal:goal.value}})
  } catch(e) { feedback.value = (e as Error).message }
  finally { busy.value = false }
}
function accept(proposal:Proposal) {
  try {
    const source = props.candidate()
    if (signature!==JSON.stringify(source)) throw new Error('Bản nháp vừa thay đổi. Hãy lấy gợi ý mới.')
    emit('accept',proposedPage(source,proposal))
    reset()
    feedback.value = 'Đã đổi bản nháp. Kiểm tra ảnh hưởng trước khi đưa vào sử dụng.'
  } catch(e) { feedback.value = (e as Error).message }
}
</script>

<template>
  <UiDisclosure summary="Gợi ý từ AI">
<div class="space-y-3">
    <p class="text-small text-steel">Chỉ gửi mục tiêu, mã bước và mã lỗi cho trợ lý. Bạn quyết định có áp dụng hay không.</p>
    <select v-model="goal" aria-label="Mục tiêu gợi ý" :class="input" :disabled="busy" @change="reset">
      <option value="concise">Đơn giản hóa nhãn nhập liệu</option>
      <option value="mobile">Rút gọn trên điện thoại</option>
      <option value="explain">Giải thích gói và hướng dẫn sửa lỗi</option>
    </select>
    <UiButton :disabled="busy" @click="request">{{ busy?'Đang lấy gợi ý…':'Lấy gợi ý' }}</UiButton>
    <p v-if="feedback" role="status">{{ feedback }}</p>
    <div v-if="result" class="space-y-2 border-l-2 border-ash pl-3 wrap-anywhere">
      <p>{{ result.proposal.explanation }}</p>
      <p v-for="(issue,i) in result.issues" :key="i" class="text-small text-red-deep">{{ issue }}</p>
      <dl class="space-y-2 text-small">
        <div><dt class="font-semibold">Tiêu đề</dt><dd>{{ current.source.page.heading }} → {{ result.proposal.heading }}</dd></div>
        <div><dt class="font-semibold">Nhãn dữ liệu</dt><dd>{{ result.proposal.classLabel }} · {{ result.proposal.sessionsLabel }}</dd></div>
        <div><dt class="font-semibold">Sau khi xác nhận</dt><dd>{{ result.proposal.button }} → {{ destinations[result.proposal.afterSubmit] }}</dd></div>
      </dl>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton @click="accept(result.proposal)">Dùng gợi ý</UiButton>
        <UiButton variant="quiet" @click="reset">Bỏ qua gợi ý</UiButton>
      </div>
    </div>
  </div>
</UiDisclosure>
</template>

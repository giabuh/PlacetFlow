<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One assistant on every page but the canvas (spec AI làm giúp, K3+K4): a button at the bottom right opens the graph Q&A box,
     beside the page (not over it), so what the person was doing stays in view. Esc or the button closes it. -->
<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import HoiDap from '../ekg/HoiDap.vue'
import { asked } from './ask.js'

defineProps({ busy: String })
const open = ref(false)
// A question a page handed over (see ask.js) opens the box with it filled in.
watch(asked, (a) => { if (a?.text) open.value = true })
const onKey = (e) => { if (e.key === 'Escape' && open.value) open.value = false }
// Going to another page ("Mở biểu mẫu đã điền" among them) closes it, so the form is not hidden on a phone.
const shut = () => { open.value = false }
onMounted(() => { addEventListener('keydown', onKey); addEventListener('hashchange', shut) })
onBeforeUnmount(() => { removeEventListener('keydown', onKey); removeEventListener('hashchange', shut) })
</script>

<template>
  <div class="print:hidden">
    <section v-if="open" id="tro-ly-noi" aria-label="Trợ lý"
      class="fixed inset-x-4 bottom-20 top-20 z-40 overflow-y-auto rounded-card border border-ash bg-paper p-3 shadow-pop sm:left-auto sm:w-full sm:max-w-xl">
      <HoiDap compact :busy="busy" :cau="asked" />
    </section>
    <button type="button" aria-controls="tro-ly-noi" :aria-expanded="open"
      class="fixed bottom-4 right-4 z-40 cursor-pointer rounded-full border-2 border-blue-deep bg-blue px-4 py-2.5 text-small font-semibold text-canvas shadow-pop transition hover:bg-blue-deep"
      @click="open = !open">{{ open ? 'Đóng trợ lý' : 'Hỏi trợ lý' }}</button>
  </div>
</template>

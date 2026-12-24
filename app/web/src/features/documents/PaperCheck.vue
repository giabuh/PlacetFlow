<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The public page behind the QR of a paper (/v/<code>), no account. Top to bottom: whose page it is, the state and what to do, the facts
     to compare with the paper in hand, the file comparison of a paper still in force, how the ledger answered, another code. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { forgetMemory, nextMemory, readMemory, verifyQuery, writeMemory, type AnchorMemory } from './anchor-memory.ts'
import { TEXT, compared, factsOf, ledgerNotes, loadProblem, stateOf, type VerifyDoc } from './paper-check.ts'
import { applyConfig } from '../../core/terms.ts'
import { publicOrg } from '../front/org.ts'
import OrgPhone from '../front/OrgPhone.vue'
import PublicFrame from '../front/PublicFrame.vue'
import PaperCodeForm from './PaperCodeForm.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPanel from '../../ui/UiPanel.vue'

const id = location.pathname.split('/').filter(Boolean)[1] ?? ''
const mocs = new URLSearchParams(location.search).getAll('moc')
const moc = mocs.length === 1 ? mocs[0] : null
const storage = (() => { try { return window.localStorage } catch { return null } })()

const org = ref('')
const phone = ref('')
const doc = shallowRef<VerifyDoc | null>(null)
const sent = shallowRef<AnchorMemory | null>(null)
const busy = ref(false)
const problem = ref('')
const state = computed(() => doc.value && stateOf(doc.value, moc))
const notFound = computed(() => doc.value?.status === 'khong-ton-tai')
const known = computed(() => Boolean(doc.value?.issued_at))
const notes = computed(() => (doc.value ? ledgerNotes(doc.value, moc, sent.value) : []))
const TONE = { good: 'border-green/40 bg-green-tint text-green', wait: 'border-amber/40 bg-amber-tint text-amber', bad: 'border-red/40 bg-red-tint text-red-deep' }

async function check() {
  if (!id) return
  busy.value = true
  problem.value = ''
  sent.value = readMemory(storage)
  try {
    const res = await fetch(`/public/verify/${encodeURIComponent(id)}${verifyQuery(location.search, sent.value)}`)
    if (!res.ok) { problem.value = loadProblem(res.status); return }
    const answer = await res.json() as VerifyDoc
    // Another tab may have written since the read above: look again right before writing, and never write on a mismatch.
    const next = nextMemory(readMemory(storage), answer, new Date())
    if (next) writeMemory(storage, next)
    doc.value = answer
  } catch { problem.value = loadProblem() } finally { busy.value = false }
}

// Two steps and no browser dialog (window.confirm can silently return false in in-app browsers): the first press only explains what
// forgetting costs and offers the button that really does it.
const forgetting = ref(false)
function forget() {
  forgetMemory(storage)
  forgetting.value = false
  doc.value = null
  void check()
}

// The file never leaves the browser: only its SHA-256 is compared with the ledger. crypto.subtle only exists in a secure context
// (HTTPS or localhost), not on a LAN http:// address.
const canCompare = Boolean(globalThis.crypto?.subtle)
const comparing = ref(false)
const result = ref<{ tone: string; text: string } | null>(null)
const fileName = ref('')
async function compare(file: File | undefined) {
  if (!file || !doc.value) return
  fileName.value = file.name
  result.value = null
  try {
    const hex = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('')
    result.value = compared(hex, doc.value)
  } catch { result.value = { tone: 'error', text: TEXT.unreadable } }
}
function pick(event: Event) {
  const box = event.target as HTMLInputElement
  void compare(box.files?.[0])
  box.value = '' // the same file can be chosen again
}
// The whole page takes a dropped file, so one that misses the box does not replace the page.
const inForce = computed(() => doc.value?.status === 'hop-le' && canCompare)
const over = (event: DragEvent) => { if (inForce.value) event.preventDefault() }
const drop = (event: DragEvent) => {
  if (!inForce.value) return
  event.preventDefault()
  comparing.value = true
  void compare(event.dataTransfer?.files[0])
}

onMounted(() => {
  window.addEventListener('dragover', over)
  window.addEventListener('drop', drop)
  void check()
  void publicOrg().then((o) => { org.value = o?.orgName ?? ''; phone.value = o?.phone ?? ''; if (o) { applyConfig(o); document.title = `${TEXT.title} · ${o.orgName}` } })
})
onBeforeUnmount(() => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop) })
</script>

<template>
  <PublicFrame :org="org">
    <h1 class="font-display text-page font-bold tracking-page">{{ TEXT.title }}</h1>
    <div aria-live="polite" class="flex flex-col gap-5 empty:hidden">
      <p v-if="busy && !doc" class="text-fog">Đang kiểm tra…</p>
      <UiAlert v-else-if="problem" tone="error">{{ problem }}<template #action><UiButton size="sm" :loading="busy" @click="check">Thử lại</UiButton></template></UiAlert>
      <section v-else-if="doc && state" :data-status="doc.status" class="flex flex-col gap-2 rounded-card border px-4.5 py-4" :class="TONE[state.tone]">
        <h2 class="flex items-center gap-2.5 font-display text-stat font-bold tracking-stat"><UiIcon :name="state.icon" class="size-7" />{{ state.title }}</h2>
        <p class="text-charcoal">{{ state.text }}</p>
        <OrgPhone v-if="doc.status !== 'hop-le'" :org="org" :phone="phone" />
      </section>
    </div>
    <UiPanel v-if="doc && known" :title="doc.status === 'hop-le' ? TEXT.compareFacts : TEXT.facts">
      <dl class="flex flex-col gap-3">
        <div v-for="f in factsOf(doc, id)" :key="f.label" class="grid gap-x-6 gap-y-0.5 sm:grid-cols-3">
          <dt class="text-small text-fog">{{ f.label }}</dt>
          <dd class="font-medium wrap-anywhere sm:col-span-2">
            <a v-if="f.href" :href="f.href" class="text-blue underline hover:text-blue-deep">{{ f.value }}</a>
            <template v-else>{{ f.value }}</template>
            <span v-if="f.note" class="block text-micro font-normal text-fog">{{ f.note }}</span>
          </dd>
        </div>
      </dl>
      <div v-if="doc.status === 'hop-le'" id="khong-hien" class="mt-4 flex flex-col gap-1 border-t border-ash pt-3 text-steel"><p>{{ TEXT.notShown }}</p><OrgPhone :org="org" :phone="phone" /></div>
    </UiPanel>
    <UiDisclosure v-if="doc?.status === 'hop-le'" v-model:open="comparing" framed :summary="TEXT.compare">
      <p v-if="!canCompare">{{ TEXT.insecure }}</p>
      <div v-else class="flex flex-col items-start gap-3">
        <p>{{ TEXT.compareHow }}</p>
        <label for="pdf" class="focus-frame inline-flex h-10 cursor-pointer items-center rounded-button border border-field bg-canvas px-4 font-semibold hover:border-steel hover:bg-paper">
          Chọn tệp<input id="pdf" type="file" class="sr-only" @change="pick" />
        </label>
        <p v-if="fileName" class="text-small text-fog wrap-anywhere">{{ fileName }}</p>
        <UiAlert v-if="result" :tone="result.tone" class="w-full">{{ result.text }}</UiAlert>
      </div>
    </UiDisclosure>
    <UiDisclosure v-if="notes.length" framed summary="Chi tiết kỹ thuật">
      <div class="flex flex-col items-start gap-3 text-small text-steel">
        <p v-for="n in notes" :key="n" class="wrap-anywhere">{{ n }}</p>
        <template v-if="doc?.khong_khop?.includes('nho')">
          <UiButton v-if="!forgetting" size="sm" @click="forgetting = true">Quên mốc đã nhớ trên máy này</UiButton>
          <template v-else>
            <p>{{ TEXT.forget }}</p>
            <UiButton size="sm" @click="forget">Xóa mốc và kiểm tra lại</UiButton>
          </template>
        </template>
      </div>
    </UiDisclosure>
    <UiPanel :title="notFound ? TEXT.correct : id ? TEXT.another : undefined"><PaperCodeForm :key="String(notFound)" :typed="notFound ? id : ''" /></UiPanel>
  </PublicFrame>
</template>

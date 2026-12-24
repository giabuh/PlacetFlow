<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The decision or save bar of a page, at the bottom of the content column at every width. The app shell keeps a place for it
     as the last row of the column (#action-bar), so it takes room there and never covers the end of the page; without a shell
     (a public page, a test) it is the last row of where it stands. It leaves the <form> it is written in: give a submit button
     the `form` attribute. #info stands at the left: what is still missing, or what the button will do.
     narrow: the page is one column of fields, and the buttons end where the fields end. -->
<script setup lang="ts">
import { onActivated, onDeactivated, onMounted, ref } from 'vue'

defineProps<{ label?: string; narrow?: boolean }>()
const shell = ref(false)
// A page kept alive leaves the screen, but not what it put elsewhere.
const away = ref(false)
onActivated(() => { away.value = false })
onDeactivated(() => { away.value = true })
onMounted(() => { shell.value = !!document.getElementById?.('action-bar') })
</script>

<template>
  <Teleport :to="shell ? '#action-bar' : 'body'" :disabled="!shell">
    <div v-if="!away" role="group" :aria-label="label ?? 'Thao tác của trang'" data-action-bar class="action-bar border-t border-ash bg-canvas pt-3 pb-safe print:hidden">
      <div class="mx-auto max-w-wide px-4 sm:px-6 lg:px-8">
        <div class="flex flex-wrap items-center justify-end gap-x-4 gap-y-2" :class="narrow && 'max-w-chat-wide'">
          <div v-if="$slots.info" class="min-w-0 flex-1 basis-60 text-small text-steel wrap-anywhere"><slot name="info" /></div>
          <div class="flex flex-wrap items-center justify-end gap-2 max-sm:w-full max-sm:*:grow"><slot /></div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

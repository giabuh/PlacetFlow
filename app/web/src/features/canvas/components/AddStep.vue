<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Thêm bước" between two cards: the four steps most processes are made of, then every other one with a search. It opens in the
     page, so nothing is covered, and gives the keyboard back when it closes. -->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiIconButton from '../../../ui/UiIconButton.vue'
import { input } from '../../../ui/classes.ts'
import { PALETTE } from '../model/blocks.ts'
import BlockList from './BlockList.vue'

// taken: kinds a process may have only once and already has. small: only the plus, beside the line it belongs to. where: the cases the new
// step will be for, "mọi trường hợp" or "trường hợp Số ngày nghỉ lớn hơn 3"; without it the place says enough.
const props = defineProps<{ id: string; where?: string; small?: boolean; open: boolean; taken: string[] }>()
const emit = defineEmits<{ toggle: []; pick: [kind: string] }>()
const label = computed(() => (props.where ? `Thêm bước cho ${props.where}` : 'Thêm bước'))
const COMMON = ['approval', 'staff', 'branch', 'issue']
const blocks = computed(() => { const all = PALETTE().flatMap((g) => g.blocks); return COMMON.filter((k) => !props.taken.includes(k)).map((k) => all.find((b) => b.kind === k)!) })
const more = ref(false)
const q = ref('')
const box = ref<HTMLElement | null>(null)
const trigger = ref<{ $el?: HTMLElement } | null>(null)
const search = ref<HTMLInputElement | null>(null)
watch(() => props.open, async (on) => { more.value = false; q.value = ''; await nextTick(); if (on) box.value?.querySelector?.<HTMLElement>('[data-add]')?.focus() }, { immediate: true })
async function showMore() { more.value = true; await nextTick(); search.value?.focus?.() }
async function close() { emit('toggle'); await nextTick(); trigger.value?.$el?.focus?.() }
</script>

<template>
  <section v-if="open" ref="box" aria-label="Chọn bước cần thêm" class="flex flex-col gap-3 rounded-card border border-blue bg-canvas p-4" @keydown.esc.stop="close">
    <div class="flex items-center justify-between gap-2">
      <h4 class="min-w-0 text-body font-semibold wrap-anywhere">{{ where ? `Thêm bước nào cho ${where}?` : 'Thêm bước nào?' }}</h4>
      <UiIconButton icon="x" size="sm" label="Đóng" class="order-last" @click="close" />
    </div>
    <div v-if="!more" class="grid gap-2 sm:grid-cols-2">
      <button v-for="b in blocks" :key="b.title" type="button" :data-add="b.kind" class="cursor-pointer rounded-button border border-field bg-canvas px-3 py-2 text-left transition-colors hover:border-blue hover:bg-row-hover" @click="emit('pick', b.kind!)">
        <span class="block text-body font-semibold text-charcoal">{{ b.title }}</span>
        <span class="block text-small text-slate">{{ b.desc }}</span>
      </button>
    </div>
    <UiButton v-if="!more" :id="`${id}-more`" variant="quiet" class="self-start" @click="showMore">Bước khác</UiButton>
    <template v-else>
      <input ref="search" v-model="q" type="search" aria-label="Tìm bước" placeholder="Tìm bước" :class="input" />
      <BlockList :query="q" @pick="emit('pick', $event)" />
    </template>
  </section>
  <UiButton v-else-if="!small" :id="id" ref="trigger" variant="quiet" icon="plus" wrap class="self-start" @click="emit('toggle')">{{ label }}</UiButton>
  <UiIconButton v-else :id="id" ref="trigger" icon="plus" size="sm" :label="label" @click="emit('toggle')" />
</template>

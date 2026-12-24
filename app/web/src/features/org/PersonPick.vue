<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Finds one person who has an account, by name: a box and the answers under it. A locked account is shown and cannot be chosen. -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import type { UserListRow, UsersResponse } from '../../../../server/org/types.ts'
import { api } from '../../core/api.ts'
import { debounce } from '../../core/debounce.ts'
import { input } from '../../ui/classes.ts'
import { toneOf } from '../../ui/status.ts'
import { nameOf } from './people.ts'
import UiBadge from '../../ui/UiBadge.vue'

defineOptions({ inheritAttrs: false })
// id: the box is {id}-search, the list {id}-found. exclude: the ids not to offer, and what to say when nobody else fits.
const props = defineProps<{ id: string; label: string; exclude: string[]; none: string; disabled?: boolean }>()
const emit = defineEmits<{ pick: [person: UserListRow]; failed: [message: string] }>()

const q = ref('')
const found = ref<UserListRow[]>([])
const answered = ref('') // the text `found` answers; while it differs from the box, the list is still on its way
const active = ref<string | null>(null) // the person Enter picks
const choices = computed(() => found.value.filter((u) => !props.exclude.includes(u.id)))
const listed = computed(() => !!answered.value && answered.value === q.value.trim() && !props.disabled)

// An answer for a search the user has already changed is dropped.
let latest = 0
async function find() {
  lookup.cancel()
  const mine = ++latest
  const text = q.value.trim()
  if (!text) return clearSearch()
  try {
    const answer = await api<UsersResponse>(`/users?${new URLSearchParams({ q: text })}`)
    if (mine !== latest) return
    found.value = answer.rows
    answered.value = text
    active.value = choices.value.find((u) => u.enabled)?.id ?? null
  } catch (e) {
    if (mine === latest) { found.value = []; answered.value = ''; emit('failed', (e as Error).message) }
  }
}
const lookup = debounce(find, 300)
function clearSearch() {
  lookup.cancel()
  latest++
  q.value = answered.value = ''
  found.value = []
  active.value = null
}
const pick = (u: UserListRow) => {
  if (!u.enabled) return
  emit('pick', u)
  clearSearch()
}
// Enter belongs to the search, never to the form: it would save without the person being looked for. It picks only from a
// list that is on screen for this very text; before that it asks at once.
function onSearchKey(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'Enter') {
    event.preventDefault()
    const u = listed.value && choices.value.find((x) => x.id === active.value)
    if (u) pick(u)
    else if (!listed.value) find()
  } else if (event.key === 'Escape' && q.value) {
    event.preventDefault()
    event.stopPropagation()
    clearSearch()
  } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && listed.value) {
    event.preventDefault()
    const able = choices.value.filter((u) => u.enabled)
    if (!able.length) return
    const at = able.findIndex((u) => u.id === active.value)
    active.value = able[(at + (event.key === 'ArrowDown' ? 1 : -1) + able.length) % able.length].id
    nextTick(() => document.getElementById(`${props.id}-found-${active.value}`)?.scrollIntoView?.({ block: 'nearest' }))
  }
}
onBeforeUnmount(lookup.cancel)
</script>

<template>
  <input :id="`${id}-search`" v-bind="$attrs" v-model="q" type="search" role="combobox" :class="input" :disabled="disabled" placeholder="Tìm theo tên, không cần gõ dấu" :aria-label="label" autocomplete="off"
    aria-autocomplete="list" aria-haspopup="listbox" :aria-controls="`${id}-found`" :aria-expanded="listed ? 'true' : 'false'" :aria-activedescendant="listed && active ? `${id}-found-${active}` : undefined"
    @input="lookup.schedule()" @keydown="onSearchKey" />
  <ul v-if="listed && choices.length" :id="`${id}-found`" role="listbox" class="flex max-h-44 flex-col overflow-y-auto rounded-input border border-field" aria-label="Kết quả tìm kiếm" @mousedown.prevent>
    <li v-for="u in choices" :id="`${id}-found-${u.id}`" :key="u.id" role="option" :aria-selected="u.id === active" :aria-disabled="!u.enabled"
      class="flex shrink-0 items-center gap-2 border-b border-ash px-2.5 py-2 text-body last:border-b-0" :class="[u.enabled ? 'cursor-pointer' : 'cursor-not-allowed text-fog', u.id === active && 'bg-blue-tint']" @mousemove="u.enabled && (active = u.id)" @click="pick(u)">
      <span class="min-w-0 flex-1 wrap-anywhere">{{ nameOf(u) }} <span class="text-micro text-fog">{{ u.username }}</span></span>
      <UiBadge v-if="!u.enabled" :tone="toneOf('account', u.enabled)">Đã khóa</UiBadge>
    </li>
  </ul>
  <p v-else-if="listed" class="text-small text-steel wrap-anywhere" role="status">{{ found.length ? none : `Không tìm thấy ai khớp “${answered}”.` }}</p>
</template>

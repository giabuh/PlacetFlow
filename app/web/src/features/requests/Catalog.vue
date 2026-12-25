<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What this person may send (the BFF lists only that): one card per process, and the whole card opens its form. A card says what it is; where
     the process does not say it, who will look at it and what comes out, as the form does. The office that owns the process shows only where no step names who decides. -->
<script setup lang="ts">
import { ref, computed, type PropType } from 'vue'
import type { ProcessCatalogItem } from '../../../../server/requests/types.ts'
import { t } from '../../core/terms.ts'
import { pathOf, startHref, useApplications } from './applications.ts'
import { processTitle } from '../../layout/nav.ts'
import ListProblem from '../../layout/ListProblem.vue'
import { card } from '../../ui/classes.ts'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiPanel from '../../ui/UiPanel.vue'

type CatalogRow = Omit<ProcessCatalogItem, 'name'> & { name?: string }

// `loaded`: the process list has arrived, so an empty list means there is nothing to start (not "still loading").
// contact: who opens a new kind for this person.
const props = defineProps({ contact: String, studioCount: Number, processes: { type: Array as PropType<CatalogRow[]>, required: true }, loaded: Boolean, failed: { type: String, default: '' }, busy: String })
const apps = useApplications(() => props.processes)

const search = ref('')
const normalize = (s: string) => s.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
const cards = computed(() => props.processes
  .filter((p) => normalize([p.name, p.department, p.description, p.document, apps.value.get(p.key)?.subject, apps.value.get(p.key)?.create].join(' ')).includes(normalize(search.value)))
  .map((p) => ({ p, title: processTitle(p), href: startHref(p, apps.value.has(p.key)), ...pathOf(p),
    verb: p.congKhai ? `Cấp ${t('phieu')}` : apps.value.get(p.key)?.create ?? `Tạo ${t('deNghi')}` }))
  .sort((a, b) => a.title.localeCompare(b.title, 'vi')))
</script>

<template>
  <div class="flex flex-col gap-5">
    <ListProblem v-if="failed" what="những gì bạn gửi được" :failed="failed" :stale="loaded" :busy="busy" />
    <div v-if="!loaded && !failed" role="status" class="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      <span class="sr-only">Đang tải…</span>
      <div v-for="n in 3" :key="n" class="flex flex-col gap-3 p-4.5" :class="card"><div class="h-5 w-2/3 rounded-input bg-paper"></div><div class="h-5 rounded-input bg-paper"></div></div>
    </div>
    <UiPanel v-else-if="loaded && !processes.length && !studioCount">
      <UiEmpty icon="library-big" :title="`Hiện chưa có ${t('deNghi')} nào bạn gửi được.`" :text="`Khi quản trị viên cho nhóm của bạn dùng một ${t('quyTrinh')}, nó hiện ở đây.`" />
    </UiPanel>

    <label v-if="processes.length > 4" class="focus-frame flex h-11 w-full max-w-lg items-center gap-2 rounded-input border border-field bg-canvas px-3 hover:border-steel">
      <UiIcon name="search" class="text-fog" />
      <input id="catalog-search" v-model="search" type="search" aria-label="Tìm việc cần gửi" placeholder="Tìm, ví dụ: nghỉ phép, xác nhận" class="min-w-0 flex-1 border-0 bg-transparent text-body pointer-coarse:text-title">
    </label>
    <p v-if="search.trim()" role="status" class="text-small text-steel">{{ cards.length ? `${cards.length} kết quả` : 'Không tìm thấy. Thử từ khác hoặc xóa ô tìm.' }}</p>
    <ul v-if="cards.length" class="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      <li v-for="c in cards" :key="c.p.key" class="min-w-0">
        <a :id="`create-${c.p.key}`" :href="c.href" class="group flex h-full flex-col gap-1.5 p-4.5 wrap-anywhere hover:border-blue hover:bg-blue-tint" :class="card">
          <span class="font-display text-title font-bold text-charcoal">{{ c.title }}</span>
          <span v-if="c.p.description" class="text-small text-steel">{{ c.p.description }}</span>
          <span v-else-if="c.people || c.paper" class="text-small text-fog">{{ c.people }}<template v-if="c.paper">{{ c.people ? ' · nhận ' : 'Nhận ' }}{{ c.paper }}</template></span>
          <span class="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-2">
            <span class="inline-flex items-center gap-1.5 text-small font-semibold text-blue group-hover:text-blue-deep">{{ c.verb }}<UiIcon name="arrow-right" class="size-4" /></span>
            <span v-if="c.p.department && !c.people" class="text-micro text-fog">{{ c.p.department }}</span>
          </span>
        </a>
      </li>
    </ul>
    <p v-if="contact && loaded && processes.length" id="catalog-missing" class="text-body text-steel wrap-anywhere">Không thấy loại bạn cần? Hãy hỏi {{ contact }}.</p>
  </div>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Nhật ký chạy" under the board (spec 2026-11-11 §4.5): the run's controls and one line per step reached. Props and events only;
     the board owns the player. -->
<script setup lang="ts">
import { nextTick, ref, watch, type PropType } from 'vue'
import UiButton from '../../../ui/UiButton.vue'
import UiBadge from '../../../ui/UiBadge.vue'
import type { RunLine } from './types.ts'

const props = defineProps({
  name: { type: String, default: '' }, // the scenario being shown
  note: { type: String, default: '' }, // shown in place of the empty hint (the "Chạy hết" summary)
  lines: { type: Array as PropType<RunLine[]>, default: () => [] }, // { name, why, portLabel, port, children? } for each step reached; a collapsed group's line carries its member steps as `children`
  current: { type: Number, default: -1 },
  hasRun: Boolean,
  paused: Boolean,
  stepMode: Boolean,
  done: Boolean,
  speed: { type: Number, default: 1 },
})
const emit = defineEmits(['pause', 'resume', 'step-mode', 'next', 'speed', 'restart', 'pick'])
const TONE: Record<string, string> = { duyet: 'good', 'tu-choi': 'bad', 'bo-sung': 'wait', timer: 'wait', failed: 'bad', issued: 'good' }
const list = ref<HTMLElement | null>(null)
watch(() => [props.current, props.lines.length], async () => {
  await nextTick()
  list.value?.querySelector?.('[aria-current="step"]')?.scrollIntoView?.({ block: 'nearest' })
})
</script>

<template>
  <section aria-label="Nhật ký chạy" class="flex shrink-0 flex-col border-t border-ash bg-canvas" :class="lines.length ? 'h-48' : ''">
    <header class="flex min-h-11 flex-wrap items-center gap-2 px-3 py-1.5">
      <h3 class="shrink-0 text-body font-semibold">Nhật ký chạy</h3>
      <span v-if="name" class="min-w-0 flex-1 truncate text-small text-fog">{{ name }}</span>
      <span v-else-if="!lines.length" class="min-w-0 flex-1 truncate text-small text-fog">{{ note || 'Chọn một kịch bản rồi bấm "Chạy" để xem đường đi từng bước.' }}</span>
      <span v-else class="flex-1" />
      <UiButton v-if="paused" id="run-pause" size="sm" variant="primary" :disabled="!hasRun || done" @click="emit('resume')">Tiếp tục</UiButton>
      <UiButton v-else id="run-pause" size="sm" :disabled="!hasRun || done" @click="emit('pause')">Tạm dừng</UiButton>
      <UiButton id="run-step" size="sm" :variant="stepMode ? 'primary' : 'secondary'" :aria-pressed="stepMode" :disabled="!hasRun" @click="emit('step-mode', !stepMode)">Chạy từng bước</UiButton>
      <UiButton v-if="stepMode" id="run-next" size="sm" :disabled="!hasRun || done" @click="emit('next')">Bước tiếp ▶</UiButton>
      <span class="inline-flex gap-1" role="group" aria-label="Tốc độ">
        <UiButton id="run-speed-1" size="sm" :variant="speed === 1 ? 'primary' : 'secondary'" :aria-pressed="speed === 1" @click="emit('speed', 1)">×1</UiButton>
        <UiButton id="run-speed-2" size="sm" :variant="speed === 2 ? 'primary' : 'secondary'" :aria-pressed="speed === 2" @click="emit('speed', 2)">×2</UiButton>
      </span>
      <UiButton id="run-restart" size="sm" :disabled="!hasRun" @click="emit('restart')">↻ Chạy lại</UiButton>
    </header>
    <ol v-if="lines.length" ref="list" class="min-h-0 flex-1 overflow-auto pb-2">
      <li v-for="(l, i) in lines" :key="i" :aria-current="i === current ? 'step' : undefined">
        <button :id="`run-line-${i}`" type="button" class="flex w-full cursor-pointer items-center gap-3 border-l-2 px-3 py-1 text-left text-small hover:bg-paper"
          :class="i === current ? 'border-blue bg-blue-tint' : 'border-transparent'" @click="emit('pick', i)">
          <span class="w-6 shrink-0 text-right text-fog">{{ i + 1 }}</span>
          <span class="min-w-0 flex-1 truncate"><strong class="font-semibold">{{ l.name }}</strong><template v-if="l.why">: {{ l.why }}</template></span>
          <UiBadge v-if="l.portLabel" :tone="TONE[l.port] ?? 'neutral'">{{ l.portLabel }}</UiBadge>
        </button>
        <ul v-if="l.children?.length" :aria-label="`Các bước trong ${l.name}`">
          <li v-for="(c, j) in l.children" :key="j" class="flex items-center gap-3 py-0.5 pl-14 pr-3 text-small text-steel">
            <span class="min-w-0 flex-1 truncate"><strong class="font-medium">{{ c.name }}</strong><template v-if="c.why">: {{ c.why }}</template></span>
            <UiBadge v-if="c.portLabel" :tone="TONE[c.port] ?? 'neutral'">{{ c.portLabel }}</UiBadge>
          </li>
        </ul>
      </li>
    </ol>
  </section>
</template>

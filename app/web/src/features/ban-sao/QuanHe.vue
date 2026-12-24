<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One thing in the middle and what is right around it, each box with how they belong together. Drawn at its own size, so the words stay
     readable; a narrower screen scrolls it. A box opens that thing. The list beside the drawing holds everything it shows. -->
<script setup lang="ts">
import { computed } from 'vue'
import { cutToWidth, sCurve } from '../../ui/graph-draw.ts'
import { kindLabel } from './ban-sao.ts'

type Around = { key: string; kind: string; label: string; says: string }
const props = defineProps<{ centre: { kind: string; label: string }; around: Around[]; more?: number }>()
const emit = defineEmits<{ open: [key: string] }>()
const BOX = { w: 236, h: 54 }, GAP = 14, LANE = 84, PAD = 4
const width = BOX.w * 3 + LANE * 2 + PAD * 2
const sides = computed(() => { const half = Math.ceil(props.around.length / 2); return [props.around.slice(0, half), props.around.slice(half)] as const })
const tall = (n: number) => n * BOX.h + Math.max(0, n - 1) * GAP
const height = computed(() => Math.max(tall(sides.value[0].length), 72) + PAD * 2)
const middle = computed(() => ({ x: PAD + BOX.w + LANE, y: height.value / 2 - 32, h: 64 }))
const boxes = computed(() => sides.value.flatMap((side, right) => side.map((a, i) => {
  const x = right ? PAD + (BOX.w + LANE) * 2 : PAD, y = (height.value - tall(side.length)) / 2 + i * (BOX.h + GAP)
  const edge = { x: right ? x : x + BOX.w, y: y + BOX.h / 2 }, from = { x: right ? middle.value.x + BOX.w : middle.value.x, y: height.value / 2 }
  return { ...a, x, y, d: right ? sCurve(from, edge) : sCurve(edge, from) }
})))
// Text in a drawing does not wrap or cut itself, so its real width decides: capitals are much wider than small letters.
const pen = globalThis.document?.createElement?.('canvas').getContext?.('2d') ?? null
function short(s: string, font: string) {
  if (!pen) return s
  pen.font = `${font} ${getComputedStyle(document.body).fontFamily}`
  return cutToWidth(s, BOX.w - 24, (text) => pen.measureText(text).width)
}
</script>

<template>
  <figure>
    <div class="overflow-x-auto" tabindex="0" role="region" aria-label="Sơ đồ, kéo ngang để xem hết">
      <svg :width="width" :height="height" class="mx-auto block" role="group" :aria-label="`${centre.label} và ${around.length} mục liên quan`">
        <path v-for="b in boxes" :key="b.key" :d="b.d" fill="none" stroke-width="1.5" class="stroke-smoke" />
        <rect :x="middle.x" :y="middle.y" :width="BOX.w" :height="middle.h" rx="8" class="fill-blue-tint stroke-blue" />
        <text :x="middle.x + BOX.w / 2" :y="middle.y + 28" text-anchor="middle" font-size="14" font-weight="600" class="fill-charcoal">{{ short(centre.label, '600 14px') }}<title>{{ centre.label }}</title></text>
        <text :x="middle.x + BOX.w / 2" :y="middle.y + 48" text-anchor="middle" font-size="13" class="fill-steel">{{ kindLabel(centre.kind) }}</text>
        <g v-for="b in boxes" :key="b.key" role="button" tabindex="0" class="group cursor-pointer" :aria-label="`${b.says}: ${b.label}. Mở`" @click="emit('open', b.key)" @keydown.enter.prevent="emit('open', b.key)" @keydown.space.prevent="emit('open', b.key)">
          <title>{{ b.label }}</title>
          <rect :x="b.x" :y="b.y" :width="BOX.w" :height="BOX.h" rx="8" class="fill-canvas stroke-field group-hover:stroke-blue" />
          <text :x="b.x + 12" :y="b.y + 23" font-size="14" font-weight="500" class="fill-charcoal">{{ short(b.label, '500 14px') }}</text>
          <text :x="b.x + 12" :y="b.y + 42" font-size="13" class="fill-steel">{{ short(b.says, '400 13px') }}</text>
        </g>
      </svg>
    </div>
    <figcaption v-if="more" class="mt-2 text-small text-fog">Còn {{ more }} mục nữa trong danh sách.</figcaption>
  </figure>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What PlacetFlow is, on a demo installation (D54): the promise with an example and what a guest can do, one request step by step, four real screens, how anybody
     checks a paper, the four sample accounts. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import type { PublicOrgResponse } from '../../../../server/org/types.ts'
import { LINKS, PAPER_STATES, SCREENS, TEXT, type LandingSample } from './sample.ts'
import PaperCodeForm from '../documents/PaperCodeForm.vue'
import Guests from '../front/Guests.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiFilterTabs from '../../ui/UiFilterTabs.vue'
import UiTabs from '../../ui/UiTabs.vue'

const props = defineProps({
  org: { type: Object as PropType<PublicOrgResponse | null>, default: null },
  sample: { type: Object as PropType<LandingSample>, required: true },
  login: { type: Function as PropType<(opts?: { loginHint?: string }) => unknown>, required: true },
})
const example = ref(props.sample.examples[0].id)
const shown = computed(() => props.sample.examples.find((e) => e.id === example.value)!)
const screen = ref(SCREENS[0].id)
const picture = computed(() => SCREENS.find((s) => s.id === screen.value)!)
const H2 = 'font-display text-page font-bold tracking-page text-balance'
const WRAP = 'mx-auto w-full max-w-portal px-4'
</script>

<template>
  <div class="bg-canvas text-body text-charcoal">
    <header class="border-b border-ash">
      <div :class="WRAP" class="flex h-topbar items-center justify-between gap-4">
        <span class="flex items-center gap-2.5 font-display text-heading font-extrabold"><img src="/logo.svg" alt="" class="size-7" />PlacetFlow</span>
        <UiButton id="login" @click="login()">Đăng nhập</UiButton>
      </div>
    </header>
    <main>
      <section class="bg-paper-soft">
        <div :class="WRAP" class="grid items-center gap-10 py-10 lg:grid-cols-2 lg:py-16">
          <div class="flex min-w-0 flex-col items-start gap-5">
            <p v-if="org?.orgName" id="ai-van-hanh" class="text-small text-steel wrap-anywhere">Trang này do {{ org.orgName }} vận hành.</p>
            <h1 class="font-display text-hero font-extrabold tracking-page text-balance">{{ sample.title }}</h1>
            <p class="max-w-prose text-title text-steel">{{ sample.lead }}</p>
            <div class="flex flex-wrap gap-2.5">
              <UiButton variant="primary" href="#thu">{{ TEXT.tryIt }}</UiButton>
              <UiButton href="#tung-buoc">{{ TEXT.follow }}</UiButton>
              <p id="can-mat-khau" class="w-full text-small text-steel">{{ TEXT.needsPassword }}</p>
            </div>
            <Guests class="mt-3 max-w-prose" />
          </div>
          <div class="flex min-w-0 flex-col gap-3 max-lg:border-t max-lg:border-ash max-lg:pt-8">
            <h2 class="text-title font-bold">{{ TEXT.example }}</h2>
            <UiFilterTabs v-model="example" wrap :items="sample.examples" :label="TEXT.examples" />
            <article class="rounded-card border border-ash bg-canvas p-5.5" aria-live="polite">
              <header class="flex items-start justify-between gap-3 border-b border-ash pb-4">
                <div class="min-w-0">
                  <p class="text-small text-fog">{{ sample.org }} · {{ sample.paper }}</p>
                  <h3 class="font-display text-heading font-bold">{{ shown.title }}</h3>
                </div>
                <UiBadge tone="neutral">Ví dụ</UiBadge>
              </header>
              <dl class="flex flex-col gap-3 pt-4">
                <div v-for="[name, value] in shown.rows" :key="name" class="grid gap-x-5 gap-y-0.5 sm:grid-cols-3">
                  <dt class="text-small text-fog">{{ name }}</dt>
                  <dd class="sm:col-span-2">{{ value }}</dd>
                </div>
              </dl>
              <p class="mt-4 border-t border-ash pt-4 text-small text-fog">{{ TEXT.qr }}</p>
            </article>
          </div>
        </div>
      </section>

      <section id="tung-buoc" :class="WRAP" class="grid gap-x-10 gap-y-6 py-14 lg:grid-cols-3">
        <div class="flex flex-col gap-2">
          <h2 :class="H2">{{ TEXT.stepsTitle }}</h2>
          <p class="text-steel">{{ TEXT.stepsLead }}</p>
        </div>
        <ol class="lg:col-span-2">
          <li v-for="(s, i) in sample.steps" :key="s.title" class="relative flex gap-4 pb-6 last:pb-0">
            <span v-if="i < sample.steps.length - 1" class="absolute top-9 bottom-1 left-4 w-px bg-smoke" aria-hidden="true"></span>
            <span class="grid size-8 shrink-0 place-items-center rounded-pill border border-smoke bg-canvas text-small font-bold tabular-nums" aria-hidden="true">{{ i + 1 }}</span>
            <div class="min-w-0 pt-1">
              <h3 class="flex flex-wrap items-baseline gap-x-2.5"><span class="text-title font-bold">{{ s.title }}</span><span class="text-small text-fog">{{ s.who }}</span></h3>
              <p class="max-w-prose text-steel">{{ s.text }}</p>
            </div>
          </li>
        </ol>
      </section>

      <section class="border-y border-ash bg-paper-soft">
        <div :class="WRAP" class="flex flex-col gap-5 py-14">
          <div class="flex flex-col gap-2">
            <h2 :class="H2">{{ TEXT.screensTitle }}</h2>
            <p class="text-steel">{{ sample.screens }}</p>
          </div>
          <UiTabs id="screens" v-model="screen" :items="SCREENS" :label="TEXT.screensTitle" />
          <figure :id="`screens-panel-${screen}`" role="tabpanel" :aria-labelledby="`screens-tab-${screen}`" class="flex flex-col gap-3">
            <figcaption>{{ picture.text }} <span class="text-steel">{{ TEXT.picture }}</span></figcaption>
            <picture :key="picture.id" class="mx-auto block w-full overflow-hidden rounded-card border border-ash bg-smoke p-2 sm:p-4">
              <source v-if="picture.phone" media="(max-width: 519px)" :srcset="`/landing/${picture.id}-390.png`" width="780" height="1400" />
              <img :src="`/landing/${picture.id}.png`" :alt="picture.text" width="1440" height="860" loading="lazy" class="block h-auto w-full" />
            </picture>
          </figure>
        </div>
      </section>

      <section id="kiem-tra" :class="WRAP" class="grid gap-x-10 gap-y-8 py-14 lg:grid-cols-2">
        <div class="flex flex-col gap-5">
          <div class="flex flex-col gap-2">
            <h2 :class="H2">{{ TEXT.checkTitle }}</h2>
            <p class="text-steel">{{ TEXT.checkLead }}</p>
          </div>
          <PaperCodeForm id="paper-code-below" />
        </div>
        <ul class="flex flex-col justify-center divide-y divide-ash">
          <li v-for="s in PAPER_STATES" :key="s.name" class="flex flex-col items-start gap-1.5 py-4 first:pt-0 last:pb-0"><UiBadge :tone="s.tone">{{ s.name }}</UiBadge><p>{{ s.text }}</p></li>
        </ul>
      </section>

      <section id="thu" class="border-t border-ash bg-paper-soft">
        <div :class="WRAP" class="flex flex-col gap-5 py-14">
          <div class="flex flex-col gap-2">
            <h2 :class="H2">{{ TEXT.accountsTitle }}</h2>
            <p class="text-steel">{{ TEXT.accountsLead }}</p>
            <p id="mat-khau-chung" class="font-semibold">{{ TEXT.password }}</p>
          </div>
          <ul class="divide-y divide-ash rounded-card border border-ash bg-canvas">
            <li v-for="a in sample.accounts" :key="a.account" class="flex flex-wrap items-center gap-x-5 gap-y-2.5 px-4.5 py-3.5">
              <div class="min-w-0 flex-1 basis-60"><h3 class="font-semibold">{{ a.title }}</h3><p class="text-small text-steel">{{ a.text }}</p></div>
              <UiButton size="sm" @click="login({ loginHint: a.account })">Đăng nhập bằng {{ a.account }}</UiButton>
            </li>
          </ul>
          <UiDisclosure class="max-w-prose text-steel" summary="Chi tiết kỹ thuật"><p class="text-small">{{ TEXT.passwordSource }}</p></UiDisclosure>
        </div>
      </section>
    </main>
    <footer class="border-t border-ash">
      <div :class="WRAP" class="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-6 text-small text-fog">
        <p>{{ TEXT.about }}.</p>
        <nav :aria-label="TEXT.links" class="flex flex-wrap items-center gap-x-5 gap-y-1"><span>{{ TEXT.links }}:</span><a v-for="l in LINKS" :key="l.href" :href="l.href" class="py-1 text-blue hover:underline">{{ l.label }}</a></nav>
      </div>
    </footer>
  </div>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Dùng mẫu này": numbered steps that carry their own buttons, so the order is seen and nothing stands apart from its step. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import UiButton from '@core-ui/UiButton.vue'
import UiDisclosure from '@core-ui/UiDisclosure.vue'
import UiPanel from '@core-ui/UiPanel.vue'
import { api } from '../lib/api.ts'
import type { Use } from '../lib/use.ts'
import type { TrustResponse } from '../../worker/types.ts'
import CopyLine from './CopyLine.vue'
import OpenInPlacetFlow from './OpenInPlacetFlow.vue'

const props = defineProps<{ title: string; use: Use; download?: string }>()
const trust = ref<TrustResponse | null>(null)
const trustError = ref('')
async function loadTrust() {
  trustError.value = ''
  try { trust.value = await api.get<TrustResponse>('/api/trust') } catch (e) { trustError.value = (e as Error).message }
}
onMounted(() => { if (props.use.steps.some((s) => s.action === 'trust')) loadTrust() })
</script>

<template>
  <UiPanel :title="title">
    <slot />
    <ol class="flex list-none flex-col gap-5">
      <li v-for="(s, i) in use.steps" :key="s.text" class="flex gap-3">
        <span class="grid size-6 shrink-0 place-items-center rounded-pill bg-paper text-micro font-semibold tabular-nums" aria-hidden="true">{{ i + 1 }}</span>
        <div class="flex min-w-0 flex-1 flex-col gap-2">
          <div>
            <p class="font-semibold">{{ s.text }}</p>
            <p v-if="s.note" class="mt-0.5 text-small text-fog">{{ s.note }}</p>
          </div>
          <UiButton v-if="s.action === 'download'" variant="primary" icon="download" :href="download" download class="self-start">Tải về (.zip)</UiButton>
          <OpenInPlacetFlow v-else-if="s.action === 'open'" :path="use.path" :label="use.open" :primary="!download" />
          <UiDisclosure v-else-if="s.action === 'trust'" summary="Xem hai dòng cần thêm">
            <div class="flex flex-col gap-2 text-small">
              <p>Thêm vào tệp <code class="font-mono">.env</code> của máy chủ PlacetFlow rồi khởi động lại. Nếu tệp đã có dòng cùng tên, nối giá trị mới vào sau dấu phẩy.</p>
              <template v-if="trust">
                <CopyLine :text="`PLUGIN_CATALOGS=${trust.url}`" label="Sao chép dòng PLUGIN_CATALOGS" />
                <CopyLine :text="`PLUGIN_TRUSTED_KEYS=${trust.keyId}:${trust.publicKey}`" label="Sao chép dòng PLUGIN_TRUSTED_KEYS" />
              </template>
              <p v-else-if="trustError" role="alert" class="text-red-deep">{{ trustError }} <UiButton variant="quiet" size="sm" @click="loadTrust">Thử lại</UiButton></p>
              <p v-else class="text-fog">Đang tải…</p>
              <p><a href="/tin-cay" class="text-blue underline">Vì sao cần hai dòng này?</a></p>
            </div>
          </UiDisclosure>
        </div>
      </li>
    </ol>
  </UiPanel>
</template>

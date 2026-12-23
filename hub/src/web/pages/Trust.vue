<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, onMounted } from 'vue'
import UiPageHeader from '@core-ui/UiPageHeader.vue'
import UiPanel from '@core-ui/UiPanel.vue'
import { api } from '../lib/api.ts'
import CopyLine from '../components/CopyLine.vue'
import PageState, { LOADING, OK, failed } from '../components/PageState.vue'
import type { TrustResponse } from '../../worker/types.ts'

const t = ref<TrustResponse | null>(null)
const at = ref(LOADING)
async function load() {
  at.value = LOADING
  try { t.value = await api.get<TrustResponse>('/api/trust'); at.value = OK } catch (e) { at.value = failed(e) }
}
onMounted(load)
</script>

<template>
  <div class="flex max-w-3xl flex-col gap-5">
    <UiPageHeader title="Kho này đáng tin tới đâu" description="Ai kiểm tra mẫu, kiểm tra những gì, và làm sao PlacetFlow biết tệp đúng là của kho." />

    <UiPanel title="Người kiểm duyệt xem gì">
      <ul class="flex list-disc flex-col gap-1.5 pl-5">
        <li>Mỗi mẫu được một người đọc trước khi hiện trên kho: nội dung, quyền mà mẫu xin và dữ liệu cá nhân bị bỏ sót.</li>
        <li>Người kiểm duyệt <b>không</b> đọc mã nguồn của tiện ích. Trước khi cài một tiện ích, hãy xem ai đăng và tiện ích gửi gì ra ngoài.</li>
        <li>Mẫu có vấn đề bị thu hồi. PlacetFlow tự tắt tiện ích bị thu hồi ở lần làm mới danh mục kế tiếp.</li>
      </ul>
    </UiPanel>

    <UiPanel title="Ba mức tin cậy trong PlacetFlow">
      <ul class="flex flex-col gap-1.5">
        <li><b>Chính thức</b>: do nhóm PlacetFlow phát hành.</li>
        <li><b>Đã kiểm</b>: nhóm PlacetFlow đã đọc mã nguồn.</li>
        <li><b>Cộng đồng</b>: mọi tiện ích của kho này.</li>
      </ul>
    </UiPanel>

    <UiPanel title="Cho PlacetFlow cài tiện ích từ kho này" description="Việc của người quản lý máy chủ, chỉ làm một lần. Mẫu quy trình và sổ thì không cần bước này.">
      <PageState :at="at" @retry="load" />
      <div v-if="t" class="flex flex-col gap-3">
        <p>Kho ký danh mục tiện ích bằng khóa riêng, khác khóa chính thức của PlacetFlow. PlacetFlow chỉ hiện danh mục khi bạn đã khai khóa này. Thêm hai dòng vào tệp <code class="font-mono">.env</code> của máy chủ rồi khởi động lại; dòng nào đã có thì nối giá trị mới vào sau dấu phẩy.</p>
        <CopyLine :text="`PLUGIN_CATALOGS=${t.url}`" label="Sao chép dòng PLUGIN_CATALOGS" />
        <CopyLine :text="`PLUGIN_TRUSTED_KEYS=${t.keyId}:${t.publicKey}`" label="Sao chép dòng PLUGIN_TRUSTED_KEYS" />
      </div>
    </UiPanel>

    <UiPanel title="Máy chủ không ra được internet">
      <p><a href="/catalog/bundle.json" download class="text-blue underline">Tải danh mục ngoại tuyến</a>, rồi mở phần tiện ích mở rộng của PlacetFlow, sang Danh mục và nhập tệp này.</p>
    </UiPanel>

    <UiPanel title="Ngừng tin kho này">
      <p>Xóa khóa của kho khỏi dòng <code class="font-mono">PLUGIN_TRUSTED_KEYS</code> rồi khởi động lại PlacetFlow. Tiện ích đã cài vẫn chạy; danh mục của kho không hiện nữa.</p>
    </UiPanel>
  </div>
</template>

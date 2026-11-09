<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Departmental Mattermost & Web Chat Assistant (@dxos + /slash commands) with 3-tier RBAC and live Audit Log. -->
<script setup>
import { ref, computed, onMounted } from 'vue'
import { api } from '../../core/api.js'
import { ago, dateTime } from '../../core/format.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiField from '../../ui/UiField.vue'
import UiSelect from '../../ui/UiSelect.vue'
import {
  BOT_TEXT,
  QUICK_SCENARIOS,
  engineLabel,
  engineTone,
  accessLabel,
  accessTone,
  tierLabel,
  parseAnswerLines,
  actionsForRecord,
} from './chat-bot.js'

defineProps({ busy: String })

const panelEl = ref(null)
const expanded = ref(location.hash.includes('chat=1'))
const channels = ref([])
const personas = ref([])
const selectedPersona = ref('tp.mkt')
const questionInput = ref('')
const sending = ref(false)
const filterUnit = ref('')
const filterStatus = ref('')
const stats = ref({
  total: 0,
  ruleEkgCount: 0,
  ruleEkgPct: 100,
  cacheCount: 0,
  blockedCount: 0,
  avgLatencyMs: 3,
  byUnit: [],
})
const logs = ref([])
const activeRecord = ref(null)

const currentPersona = computed(() =>
  personas.value.find((p) => p.username === selectedPersona.value) || personas.value[0] || null
)

const personaOptions = computed(() =>
  personas.value.map((p) => ({
    value: p.username,
    label: `${p.hoTen} · ${p.chucVu} (${p.tenDonVi})`,
  }))
)

const unitFilterOptions = computed(() => [
  { value: '', label: BOT_TEXT.allUnits },
  ...channels.value.map((c) => ({ value: c.maDv, label: c.tenDonVi })),
])

const statusFilterOptions = [
  { value: '', label: BOT_TEXT.allStatuses },
  { value: 'allowed', label: BOT_TEXT.statusAllowed },
  { value: 'blocked', label: BOT_TEXT.statusBlocked },
]

const allowedCount = computed(() => Math.max(0, (stats.value.total || 0) - (stats.value.blockedCount || 0)))

const filteredLogs = computed(() => {
  return logs.value.filter((row) => {
    if (filterUnit.value && row.ma_dv !== filterUnit.value) return false
    if (filterStatus.value === 'allowed' && row.access_status !== 'allowed') return false
    if (filterStatus.value === 'blocked' && row.access_status === 'allowed') return false
    return true
  })
})

const parsedActiveAnswer = computed(() =>
  parseAnswerLines(activeRecord.value?.answer || '')
)

const activeActions = computed(() =>
  activeRecord.value ? actionsForRecord(activeRecord.value) : []
)

function toDisplayRecord(r) {
  if (!r) return null
  return {
    id: r.id,
    at: r.created_at || r.at,
    username: r.username,
    hoTen: r.ho_ten || r.hoTen,
    maDv: r.ma_dv || r.maDv,
    tenDonVi: r.ten_don_vi || r.tenDonVi,
    chucVu: r.chuc_vu || r.chucVu,
    tier: r.tier,
    channel: r.channel,
    intent: r.intent,
    question: r.question,
    answer: r.answer,
    engine: r.engine,
    access_status: r.access_status || r.accessStatus,
    latencyMs: r.latency_ms ?? r.latencyMs ?? 3,
    citations: r.citations || [],
    actions: r.actions || [],
  }
}

async function loadState() {
  try {
    const res = await api('/chat-bot/state')
    channels.value = res.channels || []
    personas.value = res.personas || []
    stats.value = res.stats || stats.value
    logs.value = res.logs || []
    if (!activeRecord.value && logs.value.length) {
      activeRecord.value = toDisplayRecord(logs.value[0])
    }
  } catch {
    // Keep overview screen unaffected on transient error
  }
}

async function submitQuestion(text) {
  const q = String(text ?? questionInput.value).trim()
  if (!q || sending.value) return
  expanded.value = true
  sending.value = true
  try {
    const channel = currentPersona.value?.channel || 'phong-marketing'
    const res = await api('/chat-bot/ask', {
      method: 'POST',
      body: {
        asUser: selectedPersona.value,
        channel,
        question: q,
      },
    })
    questionInput.value = ''
    if (res?.log) {
      logs.value = [res.log, ...logs.value.filter((x) => x.id !== res.log.id)]
      activeRecord.value = toDisplayRecord({
        ...res.log,
        answer: res.reply?.answer || res.log.answer,
        actions: res.reply?.actions || res.log.actions || [],
        citations: res.reply?.citations || res.log.citations || [],
      })
    }
    if (res?.stats) stats.value = res.stats
  } finally {
    sending.value = false
  }
}

function selectLogRow(row) {
  activeRecord.value = toDisplayRecord(row)
}

function goAction(href) {
  if (href) location.hash = href
}

onMounted(() => {
  loadState()
  if (location.hash.includes('chat=1')) {
    expanded.value = true
    if (panelEl.value?.scrollIntoView) {
      setTimeout(() => panelEl.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
    }
  }
})
</script>

<template>
  <div ref="panelEl">
    <UiPanel :title="BOT_TEXT.panelTitle" :description="BOT_TEXT.panelSubtitle">
      <div class="flex flex-col gap-3">
        <!-- Compact Quick-Ask & Sync Bar (Always visible, takes minimal vertical space) -->
        <div class="flex flex-col gap-2.5 rounded-md border border-blue bg-blue-tint p-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2 text-micro">
              <span class="rounded-input bg-blue px-2 py-0.5 font-mono text-label font-bold text-canvas shrink-0">@dxos</span>
              <span class="rounded-pill border border-ash bg-canvas px-2.5 py-0.5 font-semibold text-charcoal">
                Tổng lượt hỏi: {{ stats.total }}
              </span>
              <span class="rounded-pill border border-ash bg-green-tint px-2.5 py-0.5 font-semibold text-green">
                Hợp lệ: {{ allowedCount }}
              </span>
              <span class="rounded-pill border border-ash bg-amber-tint px-2.5 py-0.5 font-semibold text-amber">
                Đã chặn vượt quyền: {{ stats.blockedCount }}
              </span>
              <span class="text-slate">· Đồng bộ 2 chiều với Mattermost &amp; Database</span>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <a
                href="/chat"
                target="_blank"
                rel="noopener"
                class="inline-flex items-center gap-1 rounded-input border border-smoke bg-canvas px-2.5 py-1 text-micro font-bold text-blue-deep shadow-press-neutral transition hover:border-blue hover:bg-blue hover:text-canvas"
              >
                <span>{{ BOT_TEXT.openMattermost }}</span>
              </a>
              <UiButton size="sm" variant="secondary" @click="expanded = !expanded">
                {{ expanded ? 'Thu gọn bảng @dxos ▲' : 'Mở Nhật ký & Test phân quyền ▼' }}
              </UiButton>
            </div>
          </div>

          <!-- 1-Line Quick Ask Input right in the compact bar -->
          <form class="flex flex-wrap items-center gap-2" @submit.prevent="submitQuestion()">
            <input
              v-model="questionInput"
              type="text"
              :placeholder="BOT_TEXT.inputPlaceholder"
              aria-label="Câu hỏi gửi trợ lý @dxos"
              class="min-w-48 flex-1 rounded-input border border-smoke bg-canvas px-3 py-1.5 text-small text-charcoal focus:border-blue focus:outline-none"
            />
            <UiButton type="submit" size="sm" variant="primary" :disabled="sending || !questionInput.trim()">
              {{ sending ? BOT_TEXT.sendingBtn : 'Hỏi ngay (Đồng bộ Mattermost)' }}
            </UiButton>
          </form>
        </div>

        <!-- Expanded Workspace: 3-Step Guide + Left Interactive Tester + Right Audit Log -->
        <template v-if="expanded">
          <div class="grid gap-3 sm:grid-cols-3">
            <div class="rounded-md border border-ash bg-paper-soft p-2.5">
              <p class="font-display text-small font-bold text-blue-deep">{{ BOT_TEXT.step1Title }}</p>
              <p class="mt-0.5 text-micro text-slate">{{ BOT_TEXT.step1Desc }}</p>
            </div>
            <div class="rounded-md border border-ash bg-paper-soft p-2.5">
              <p class="font-display text-small font-bold text-charcoal">{{ BOT_TEXT.step2Title }}</p>
              <p class="mt-0.5 text-micro text-slate">{{ BOT_TEXT.step2Desc }}</p>
            </div>
            <div class="rounded-md border border-ash bg-paper-soft p-2.5">
              <p class="font-display text-small font-bold text-green">{{ BOT_TEXT.step3Title }}</p>
              <p class="mt-0.5 text-micro text-slate">{{ BOT_TEXT.step3Desc }}</p>
            </div>
          </div>

          <div class="grid gap-4 lg:grid-cols-12">
            <!-- Left Column: Ask @dxos & Inspect Answer -->
            <div class="flex min-w-0 flex-col gap-3 rounded-md border border-smoke bg-canvas p-4 lg:col-span-7">
              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-2.5">
                <h3 class="font-display text-body font-bold text-charcoal">{{ BOT_TEXT.leftTitle }}</h3>
                <UiBadge v-if="currentPersona" tone="current">
                  {{ tierLabel(currentPersona.tier) }} · #{{ currentPersona.channel }}
                </UiBadge>
              </div>

              <!-- Single Persona Picker -->
              <UiField id="bot-persona-select" :label="BOT_TEXT.selectPersona">
                <UiSelect
                  id="bot-persona-select"
                  v-model="selectedPersona"
                  :options="personaOptions"
                />
              </UiField>

              <!-- 5 Clean Scenario Buttons -->
              <div class="flex flex-col gap-1.5">
                <p class="text-micro font-semibold text-fog">{{ BOT_TEXT.scenarioLabel }}</p>
                <div class="flex flex-wrap gap-1.5">
                  <button
                    v-for="sc in QUICK_SCENARIOS"
                    :key="sc.id"
                    type="button"
                    class="inline-flex items-center gap-1.5 rounded-input border border-smoke bg-paper px-2.5 py-1.5 text-micro font-semibold text-charcoal transition hover:border-blue hover:bg-blue-tint hover:text-blue-deep"
                    :disabled="sending"
                    @click="submitQuestion(sc.question)"
                  >
                    <span>{{ sc.title }}</span>
                    <span class="rounded-pill border border-ash bg-canvas px-1.5 py-0.5 text-label text-fog">{{ sc.scope }}</span>
                  </button>
                </div>
              </div>

              <!-- Focused Answer Card (Cleanly Formatted, No Raw Markdown Asterisks) -->
              <div
                v-if="activeRecord"
                class="flex flex-col gap-2.5 rounded-md border p-3.5"
                :class="activeRecord.access_status === 'allowed' ? 'border-blue bg-paper-soft' : 'border-amber bg-amber-tint'"
              >
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-2">
                  <div class="flex flex-wrap items-center gap-1.5 text-small">
                    <span class="rounded-input bg-blue px-2 py-0.5 font-mono text-label font-bold text-canvas shrink-0">@dxos</span>
                    <span class="font-bold text-charcoal">{{ activeRecord.hoTen }}</span>
                    <span class="text-fog">({{ activeRecord.chucVu }} · {{ activeRecord.tenDonVi }})</span>
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <UiBadge :tone="engineTone(activeRecord.engine)">
                      {{ engineLabel(activeRecord.engine) }} · {{ activeRecord.latencyMs }}ms
                    </UiBadge>
                    <UiBadge :tone="accessTone(activeRecord.access_status)">
                      {{ accessLabel(activeRecord.access_status) }}
                    </UiBadge>
                  </div>
                </div>

                <!-- Question Asked -->
                <div class="rounded-input border border-ash bg-canvas px-3 py-1.5">
                  <span class="text-micro font-semibold text-fog">Câu hỏi: </span>
                  <span class="font-mono text-small font-bold text-blue-deep">{{ activeRecord.question }}</span>
                </div>

                <!-- Clean Formatted Answer -->
                <div class="flex flex-col gap-1.5 text-small text-charcoal">
                  <p class="font-semibold text-charcoal">{{ parsedActiveAnswer.headline }}</p>
                  <ul v-if="parsedActiveAnswer.bullets.length" class="flex list-disc flex-col gap-1 pl-5 text-small text-slate">
                    <li v-for="(line, idx) in parsedActiveAnswer.bullets" :key="idx">{{ line }}</li>
                  </ul>
                </div>

                <!-- Citations & Working Navigation Buttons -->
                <div class="mt-1 flex flex-wrap items-center justify-between gap-2 border-t border-ash pt-2.5">
                  <div class="flex flex-wrap gap-1.5">
                    <span
                      v-for="(cite, ci) in activeRecord.citations"
                      :key="ci"
                      class="rounded-input border border-ash bg-canvas px-2 py-0.5 text-label text-fog"
                    >
                      Căn cứ: {{ cite }}
                    </span>
                  </div>
                  <div v-if="activeActions.length" class="flex flex-wrap gap-2">
                    <UiButton
                      v-for="(act, ai) in activeActions"
                      :key="ai"
                      size="sm"
                      variant="primary"
                      @click="goAction(act.href)"
                    >
                      {{ act.label }} →
                    </UiButton>
                  </div>
                </div>
              </div>
            </div>

            <!-- Right Column: Departmental Audit Log -->
            <div class="flex min-w-0 flex-col gap-3 rounded-md border border-smoke bg-canvas p-4 lg:col-span-5">
              <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-2.5">
                <h3 class="font-display text-body font-bold text-charcoal">{{ BOT_TEXT.rightTitle }}</h3>
                <span class="rounded-pill border border-ash bg-paper-soft px-2 py-0.5 text-micro font-semibold text-charcoal">
                  {{ filteredLogs.length }} bản ghi
                </span>
              </div>

              <!-- Filters -->
              <div class="grid gap-2 sm:grid-cols-2">
                <UiField id="audit-unit-filter" :label="BOT_TEXT.filterUnitLabel">
                  <UiSelect id="audit-unit-filter" v-model="filterUnit" :options="unitFilterOptions" />
                </UiField>
                <UiField id="audit-status-filter" :label="BOT_TEXT.filterStatusLabel">
                  <UiSelect id="audit-status-filter" v-model="filterStatus" :options="statusFilterOptions" />
                </UiField>
              </div>

              <p class="text-micro text-fog">Bấm vào một dòng bất kỳ để xem chi tiết câu trả lời của `@dxos` ở khung bên trái:</p>

              <!-- Audit Log List -->
              <div class="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
                <button
                  v-for="row in filteredLogs"
                  :key="row.id"
                  type="button"
                  class="flex flex-col gap-1.5 rounded-md border p-2.5 text-left text-small transition hover:border-blue"
                  :class="[
                    row.access_status === 'allowed' ? 'border-ash bg-paper-soft' : 'border-amber bg-amber-tint',
                    activeRecord?.id === row.id ? 'ring-2 ring-blue' : '',
                  ]"
                  @click="selectLogRow(row)"
                >
                  <div class="flex flex-wrap items-center justify-between gap-1.5">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="font-bold text-charcoal">{{ row.ho_ten }}</span>
                      <span class="rounded-input border border-ash bg-canvas px-1.5 py-0.5 text-label font-semibold text-slate">
                        {{ row.ten_don_vi }} · {{ row.chuc_vu }}
                      </span>
                    </div>
                    <UiBadge :tone="accessTone(row.access_status)">{{ accessLabel(row.access_status) }}</UiBadge>
                  </div>

                  <p class="font-mono text-micro font-semibold text-blue-deep">{{ row.question }}</p>

                  <div class="flex flex-wrap items-center justify-between gap-1.5 text-micro text-fog">
                    <span>Kênh #{{ row.channel }} · {{ engineLabel(row.engine) }} ({{ row.latency_ms }}ms)</span>
                    <time :datetime="row.created_at" :title="dateTime(row.created_at)">{{ ago(row.created_at) }}</time>
                  </div>
                </button>

                <p v-if="!filteredLogs.length" class="py-8 text-center text-small text-fog">
                  {{ BOT_TEXT.emptyAudit }}
                </p>
              </div>
            </div>
          </div>
        </template>
      </div>
    </UiPanel>
  </div>
</template>

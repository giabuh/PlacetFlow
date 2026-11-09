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
  QUICK_PROMPTS,
  engineLabel,
  engineTone,
  accessLabel,
  accessTone,
  tierLabel,
} from './chat-bot.js'

defineProps({ busy: String })

const channels = ref([])
const personas = ref([])
const selectedPersona = ref('nv.mkt')
const selectedChannel = ref('phong-marketing')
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
const feed = ref([])

const currentPersona = computed(() =>
  personas.value.find((p) => p.username === selectedPersona.value) || personas.value[0] || null
)

const personaOptions = computed(() =>
  personas.value.map((p) => ({
    value: p.username,
    label: `${p.hoTen} · ${p.chucVu} (${p.tenDonVi})`,
  }))
)

const channelOptions = computed(() =>
  channels.value.map((c) => ({
    value: c.id,
    label: `${c.label} · ${c.tenDonVi}`,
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

const filteredLogs = computed(() => {
  return logs.value.filter((row) => {
    if (filterUnit.value && row.ma_dv !== filterUnit.value) return false
    if (filterStatus.value === 'allowed' && row.access_status !== 'allowed') return false
    if (filterStatus.value === 'blocked' && row.access_status === 'allowed') return false
    return true
  })
})

function onPersonaChange(username) {
  selectedPersona.value = username
  const found = personas.value.find((p) => p.username === username)
  if (found?.channel) selectedChannel.value = found.channel
}

async function loadState() {
  try {
    const res = await api('/chat-bot/state')
    channels.value = res.channels || []
    personas.value = res.personas || []
    stats.value = res.stats || stats.value
    logs.value = res.logs || []
    if (res.viewer?.username && personas.value.some((p) => p.username === res.viewer.username)) {
      selectedPersona.value = res.viewer.username
      selectedChannel.value = res.viewer.channel || selectedChannel.value
    }
    if (!feed.value.length && logs.value.length) {
      feed.value = logs.value.slice(0, 4).reverse().map((r) => ({
        id: r.id,
        at: r.created_at,
        username: r.username,
        hoTen: r.ho_ten,
        tenDonVi: r.ten_don_vi,
        chucVu: r.chuc_vu,
        tier: r.tier,
        channel: r.channel,
        question: r.question,
        answer: r.answer,
        engine: r.engine,
        accessStatus: r.access_status,
        latencyMs: r.latency_ms,
        citations: r.citations || [],
        actions: r.actions || [],
      }))
    }
  } catch {
    // Ignore transient load error so overview page remains unaffected
  }
}

async function submitQuestion(text) {
  const q = String(text ?? questionInput.value).trim()
  if (!q || sending.value) return
  sending.value = true
  try {
    const res = await api('/chat-bot/ask', {
      method: 'POST',
      body: {
        asUser: selectedPersona.value,
        channel: selectedChannel.value,
        question: q,
      },
    })
    questionInput.value = ''
    if (res?.log) {
      logs.value = [res.log, ...logs.value.filter((x) => x.id !== res.log.id)]
      feed.value.push({
        id: res.log.id,
        at: res.log.created_at,
        username: res.log.username,
        hoTen: res.log.ho_ten,
        tenDonVi: res.log.ten_don_vi,
        chucVu: res.log.chuc_vu,
        tier: res.log.tier || res.reply?.actor?.tier,
        channel: res.log.channel,
        question: res.log.question,
        answer: res.reply?.answer || res.log.answer,
        engine: res.reply?.engine || res.log.engine,
        accessStatus: res.reply?.accessStatus || res.log.access_status,
        latencyMs: res.reply?.latencyMs ?? res.log.latency_ms,
        citations: res.reply?.citations || res.log.citations || [],
        actions: res.reply?.actions || res.log.actions || [],
      })
      if (feed.value.length > 8) feed.value = feed.value.slice(-8)
    }
    if (res?.stats) stats.value = res.stats
  } finally {
    sending.value = false
  }
}

function goAction(href) {
  if (href) location.hash = href
}

onMounted(loadState)
</script>

<template>
  <UiPanel :title="BOT_TEXT.panelTitle" :description="BOT_TEXT.panelSubtitle">
    <div class="flex flex-col gap-4">
      <!-- Architecture & Anti-Bottleneck Banner -->
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue bg-blue-tint px-3.5 py-2.5 text-small text-charcoal">
        <div class="flex items-center gap-2">
          <span class="rounded-input bg-blue px-2 py-0.5 font-mono text-label font-bold text-canvas">@dxos</span>
          <span class="font-medium">{{ BOT_TEXT.architectureNote }}</span>
        </div>
      </div>

      <!-- 4 KPI Strip -->
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-md border border-ash bg-paper-soft p-3">
          <p class="text-micro font-semibold text-fog uppercase">{{ BOT_TEXT.kpiTotal }}</p>
          <p class="mt-1 font-display text-heading font-bold tabular-nums text-charcoal">{{ stats.total }}</p>
          <p class="mt-0.5 text-micro text-fog">Tốc độ phản hồi TB: <strong class="text-charcoal">{{ stats.avgLatencyMs }} ms</strong></p>
        </div>
        <div class="rounded-md border border-ash bg-paper-soft p-3">
          <p class="text-micro font-semibold text-fog uppercase">{{ BOT_TEXT.kpiRuleEkg }}</p>
          <p class="mt-1 font-display text-heading font-bold tabular-nums text-green">{{ stats.ruleEkgPct }}%</p>
          <p class="mt-0.5 text-micro text-fog">{{ BOT_TEXT.kpiRuleEkgNote }}</p>
        </div>
        <div class="rounded-md border border-ash bg-paper-soft p-3">
          <p class="text-micro font-semibold text-fog uppercase">{{ BOT_TEXT.kpiCache }}</p>
          <p class="mt-1 font-display text-heading font-bold tabular-nums text-blue-deep">{{ stats.cacheCount }}</p>
          <p class="mt-0.5 text-micro text-fog">Giảm tải tức thời khi hỏi trùng (&lt; 2 ms)</p>
        </div>
        <div class="rounded-md border border-ash bg-paper-soft p-3">
          <p class="text-micro font-semibold text-fog uppercase">{{ BOT_TEXT.kpiBlocked }}</p>
          <p class="mt-1 font-display text-heading font-bold tabular-nums text-amber">{{ stats.blockedCount }}</p>
          <p class="mt-0.5 text-micro text-fog">{{ BOT_TEXT.kpiBlockedNote }}</p>
        </div>
      </div>

      <!-- 2-Column Workspace: Left = Mattermost Channel & Bot Simulator, Right = Department Audit Log -->
      <div class="grid gap-4 lg:grid-cols-12">
        <!-- Left Column: Mattermost Channel Chat -->
        <div class="flex min-w-0 flex-col gap-3 rounded-md border border-smoke bg-canvas p-3.5 lg:col-span-7">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-2.5">
            <div class="flex items-center gap-2">
              <span class="size-2.5 rounded-full bg-green" aria-hidden="true"></span>
              <h3 class="font-display text-body font-bold text-charcoal">{{ BOT_TEXT.chatHeader }}</h3>
            </div>
            <UiBadge v-if="currentPersona" tone="current">
              {{ tierLabel(currentPersona.tier) }} · {{ currentPersona.tenDonVi }}
            </UiBadge>
          </div>

          <!-- Persona & Channel Selectors -->
          <div class="grid gap-2.5 sm:grid-cols-2">
            <UiField id="bot-persona-select" :label="BOT_TEXT.selectPersona">
              <UiSelect
                id="bot-persona-select"
                :model-value="selectedPersona"
                :options="personaOptions"
                @update:model-value="onPersonaChange"
              />
            </UiField>
            <UiField id="bot-channel-select" :label="BOT_TEXT.selectChannel">
              <UiSelect
                id="bot-channel-select"
                v-model="selectedChannel"
                :options="channelOptions"
              />
            </UiField>
          </div>

          <!-- Quick Slash & @dxos Chips -->
          <div class="flex flex-col gap-1.5">
            <p class="text-micro font-semibold text-fog">Bấm thử lệnh nhanh (Slash `/`) hoặc câu hỏi `@dxos`:</p>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="chip in QUICK_PROMPTS"
                :key="chip.id"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-pill border border-smoke bg-paper px-2.5 py-1 text-micro font-semibold text-charcoal transition hover:border-blue hover:bg-blue-tint hover:text-blue-deep"
                :disabled="sending"
                @click="submitQuestion(chip.question)"
              >
                <span class="font-mono font-bold text-blue-deep">{{ chip.label }}</span>
                <span class="rounded-pill bg-canvas px-1.5 py-0.5 text-label text-fog">{{ chip.badge }}</span>
              </button>
            </div>
          </div>

          <!-- Chat Thread Messages -->
          <div class="flex max-h-80 flex-col gap-3 overflow-y-auto rounded-md border border-ash bg-paper-soft p-3">
            <div
              v-for="msg in feed"
              :key="msg.id"
              class="flex flex-col gap-2 rounded-md border border-ash bg-canvas p-3 shadow-subtle"
            >
              <!-- User Question Row -->
              <div class="flex flex-wrap items-center justify-between gap-1.5 border-b border-dashed border-ash pb-1.5">
                <div class="flex flex-wrap items-center gap-1.5 text-micro">
                  <span class="font-bold text-charcoal">{{ msg.hoTen }}</span>
                  <span class="text-fog">({{ msg.chucVu }} · {{ msg.tenDonVi }})</span>
                  <span class="rounded-input bg-paper px-1.5 py-0.5 font-mono text-label text-slate">#{{ msg.channel }}</span>
                </div>
                <time :datetime="msg.at" :title="dateTime(msg.at)" class="text-micro text-fog">{{ ago(msg.at) }}</time>
              </div>
              <p class="font-mono text-small font-semibold text-blue-deep">{{ msg.question }}</p>

              <!-- @dxos Bot Reply -->
              <div class="rounded-md border border-ash bg-paper p-2.5">
                <div class="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="rounded-input bg-blue px-1.5 py-0.5 font-mono text-label font-bold text-canvas">@dxos</span>
                    <UiBadge :tone="engineTone(msg.engine)">{{ engineLabel(msg.engine) }} · {{ msg.latencyMs }}ms</UiBadge>
                    <UiBadge :tone="accessTone(msg.accessStatus)">{{ accessLabel(msg.accessStatus) }}</UiBadge>
                  </div>
                </div>
                <p class="whitespace-pre-line text-small text-charcoal">{{ msg.answer }}</p>

                <!-- Citations & Action Buttons -->
                <div v-if="msg.citations?.length || msg.actions?.length" class="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-ash pt-2">
                  <div class="flex flex-wrap gap-1.5">
                    <span
                      v-for="(cite, ci) in msg.citations"
                      :key="ci"
                      class="rounded-input border border-ash bg-canvas px-1.5 py-0.5 text-label text-fog"
                    >
                      📌 {{ cite }}
                    </span>
                  </div>
                  <div v-if="msg.actions?.length" class="flex flex-wrap gap-1.5">
                    <UiButton
                      v-for="(act, ai) in msg.actions"
                      :key="ai"
                      size="sm"
                      variant="secondary"
                      @click="goAction(act.href)"
                    >
                      {{ act.label }} →
                    </UiButton>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Input Bar -->
          <form class="flex flex-wrap items-center gap-2" @submit.prevent="submitQuestion()">
            <input
              v-model="questionInput"
              type="text"
              :placeholder="BOT_TEXT.inputPlaceholder"
              aria-label="Câu hỏi hoặc lệnh gửi trợ lý @dxos"
              class="min-w-48 flex-1 rounded-input border border-smoke bg-canvas px-3 py-2 text-small text-charcoal focus:border-blue focus:outline-none"
            />
            <UiButton type="submit" variant="primary" :disabled="sending || !questionInput.trim()">
              {{ sending ? BOT_TEXT.sendingBtn : BOT_TEXT.sendBtn }}
            </UiButton>
          </form>
        </div>

        <!-- Right Column: Departmental Audit Log -->
        <div class="flex min-w-0 flex-col gap-3 rounded-md border border-smoke bg-canvas p-3.5 lg:col-span-5">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-2.5">
            <h3 class="font-display text-body font-bold text-charcoal">{{ BOT_TEXT.auditHeader }}</h3>
            <span class="rounded-pill border border-ash bg-paper-soft px-2 py-0.5 font-mono text-label font-semibold text-slate">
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

          <!-- Audit Log List -->
          <div class="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
            <div
              v-for="row in filteredLogs"
              :key="row.id"
              class="flex flex-col gap-1.5 rounded-md border p-2.5 text-small"
              :class="row.access_status === 'allowed' ? 'border-ash bg-paper-soft' : 'border-amber bg-amber-tint'"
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
                <div class="flex flex-wrap items-center gap-1.5">
                  <span>#{{ row.channel }}</span>
                  <span>·</span>
                  <span>{{ engineLabel(row.engine) }} ({{ row.latency_ms }}ms)</span>
                </div>
                <time :datetime="row.created_at" :title="dateTime(row.created_at)">{{ ago(row.created_at) }}</time>
              </div>
            </div>

            <p v-if="!filteredLogs.length" class="py-8 text-center text-small text-fog">
              {{ BOT_TEXT.emptyAudit }}
            </p>
          </div>
        </div>
      </div>
    </div>
  </UiPanel>
</template>

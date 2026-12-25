// SPDX-License-Identifier: Apache-2.0
// What a step reads after the step itself: the impact of approving with similar cases, or the proposal behind a data confirmation. An
// answer for a step the person has left meanwhile is dropped.
import { onMounted, ref, watch } from 'vue'
import type { HoiDapSimilarResponse, TaskImpactResponse, TaskLienThongResponse } from '../../../../server/ekg/types.ts'
import { fetchImpact, fetchSimilar, fetchSummary } from '../ekg/impact.ts'
import { fetchProposal, isLienThong } from '../ekg/lien-thong.ts'
import type { CallApi } from '../workspace/live.ts'
import type { UnitRegisters } from '../../../../server/registers/routes.ts'
import type { SeenImpact } from './step-up.ts'

type TaskLike = { id: string; mode?: string; ownRequest?: boolean; expense?: boolean; processKey?: string | null; impact?: TaskImpactResponse | null }

export function useCaseData({ task, mode, given, callApi }: { task: () => TaskLike; mode: () => string; given: () => TaskImpactResponse | null | undefined; callApi: CallApi }) {
  const confirmation = () => isLienThong(task())
  const proposal = ref<TaskLienThongResponse | null>(null)
  const proposalError = ref('')
  const proposalLoading = ref(confirmation())
  async function loadProposal() {
    const { id } = task()
    proposal.value = null
    proposalError.value = ''
    proposalLoading.value = confirmation()
    if (!proposalLoading.value) return
    const found = await fetchProposal(callApi, { id })
    if (task().id !== id) return
    proposal.value = found.proposal as TaskLienThongResponse | null
    proposalError.value = found.error
    proposalLoading.value = false
  }

  const seeded = () => given() ?? task().impact ?? null
  const impact = ref<TaskImpactResponse | null>(seeded())
  const impactError = ref('')
  const impactLoading = ref(false)
  const similar = ref<HoiDapSimilarResponse | null>(null)
  async function loadImpact() {
    const { id, expense } = task()
    impact.value = seeded()
    similar.value = null
    impactError.value = ''
    impactLoading.value = !impact.value && !confirmation() && expense !== false && ['review', 'staff'].includes(mode())
    if (!impactLoading.value) return
    const found = await fetchImpact(callApi, { id, mode: mode(), expense })
    if (task().id !== id) return
    impact.value = found.impact as TaskImpactResponse | null
    impactError.value = found.error
    impactLoading.value = false
    if (!found.impact) return
    // The figures stand; only the sentence changes when a model has written it.
    const { dau, dangViet } = found.impact as TaskImpactResponse
    if (dangViet) fetchSummary(callApi, id, dau).then((summary) => { if (summary && impact.value?.dau === dau) impact.value.summary = summary })
    const near = await fetchSimilar(callApi, id)
    if (task().id === id) similar.value = near as HoiDapSimilarResponse | null
  }
  // The registers of the sender's unit that this person may open. Nothing when they cannot be read: the decision does not wait for them.
  const registers = ref<UnitRegisters | null>(null)
  async function loadRegisters() {
    const { id, ownRequest } = task()
    registers.value = null
    if (mode() !== 'review' || confirmation() || ownRequest) return
    const found = await callApi<UnitRegisters>(`/tasks/${encodeURIComponent(id)}/registers`).catch(() => null)
    if (task().id === id) registers.value = found?.registers?.length ? found : null
  }
  onMounted(() => { loadProposal(); loadImpact(); loadRegisters() })
  watch(() => task().id, () => { loadProposal(); loadRegisters() })
  watch(() => [task().id, given()], loadImpact)

  // What of the impact stands on the page as the decision is made, for the decision log: the figures by name (the review block draws them
  // as soon as they are here), or null when they were not here yet. Nothing for a step that has none. The server checks it against its own.
  const daXem = (): SeenImpact | undefined => (impact.value?.dau ? { tacDong: impact.value.dau } : impactLoading.value || impactError.value ? { tacDong: null } : undefined)

  return { proposal, proposalError, proposalLoading, impact, impactError, impactLoading, similar, registers, daXem }
}

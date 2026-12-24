// SPDX-License-Identifier: Apache-2.0
// A page hands the assistant panel a question ("Hỏi trợ lý" on a bulletin card): the assistant opens with it filled in,
// and the reader still presses "Hỏi" (gui: true sends it at once, for a hint the reader tapped). { text, at, gui? }: `at` makes the same
// question asked twice a new request.
import { ref } from 'vue'

export type AskedPrompt = { text?: string; at?: number; gui?: boolean }

// Whether the panel is on this page: without AI and data to ask about there is none, and a button that opens it would do nothing.
export const assistantHere = ref(false)
export const asked = ref<AskedPrompt | null>(null)
export const askAssistant = (text: string, { gui = false }: { gui?: boolean } = {}): void => { asked.value = { text, at: Date.now(), ...(gui && { gui: true }) } }
// Opens the assistant on the page being viewed, with nothing typed ("Hỏi thêm về hồ sơ này").
export const openAssistant = (): void => { asked.value = { text: '', at: Date.now() } }

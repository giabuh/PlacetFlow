// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// A page hands the floating assistant a question ("Hỏi trợ lý" on a bulletin card): the assistant opens with it filled in,
// and the reader still presses "Hỏi" (gui: true sends it at once, for a hint the reader tapped). { text, at, gui? }: `at` makes the same
// question asked twice a new request.
import { ref } from 'vue'

export const asked = ref(null)
export const askAssistant = (text, { gui = false } = {}) => { asked.value = { text, at: Date.now(), ...(gui && { gui: true }) } }
// Opens the assistant on the page being viewed, with nothing typed ("Hỏi thêm về hồ sơ này").
export const openAssistant = () => { asked.value = { text: '', at: Date.now() } }

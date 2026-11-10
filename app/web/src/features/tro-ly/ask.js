// SPDX-License-Identifier: Apache-2.0
// A page hands the floating assistant a question ("Hỏi trợ lý" on a bulletin card): the assistant opens with it filled in,
// and the reader still presses "Hỏi". { text, at }: `at` makes the same question asked twice a new request.
import { ref } from 'vue'

export const asked = ref(null)
export const askAssistant = (text) => { asked.value = { text, at: Date.now() } }
// Opens the assistant on the page being viewed, with nothing typed ("Hỏi thêm về hồ sơ này").
export const openAssistant = () => { asked.value = { text: '', at: Date.now() } }

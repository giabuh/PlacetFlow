// SPDX-License-Identifier: Apache-2.0
// The renderer of each block without children. A type that is not here draws nothing.
import type { Component } from 'vue'
import ButtonBlock from './ButtonBlock.vue'
import ChartBlock from './ChartBlock.vue'
import DividerBlock from './DividerBlock.vue'
import FormBlock from './FormBlock.vue'
import HeadingBlock from './HeadingBlock.vue'
import HistoryBlock from './HistoryBlock.vue'
import LinksBlock from './LinksBlock.vue'
import RecordsBlock from './RecordsBlock.vue'
import RegisterBlock from './RegisterBlock.vue'
import StatsBlock from './StatsBlock.vue'
import SummaryBlock from './SummaryBlock.vue'
import TasksBlock from './TasksBlock.vue'
import TextBlock from './TextBlock.vue'

export const blocks: Record<string, Component> = {
  heading: HeadingBlock, text: TextBlock, divider: DividerBlock, button: ButtonBlock, links: LinksBlock, stats: StatsBlock, chart: ChartBlock,
  tasks: TasksBlock, records: RecordsBlock, register: RegisterBlock, form: FormBlock, summary: SummaryBlock, history: HistoryBlock,
}

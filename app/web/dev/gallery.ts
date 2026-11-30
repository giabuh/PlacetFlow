// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Development-only page listing the design tokens and the shared components (not part of the build).
import { createApp } from 'vue'
import '../src/fonts.ts'
import '../src/theme.css'
import Gallery from './Gallery.vue'

createApp(Gallery).mount('#app')

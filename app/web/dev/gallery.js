// SPDX-License-Identifier: Apache-2.0
// Development-only page listing the design tokens and the shared components (not part of the build).
import { createApp } from 'vue'
import '@fontsource-variable/inter'
import '../src/theme.css'
import Gallery from './Gallery.vue'

createApp(Gallery).mount('#app')

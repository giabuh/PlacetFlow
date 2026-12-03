<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { onMounted, onBeforeUnmount } from 'vue'
import './home/home.css'
import HeroSection from './home/HeroSection.vue'
import PipelineSection from './home/PipelineSection.vue'
import StorySection from './home/StorySection.vue'
import CapabilityBento from './home/CapabilityBento.vue'
import InstallSection from './home/InstallSection.vue'
import EcosystemSection from './home/EcosystemSection.vue'
import CloseSection from './home/CloseSection.vue'
import HomeFooter from './home/HomeFooter.vue'
import SectionDock from './home/SectionDock.vue'

onMounted(() => {
  document.documentElement.dataset.type = 'software'
})

onBeforeUnmount(() => {
  delete document.documentElement.dataset.type
})
</script>

<template>
  <div class="pf-home">
    <main id="pf-main">
      <HeroSection />
      <PipelineSection />
      <StorySection />
      <CapabilityBento />
      <InstallSection />
      <EcosystemSection />
      <CloseSection />
    </main>
    <HomeFooter />
    <SectionDock />
  </div>
</template>

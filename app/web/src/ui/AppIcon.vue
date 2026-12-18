<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Product & domain identity icons for the Tier 3 portal (Giao diện V3 Cobalt Slate). -->
<script setup lang="ts">
defineProps({ name: { type: String, default: 'app' } })
</script>

<template>
  <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="size-7">
    <template v-if="name === 'workspace'">
      <!-- PlacetFlow Isometric Ledger Cube -->
      <path d="M14 3L24 8.5V19.5L14 25L4 19.5V8.5L14 3Z" fill="currentColor" class="opacity-15" />
      <path d="M14 3L24 8.5L14 14L4 8.5L14 3Z" />
      <path d="M14 14V25" />
      <path d="M24 8.5V19.5L14 25L4 19.5V8.5" />
      <circle cx="14" cy="14" r="2.2" fill="currentColor" />
    </template>
    <template v-else-if="name === 'chat'">
      <!-- Mattermost / Internal Chat Identity Mark -->
      <circle cx="14" cy="14" r="10" fill="currentColor" class="opacity-12" />
      <path d="M14 4a10 10 0 1 0 6.8 17.3L24 22l-.8-3.5A9.96 9.96 0 0 0 24 14" />
      <path d="M18.5 5.5L13.5 14.5" stroke-width="2.2" />
      <circle cx="13.5" cy="14.5" r="2" fill="currentColor" />
    </template>
    <template v-else-if="name === 'account'">
      <!-- Keycloak / OIDC Shield & Key Identity Mark -->
      <path d="M14 3L23 6.8V13.8C23 19.2 19.2 23.3 14 25C8.8 23.3 5 19.2 5 13.8V6.8L14 3Z" fill="currentColor" class="opacity-12" />
      <path d="M14 3L23 6.8V13.8C23 19.2 19.2 23.3 14 25C8.8 23.3 5 19.2 5 13.8V6.8L14 3Z" />
      <circle cx="14" cy="12" r="2.5" />
      <path d="M14 14.5V19.5M14 17.5H16.5" />
    </template>
    <template v-else-if="name === 'ekg'">
      <!-- Enterprise Knowledge Graph (EKG) Network Mark -->
      <circle cx="7" cy="8" r="3" fill="currentColor" class="opacity-15" />
      <circle cx="21" cy="8" r="3" fill="currentColor" class="opacity-15" />
      <circle cx="14" cy="20" r="3.5" fill="currentColor" class="opacity-15" />
      <path d="M9.8 8.5L18.2 8.5M8.5 10.6L12.3 17.2M19.5 10.6L15.7 17.2" />
      <circle cx="7" cy="8" r="3" />
      <circle cx="21" cy="8" r="3" />
      <circle cx="14" cy="20" r="3.5" />
    </template>
    <template v-else-if="name === 'workflow'">
      <!-- BPMN 2.0 / DMN Process Canvas Mark -->
      <rect x="4" y="5" width="7" height="6" rx="1.5" fill="currentColor" class="opacity-15" />
      <rect x="17" y="17" width="7" height="6" rx="1.5" fill="currentColor" class="opacity-15" />
      <rect x="4" y="5" width="7" height="6" rx="1.5" />
      <rect x="17" y="17" width="7" height="6" rx="1.5" />
      <path d="M11 8H16C17.7 8 19 9.3 19 11V17" />
      <path d="M16.5 14.5L19 17L21.5 14.5" />
    </template>
    <template v-else-if="name === 'ledger'">
      <!-- SHA-256 Decision Blackbox & QR Verification Mark -->
      <path d="M14 3L23 6.8V13.8C23 19.2 19.2 23.3 14 25C8.8 23.3 5 19.2 5 13.8V6.8L14 3Z" fill="currentColor" class="opacity-12" />
      <path d="M14 3L23 6.8V13.8C23 19.2 19.2 23.3 14 25C8.8 23.3 5 19.2 5 13.8V6.8L14 3Z" />
      <path d="M10 14L12.8 16.8L18.5 11" stroke-width="2.2" />
    </template>
    <template v-else-if="name === 'growth'">
      <!-- PlacetGrowth AI Sparkles & Growth Signal Mark -->
      <path d="M14 4L16.2 10.8L23 13L16.2 15.2L14 22L11.8 15.2L5 13L11.8 10.8L14 4Z" fill="currentColor" class="opacity-15" />
      <path d="M14 4L16.2 10.8L23 13L16.2 15.2L14 22L11.8 15.2L5 13L11.8 10.8L14 4Z" />
      <path d="M21 5.5V8.5M19.5 7H22.5" />
    </template>
    <template v-else>
      <rect width="20" height="20" x="4" y="4" rx="3" fill="currentColor" class="opacity-12" />
      <rect width="20" height="20" x="4" y="4" rx="3" />
      <path d="M4 11h20" />
      <path d="M11 11v13" />
    </template>
  </svg>
</template>

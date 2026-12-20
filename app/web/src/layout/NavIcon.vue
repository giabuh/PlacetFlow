<!-- SPDX-License-Identifier: Apache-2.0 AND ISC -->
<!-- SPDX-FileCopyrightText: Lucide Contributors (icon data, https://lucide.dev) -->
<!-- Sidebar nav icons: element data copied from Lucide (ISC license), keyed by Lucide name. An unknown name shows a plain square. -->
<script lang="ts">
type IconElement = [string, Record<string, string>]
const SQUARE: IconElement[] = [['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2' }]]
const ICONS: Record<string, IconElement[]> = {
  'layout-dashboard': [["rect", {"width":"7","height":"9","x":"3","y":"3","rx":"1"}], ["rect", {"width":"7","height":"5","x":"14","y":"3","rx":"1"}], ["rect", {"width":"7","height":"9","x":"14","y":"12","rx":"1"}], ["rect", {"width":"7","height":"5","x":"3","y":"16","rx":"1"}]],
  'puzzle': [["path", {"d":"M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"}]],
  'megaphone': [["path", {"d":"m3 11 18-5v12L3 14v-3z"}], ["path", {"d":"M11.6 16.8a3 3 0 1 1-5.8-1.6"}]],
  'messages-square': [["path", {"d":"M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"}], ["path", {"d":"M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"}]],
  'sparkles': [["path", {"d":"M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"}], ["path", {"d":"M20 3v4"}], ["path", {"d":"M22 5h-4"}], ["path", {"d":"M4 17v2"}], ["path", {"d":"M5 18H3"}]],
  'inbox': [["polyline", {"points":"22 12 16 12 14 15 10 15 8 12 2 12"}], ["path", {"d":"M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"}]],
  'library-big': [["rect", {"width":"8","height":"18","x":"3","y":"3","rx":"1"}], ["path", {"d":"M7 3v18"}], ["path", {"d":"M20.4 18.9c.2.5-.1 1.1-.6 1.3l-1.9.7c-.5.2-1.1-.1-1.3-.6L11.1 5.1c-.2-.5.1-1.1.6-1.3l1.9-.7c.5-.2 1.1.1 1.3.6Z"}]],
  'file-text': [["path", {"d":"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"}], ["path", {"d":"M14 2v4a2 2 0 0 0 2 2h4"}], ["path", {"d":"M10 9H8"}], ["path", {"d":"M16 13H8"}], ["path", {"d":"M16 17H8"}]],
  'file-check-2': [["path", {"d":"M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4"}], ["path", {"d":"M14 2v4a2 2 0 0 0 2 2h4"}], ["path", {"d":"m3 15 2 2 4-4"}]],
  'workflow': [["rect", {"width":"8","height":"8","x":"3","y":"3","rx":"2"}], ["path", {"d":"M7 11v4a2 2 0 0 0 2 2h4"}], ["rect", {"width":"8","height":"8","x":"13","y":"13","rx":"2"}]],
  'activity': [["path", {"d":"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"}]],
  'chart-column': [["path", {"d":"M3 3v16a2 2 0 0 0 2 2h16"}], ["path", {"d":"M18 17V9"}], ["path", {"d":"M13 17V5"}], ["path", {"d":"M8 17v-3"}]],
  'settings-2': [["path", {"d":"M20 7h-9"}], ["path", {"d":"M14 17H5"}], ["circle", {"cx":"17","cy":"17","r":"3"}], ["circle", {"cx":"7","cy":"7","r":"3"}]],
  'user-cog': [["circle", {"cx":"18","cy":"15","r":"3"}], ["circle", {"cx":"9","cy":"7","r":"4"}], ["path", {"d":"M10 15H6a4 4 0 0 0-4 4v2"}], ["path", {"d":"m21.7 16.4-.9-.3"}], ["path", {"d":"m15.2 13.9-.9-.3"}], ["path", {"d":"m16.6 18.7.3-.9"}], ["path", {"d":"m19.1 12.2.3-.9"}], ["path", {"d":"m19.6 18.7-.4-1"}], ["path", {"d":"m16.8 12.3-.4-1"}], ["path", {"d":"m14.3 16.6 1-.4"}], ["path", {"d":"m20.7 13.8 1-.4"}]],
  'building-2': [["path", {"d":"M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"}], ["path", {"d":"M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"}], ["path", {"d":"M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"}], ["path", {"d":"M10 6h4"}], ["path", {"d":"M10 10h4"}], ["path", {"d":"M10 14h4"}], ["path", {"d":"M10 18h4"}]],
  'key-round': [["path", {"d":"M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"}], ["circle", {"cx":"16.5","cy":"7.5","r":".5","fill":"currentColor"}]],
  'network': [["rect", {"x":"16","y":"16","width":"6","height":"6","rx":"1"}], ["rect", {"x":"2","y":"16","width":"6","height":"6","rx":"1"}], ["rect", {"x":"9","y":"2","width":"6","height":"6","rx":"1"}], ["path", {"d":"M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"}], ["path", {"d":"M12 12V8"}]],
  'message-circle-question': [["path", {"d":"M7.9 20A9 9 0 1 0 4 16.1L2 22Z"}], ["path", {"d":"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"}], ["path", {"d":"M12 17h.01"}]],
  'lightbulb': [["path", {"d":"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"}], ["path", {"d":"M9 18h6"}], ["path", {"d":"M10 22h4"}]],
  'shield-check': [["path", {"d":"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"}], ["path", {"d":"m9 12 2 2 4-4"}]],
  'user-x': [["path", {"d":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"}], ["circle", {"cx":"9","cy":"7","r":"4"}], ["line", {"x1":"17","x2":"22","y1":"8","y2":"13"}], ["line", {"x1":"22","x2":"17","y1":"8","y2":"13"}]],
  'scroll-text': [["path", {"d":"M15 12h-5"}], ["path", {"d":"M15 8h-5"}], ["path", {"d":"M19 17V5a2 2 0 0 0-2-2H4"}], ["path", {"d":"M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"}]],
  'history': [["path", {"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}], ["path", {"d":"M3 3v5h5"}], ["path", {"d":"M12 7v5l4 2"}]],
  'waypoints': [["circle", {"cx":"12","cy":"4.5","r":"2.5"}], ["path", {"d":"m10.2 6.3-3.9 3.9"}], ["circle", {"cx":"4.5","cy":"12","r":"2.5"}], ["path", {"d":"M7 12h10"}], ["circle", {"cx":"19.5","cy":"12","r":"2.5"}], ["path", {"d":"m13.8 17.7 3.9-3.9"}], ["circle", {"cx":"12","cy":"19.5","r":"2.5"}]],
  'git-compare': [["circle", {"cx":"18","cy":"18","r":"3"}], ["circle", {"cx":"6","cy":"6","r":"3"}], ["path", {"d":"M13 6h3a2 2 0 0 1 2 2v7"}], ["path", {"d":"M11 18H8a2 2 0 0 1-2-2V9"}]],
  'heart-pulse': [["path", {"d":"M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"}], ["path", {"d":"M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"}]],
  'panel-left-close': [["rect", {"width":"18","height":"18","x":"3","y":"3","rx":"2"}], ["path", {"d":"M9 3v18"}], ["path", {"d":"m16 15-3-3 3-3"}]],
  'panel-left-open': [["rect", {"width":"18","height":"18","x":"3","y":"3","rx":"2"}], ["path", {"d":"M9 3v18"}], ["path", {"d":"m14 9 3 3-3 3"}]],
}
</script>

<script setup lang="ts">
defineProps({ name: String })
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="size-4.25">
    <component :is="tag" v-for="([tag, attrs], k) in ICONS[name as string] ?? SQUARE" :key="k" v-bind="attrs" />
  </svg>
</template>

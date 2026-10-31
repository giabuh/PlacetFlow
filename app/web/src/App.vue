<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { ref, computed, provide, onMounted } from 'vue'
import { kc, api } from './api.js'
import { RUN, RELOAD } from './run.js'
import { PAGES, navGroups, crumbOf } from './layout/nav.js'
import AppShell from './layout/AppShell.vue'
import NewRequest from './screens/NewRequest.vue'
import MyRequests from './screens/MyRequests.vue'
import Tasks from './screens/Tasks.vue'
import TaskDetail from './screens/TaskDetail.vue'
import Documents from './screens/Documents.vue'
import Insights from './screens/Insights.vue'
import Admin from './screens/Admin.vue'

const me = kc.tokenParsed
const roles = me.realm_access?.roles ?? []
const tab = ref('new')
const error = ref('')
const busy = ref('')
const reloads = ref(0)

const processes = ref([])
const requests = ref([])
const tasks = ref([])
const handled = ref([])
const insightProcesses = ref([])
const task = ref(null)

const groups = computed(() => navGroups({ roles, taskCount: tasks.value.length, hasInsights: insightProcesses.value.length > 0 }))
const page = computed(() => PAGES[tab.value])
const taskName = computed(() => (tab.value === 'tasks' ? task.value?.name : undefined))
const user = { name: me.name ?? me.preferred_username, username: me.preferred_username }

async function run(label, fn) {
  error.value = ''
  busy.value = label
  try {
    await fn()
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = ''
  }
}
provide(RUN, run)
provide(RELOAD, reloads)

const refresh = () => run('Đang tải…', async () => {
  ;[processes.value, requests.value, tasks.value, handled.value, insightProcesses.value] = await Promise.all([
    api('/processes'), api('/requests'), api('/tasks'), api('/handled'), api('/insights/processes')])
})

// "Làm mới" also reloads the data a screen loads by itself (documents, insights, process list).
async function reloadAll() {
  await refresh()
  reloads.value++
}

function go(id) {
  tab.value = id
  task.value = null
}

const openTask = (id) => run('Đang mở…', async () => {
  task.value = await api(`/tasks/${id}`)
  tab.value = 'tasks'
})

async function afterTask() {
  task.value = null
  await refresh()
}

async function afterSubmit() {
  tab.value = 'mine'
  await refresh()
}

onMounted(refresh)
</script>

<template>
  <AppShell :groups="groups" :current="tab" :title="taskName ?? page.title" :heading="page.title" :desc="page.desc"
    :crumb="crumbOf(tab, taskName)" :busy="busy" :user="user" :can-start="processes.length > 0" :error="error"
    @navigate="go" @refresh="reloadAll" @create="go('new')" @logout="kc.logout()">
    <NewRequest v-if="tab === 'new'" :processes="processes" :busy="busy" @submitted="afterSubmit" />
    <MyRequests v-if="tab === 'mine'" :requests="requests" :busy="busy" @open-task="openTask" @go-docs="go('docs')" />
    <Tasks v-if="tab === 'tasks' && !task" :tasks="tasks" :handled="handled" :busy="busy" @open-task="openTask" @changed="refresh" />
    <TaskDetail v-if="tab === 'tasks' && task" :task="task" :busy="busy" @back="task = null" @done="afterTask" />
    <Documents v-if="tab === 'docs'" :busy="busy" />
    <Insights v-if="tab === 'insights'" :processes="insightProcesses" :busy="busy" @open-task="openTask" />
    <Admin v-if="tab === 'admin'" :busy="busy" />
  </AppShell>
</template>

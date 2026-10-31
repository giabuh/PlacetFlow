<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { ref, provide, onMounted } from 'vue'
import { kc, api } from './api.js'
import { RUN, RELOAD } from './run.js'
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
  <header class="masthead">
    <div>
      <p class="kicker">DX-OS Open-Core · Không gian Quy trình số</p>
      <h1>Trình duyệt số</h1>
    </div>
    <div class="who">
      <span>{{ me.name }} <small>({{ me.preferred_username }})</small></span>
      <button class="link" @click="kc.logout()">Đăng xuất</button>
    </div>
  </header>

  <nav class="tabs" aria-label="Chức năng">
    <button :aria-current="tab === 'new'" @click="go('new')">Tạo đề nghị</button>
    <button :aria-current="tab === 'mine'" @click="go('mine')">Đề nghị của tôi</button>
    <button :aria-current="tab === 'tasks'" @click="tab = 'tasks'">
      Việc cần xử lý <span v-if="tasks.length" class="badge">{{ tasks.length }}</span>
    </button>
    <button :aria-current="tab === 'docs'" @click="go('docs')">Văn bản</button>
    <button v-if="insightProcesses.length" :aria-current="tab === 'insights'" :disabled="!!busy" @click="go('insights')">Vướng mắc</button>
    <button v-if="roles.includes('quan-tri-quy-trinh')" :aria-current="tab === 'admin'" @click="go('admin')">Quản lý quy trình</button>
    <button class="link refresh" :disabled="!!busy" @click="reloadAll">Làm mới</button>
  </nav>

  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-if="busy" class="status" role="status">{{ busy }}</p>

  <main>
    <NewRequest v-if="tab === 'new'" :processes="processes" :busy="busy" @submitted="afterSubmit" />
    <MyRequests v-if="tab === 'mine'" :requests="requests" :busy="busy" @open-task="openTask" @go-docs="go('docs')" />
    <Tasks v-if="tab === 'tasks' && !task" :tasks="tasks" :handled="handled" :busy="busy" @open-task="openTask" @changed="refresh" />
    <TaskDetail v-if="tab === 'tasks' && task" :task="task" :busy="busy" @back="task = null" @done="afterTask" />
    <Documents v-if="tab === 'docs'" :busy="busy" />
    <Insights v-if="tab === 'insights'" :processes="insightProcesses" :busy="busy" @open-task="openTask" />
    <Admin v-if="tab === 'admin'" :busy="busy" />
  </main>
</template>

<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { computed, ref, watch } from 'vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'
import { control, area } from '../../ui/classes.js'
import { t, T } from '../../terms.js'
import { stepProps } from './step-props.js'
import { setTop, startersMode, setOpenToAll, setStarterGroups, GUIDE_URL, errorAt } from './form-state.js'
import { roleChoices, defaultManager } from '../shared/managers.js'

const props = defineProps(stepProps)
const emit = defineEmits(['update', 'preview'])

const roles = computed(() => roleChoices(props.catalog.roles))
const noRole = computed(() => !props.spec.managers.length && !defaultManager(props.userRoles, props.catalog.roles))
// "Chỉ các nhóm sau" stays chosen while no group is ticked yet; the spec alone cannot say it.
const picked = ref(startersMode(props.spec))
watch(() => startersMode(props.spec), (mode) => { if (mode) picked.value = mode })
const mode = computed(() => startersMode(props.spec) ?? picked.value)

const patch = (change) => emit('update', setTop(props.spec, change))
const chooseAll = () => { picked.value = 'all'; emit('update', setOpenToAll(props.spec)) }
const chooseGroups = () => { picked.value = 'groups'; emit('update', setStarterGroups(props.spec, [])) }
const toggle = (list, code, on) => (on ? [...list.filter((c) => c !== code), code] : list.filter((c) => c !== code))
const toggleGroup = (code, on) => emit('update', setStarterGroups(props.spec, toggle(props.spec.starterGroups ?? [], code, on)))
const toggleManager = (code, on) => patch({ managers: toggle(props.spec.managers, code, on) })
const nameHint = computed(() => (props.creating && props.keyStatus === 'new' && props.spec.name.trim() ? 'Tên này dùng được.' : undefined))
</script>

<template>
  <UiPanel title="Thông tin chung">
    <div class="grid gap-4 md:grid-cols-2">
      <UiField id="d-name" :label="`Tên ${t('quyTrinh')}`" required wide :hint="nameHint" :error="errorAt(errors, 'name')" v-slot="{ attrs }">
        <input id="d-name" v-bind="attrs" :class="control" maxlength="100" :placeholder="`Ví dụ: ${T('deNghi')} mua sắm`" :value="spec.name"
          @input="patch({ name: $event.target.value })" @blur="emit('preview')" />
      </UiField>
      <UiField id="d-description" label="Mô tả" wide :error="errorAt(errors, 'description')" v-slot="{ attrs }">
        <textarea id="d-description" v-bind="attrs" :class="area" rows="3" maxlength="300" :value="spec.description"
          @input="patch({ description: $event.target.value })" />
      </UiField>
      <UiField id="d-department" :label="T('phongBan')" :error="errorAt(errors, 'department')" v-slot="{ attrs }">
        <input id="d-department" v-bind="attrs" :class="control" maxlength="80" placeholder="Ví dụ: Hành chính" :value="spec.department"
          @input="patch({ department: $event.target.value })" />
      </UiField>

      <fieldset class="flex min-w-0 flex-col gap-2 md:col-span-2">
        <legend class="mb-1.5 text-small font-medium">Ai được gửi</legend>
        <label class="flex items-center gap-2 text-body">
          <input type="radio" name="d-starters" value="all" :checked="mode === 'all'" @change="chooseAll" />
          Mọi người
        </label>
        <label class="flex items-center gap-2 text-body">
          <input type="radio" name="d-starters" value="groups" :checked="mode === 'groups'" @change="chooseGroups" />
          Chỉ các nhóm sau
        </label>
        <div v-if="mode === 'groups'" class="ml-6 grid gap-2 md:grid-cols-2">
          <label v-for="r in roles" :key="r.ma" class="flex items-center gap-2 text-body">
            <input type="checkbox" :value="r.ma" :checked="(spec.starterGroups ?? []).includes(r.ma)" @change="toggleGroup(r.ma, $event.target.checked)" />
            {{ r.ten }}
          </label>
        </div>
        <small v-if="errorAt(errors, 'starterGroups')" id="d-starters-error" role="alert" class="text-small text-red-deep">{{ errorAt(errors, 'starterGroups') }}</small>
      </fieldset>

      <fieldset class="flex min-w-0 flex-col gap-2 md:col-span-2">
        <legend class="mb-1.5 text-small font-medium">Nhóm quản lý</legend>
        <div class="grid gap-2 md:grid-cols-2">
          <label v-for="r in roles" :key="r.ma" class="flex items-center gap-2 text-body">
            <input type="checkbox" :value="r.ma" :checked="spec.managers.includes(r.ma)" @change="toggleManager(r.ma, $event.target.checked)" />
            {{ r.ten }}
          </label>
        </div>
        <small class="text-micro text-fog">{{ `Nhóm này được sửa ${t('quyTrinh')} về sau.` }}</small>
        <small v-if="errorAt(errors, 'managers')" id="d-managers-error" role="alert" class="text-small text-red-deep">{{ errorAt(errors, 'managers') }}</small>
        <UiAlert v-if="noRole" tone="error">
          {{ `Tài khoản của bạn cần thêm một vai trò của ${t('donVi')}.` }}
          <a :href="GUIDE_URL" target="_blank" rel="noopener" class="text-blue underline">Xem hướng dẫn</a>
        </UiAlert>
      </fieldset>
    </div>
  </UiPanel>
</template>

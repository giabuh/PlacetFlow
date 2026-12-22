// SPDX-License-Identifier: Apache-2.0
// The host supplies an authenticated request function scoped to its own user's session.
export async function mountPlacement(root, taskId, request) {
  const path = '/api/tasks/' + encodeURIComponent(taskId)
  root.replaceChildren()
  const status = document.createElement('p')
  status.setAttribute('role','status')
  status.textContent = 'Đang tải…'
  root.append(status)
  let task
  try { task = await request(path) }
  catch { status.textContent = 'Không mở được việc này.'; return }
  if (task.page?.step !== 'placement' || task.mode !== 'staff' || task.needsPasskey || task.ownRequest ||
      task.page.action !== 'task.complete') {
    status.textContent = 'Hãy mở việc này trong PlacetFlow.'
    return
  }
  const heading = document.createElement('h1')
  heading.textContent = task.page.heading
  const form = document.createElement('form')
  const labels = new Map(task.form.filter(f=>f.writable).map(f=>[f.id,f.name]))
  const order = matchMedia('(max-width: 639px)').matches && task.page.mobileOrder || task.page.order
  if (!labels.has('lop') || !labels.has('soBuoi') || labels.size !== 2) {
    status.textContent = 'Cần kiểm tra lại cấu hình trang.'
    return
  }
  for (const note of task.page.layout?.notes ?? []) {
    const p = document.createElement('p')
    p.textContent = note.text
    form.append(p)
  }
  for (const id of order) {
    if (!labels.has(id)) throw new Error('Unsupported field')
    const label = document.createElement('label')
    label.textContent = labels.get(id)
    const input = document.createElement('input')
    input.name = id
    input.required = true
    if (id === 'soBuoi') { input.type='number'; input.step='1' }
    label.append(input)
    form.append(label)
  }
  const submit = document.createElement('button')
  submit.textContent = task.page.button
  form.append(submit)
  status.textContent = ''
  root.prepend(heading,form)
  form.addEventListener('submit',async event => {
    event.preventDefault()
    if (submit.disabled) return
    submit.disabled = true
    const {lop,soBuoi} = Object.fromEntries(new FormData(form))
    try {
      const result = await request(path,{values:{lop,soBuoi}})
      if (!result.ok) throw new Error('Unconfirmed')
      form.remove()
      status.textContent = 'Đã xếp lớp.'
    } catch (error) {
      if (error.status === 400) {
        status.textContent = 'Kiểm tra tên lớp và số buổi.'
        submit.disabled = false
      } else status.textContent = 'Chưa xác nhận được kết quả. Mở lại việc để kiểm tra.'
    }
  })
}

// SPDX-License-Identifier: Apache-2.0
// Demo deployments only: a list of the sample accounts under the sign-in form; a click fills the username.
// The password is never put on the page (a public demo would hand out every account), the user types it.
// /public/to-chuc answers mau = null on a clean deployment, so nothing shows there.
// The lists match the realm files: app/test/login-demo-accounts.test.js checks them.
(function () {
  var ACCOUNTS = {
    'doanh-nghiep': [
      ['admin', 'Toàn quyền'],
      ['nv.mkt', 'Nhân viên Marketing'],
      ['tp.mkt', 'Trưởng phòng Marketing'],
      ['nv.kho', 'Nhân viên Kho'],
      ['tp.kho', 'Trưởng phòng Kho'],
      ['nv.mh', 'Nhân viên Mua hàng'],
      ['tp.mh', 'Trưởng phòng Mua hàng'],
      ['ketoan', 'Kế toán trưởng'],
      ['giamdoc', 'Giám đốc'],
      ['qt.quytrinh', 'Quản trị quy trình'],
      ['qt.hethong', 'Quản trị hệ thống']
    ],
    truong: [
      ['admin', 'Toàn quyền'],
      ['2280600001', 'Sinh viên'],
      ['2280600002', 'Sinh viên'],
      ['2280600003', 'Sinh viên'],
      ['gv.an', 'Giảng viên'],
      ['gv.binh', 'Giảng viên'],
      ['tbm.cntt', 'Trưởng bộ môn CNTT'],
      ['canbo.ctsv', 'Công tác sinh viên'],
      ['pdt.lan', 'Phòng Đào tạo'],
      ['nv.hcth', 'Nhân viên Hành chính'],
      ['tp.hcth', 'Trưởng phòng Hành chính'],
      ['nv.qtvt', 'Nhân viên Quản trị vật tư'],
      ['tp.qtvt', 'Trưởng phòng Quản trị vật tư'],
      ['bgd.hieutruong', 'Hiệu trưởng'],
      ['qt.quytrinh', 'Quản trị quy trình'],
      ['qt.daotao', 'Quản trị quy trình đào tạo'],
      ['qt.hethong', 'Quản trị hệ thống']
    ]
  }

  function show(list) {
    var form = document.getElementById('kc-form-login')
    var user = document.getElementById('username')
    var pass = document.getElementById('password')
    if (!form || !user) return
    var box = document.createElement('section')
    box.className = 'pf-demo-accounts'
    var head = document.createElement('p')
    head.className = 'pf-demo-accounts__title'
    head.textContent = 'Tài khoản thử (bấm để điền tên đăng nhập)'
    box.appendChild(head)
    var grid = document.createElement('div')
    grid.className = 'pf-demo-accounts__grid'
    list.forEach(function (a) {
      var b = document.createElement('button')
      b.type = 'button'
      b.className = 'pf-demo-accounts__item'
      var name = document.createElement('strong')
      name.textContent = a[0]
      var role = document.createElement('span')
      role.textContent = a[1]
      b.appendChild(name)
      b.appendChild(role)
      b.addEventListener('click', function () {
        user.value = a[0]
        user.dispatchEvent(new Event('input', { bubbles: true }))
        if (pass) pass.focus()
      })
      grid.appendChild(b)
    })
    box.appendChild(grid)
    form.parentNode.insertBefore(box, form.nextSibling)
  }

  function start() {
    if (!document.getElementById('kc-form-login')) return
    fetch('/public/to-chuc', { credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null })
      .then(function (org) { if (org && ACCOUNTS[org.mau]) show(ACCOUNTS[org.mau]) })
      .catch(function () {})
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()

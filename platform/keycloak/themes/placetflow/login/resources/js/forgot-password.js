// SPDX-License-Identifier: Apache-2.0
// Whom to ask about a forgotten password. Keycloak shows its own link once an administrator turned on resetting by e-mail; then this
// stays away.
(function () {
  function start() {
    var form = document.getElementById('kc-form-login')
    if (!form || !document.getElementById('password') || form.querySelector('a[href*="reset-credentials"]')) return
    var p = document.createElement('p')
    p.id = 'pf-forgot-password'
    p.textContent = 'Quên mật khẩu? Hãy nhờ người quản trị hệ thống đặt lại cho bạn.'
    form.appendChild(p)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()

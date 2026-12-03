// SPDX-License-Identifier: Apache-2.0
// On the AI-app consent page: a "not you?" link to sign out and switch account, built from the stock page (no template copy).
// shortcut: logout without id_token_hint lands on Keycloak's confirm page, so the user then restarts the connection in the AI app.
(function () {
  function start() {
    var cancel = document.getElementById('kc-cancel')
    var form = cancel && cancel.form
    if (!form || form.action.indexOf('/login-actions/consent') < 0) return
    var p = document.createElement('p')
    p.id = 'kc-oauth-switch'
    var a = document.createElement('a')
    a.href = form.action.split('/login-actions')[0] + '/protocol/openid-connect/logout'
    a.textContent = 'Không phải bạn? Đăng nhập tài khoản khác'
    var hint = document.createElement('small')
    hint.textContent = 'Sau khi đăng xuất, hãy bấm Kết nối lại trong ứng dụng AI của bạn.'
    p.appendChild(a)
    p.appendChild(document.createElement('br'))
    p.appendChild(hint)
    form.parentNode.insertBefore(p, form.nextSibling)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()

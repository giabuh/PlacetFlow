// SPDX-License-Identifier: Apache-2.0
// A way out for whoever came here without an account: the front page, where a paper is checked and the services for guests stand, and the
// number to call. Not when somebody signed in is asked for their password again.
(function () {
  function start() {
    var form = document.getElementById('kc-form-login')
    if (!form || !document.getElementById('username') || document.getElementById('kc-attempted-username')) return
    var p = document.createElement('p')
    p.id = 'pf-no-account'
    p.appendChild(document.createTextNode('Không có tài khoản? '))
    var home = document.createElement('a')
    home.href = '/'
    home.textContent = 'Về trang đầu'
    p.appendChild(home)
    p.appendChild(document.createTextNode(' để kiểm tra giấy tờ hoặc xem việc làm được mà không cần tài khoản.'))
    form.parentNode.insertBefore(p, form.nextSibling)
    window.pfOrg.then(function (org) { // js/frame.js
      if (!org || !org.phone) return
      var call = document.createElement('a')
      call.href = 'tel:' + org.phone.replace(/[^+0-9]/g, '')
      call.textContent = org.phone
      p.appendChild(document.createTextNode(' Cần hỏi thì gọi '))
      p.appendChild(call)
      p.appendChild(document.createTextNode('.'))
    })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()

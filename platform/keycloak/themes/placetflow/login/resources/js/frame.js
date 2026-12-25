// SPDX-License-Identifier: Apache-2.0
// The frame of the app's signed-out pages around every page of Keycloak: the organization's name above the card, which leads to the front
// page as the back link there does, and PlacetFlow below it.
// Loaded first: window.pfOrg is the answer of /public/to-chuc (null when there is none), for the scripts after it.
window.pfOrg = fetch('/public/to-chuc', { credentials: 'omit' })
  .then(function (r) { return r.ok ? r.json() : null })
  .catch(function () { return null })
;(function () {
  function start() {
    var main = document.querySelector('.pf-v5-c-login__main')
    if (!main) return
    var top = document.createElement('a')
    top.className = 'pf-frame-org'
    top.href = '/'
    top.title = 'Về trang đầu'
    main.parentNode.insertBefore(top, main)
    var foot = document.createElement('p')
    foot.className = 'pf-frame-foot'
    foot.textContent = 'Chạy bằng PlacetFlow'
    main.parentNode.insertBefore(foot, main.nextSibling)
    window.pfOrg.then(function (org) {
      var name = (org && org.orgName) || ''
      var mark = document.createElement('span')
      mark.className = name ? 'pf-frame-mark' : 'pf-frame-mark pf-frame-mark--logo'
      mark.setAttribute('aria-hidden', 'true')
      mark.textContent = name ? Array.from(name)[0].toLocaleUpperCase('vi') : ''
      var text = document.createElement('p')
      text.textContent = name || 'PlacetFlow'
      top.appendChild(mark)
      top.appendChild(text)
      if (name) document.title += ' · ' + name
    })
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start)
  else start()
})()

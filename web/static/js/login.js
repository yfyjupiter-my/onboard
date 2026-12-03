// T8.4: moved from login.html's inline <script> (CSP script-src 'self'). Loaded with defer.
// ponytail: hold the POST 3s behind the overlay; no-JS falls through and posts normally.
(function () {
  'use strict';
  var form = document.getElementById('login-form');
  if (!form) return;
  form.addEventListener('submit', function (e) {
    if (form.dataset.sent) return;          // let the delayed submit through
    e.preventDefault();
    form.dataset.sent = '1';
    document.getElementById('login-loading').hidden = false;
    setTimeout(function () { form.submit(); }, 3000);
  });
})();

// PWA install prompt: Chromium beforeinstallprompt + iOS instructions.
(function () {
  var KEY = 'dactylovox.installDismissedAt';
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) return;
  try {
    var dismissed = Number(localStorage.getItem(KEY) || 0);
    if (dismissed && Date.now() - dismissed < 14 * 24 * 3600 * 1000) return;
  } catch (e) {}
  var deferred = null;
  function banner(html, onInstall) {
    if (document.getElementById('installBanner')) return;
    var bar = document.createElement('div');
    bar.id = 'installBanner'; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', 'Install DactyloVox app');
    bar.innerHTML = html;
    var install = bar.querySelector('[data-install]');
    var close = bar.querySelector('[data-dismiss]');
    if (install) install.addEventListener('click', onInstall);
    close.addEventListener('click', function () {
      try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {}
      bar.remove();
    });
    document.body.appendChild(bar);
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e;
    banner('<span><b>Install DactyloVox</b> — works offline, opens like an app.</span>' +
      '<button type="button" data-install>Install app</button>' +
      '<button type="button" data-dismiss aria-label="Dismiss install suggestion">Not now</button>',
      function () {
        if (!deferred) return;
        deferred.prompt();
        deferred.userChoice.then(function () { deferred = null; var b = document.getElementById('installBanner'); if (b) b.remove(); });
      });
  });
  window.addEventListener('appinstalled', function () {
    var b = document.getElementById('installBanner'); if (b) b.remove();
  });
  var isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  var isSafari = /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent);
  if (isIos && isSafari) {
    setTimeout(function () {
      banner('<span><b>Install DactyloVox:</b> tap Share, then “Add to Home Screen”.</span>' +
        '<button type="button" data-dismiss aria-label="Dismiss install suggestion">Got it</button>', function () {});
    }, 2500);
  }
})();

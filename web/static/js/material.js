// T8.3: material viewer gate — replaces Alpine + the inline PDF.js script (CSP script-src 'self').
// Loaded in <head> WITHOUT defer, so the capture listeners below exist before any gated element
// can fire load/error/ended (ROB-009: no race, no inline onload= flags needed).
//
// Markup contract (material.html):
//   [data-gate="pdf|frame|image|video"]  the viewer element; state kept in data-reviewed / data-failed
//   #mc-hint   hint/dots — hidden once reviewed or failed
//   #mc-ready  T9.11 dock: "Reviewed · ready" — shown once reviewed (and not failed)
//   #mc-failed T9.11 dock: "File unavailable" — shown once failed (not an alert; the viewer announces it)
//   #mc-btn    Mark complete — server renders it disabled; enabled once reviewed, never after a failure;
//              aria-describedby follows whichever message is visible
//   #img-failed  alert shown when an image fails (the image is hidden instead)
(function () {
  'use strict';

  // Which event sets which flag, per gate type. Video fails open (finalize.md D9); a failed
  // image or PDF stays locked and says so (ROB-004 / ROB-011).
  var RULES = {
    frame: { load: 'reviewed' },
    image: { load: 'reviewed', error: 'failed' },
    video: { ended: 'reviewed', error: 'reviewed' }
  };

  function apply() {
    var el = document.querySelector('[data-gate]');
    if (!el) return;
    var reviewed = el.dataset.reviewed === '1';
    var failed = el.dataset.failed === '1';
    var hint = document.getElementById('mc-hint');
    var ready = document.getElementById('mc-ready');
    var failMsg = document.getElementById('mc-failed');
    var btn = document.getElementById('mc-btn');
    var alertEl = document.getElementById('img-failed');
    if (hint) hint.hidden = reviewed || failed;
    if (ready) ready.hidden = !reviewed || failed;
    if (failMsg) failMsg.hidden = !failed;
    if (btn) {
      btn.disabled = !reviewed || failed;
      btn.setAttribute('aria-describedby', failed ? 'mc-failed' : reviewed ? 'mc-ready' : 'mc-hint');
    }
    if (alertEl) alertEl.hidden = !failed;
    if (failed && el.dataset.gate === 'image') el.hidden = true;
  }

  function mark(el, flag) {
    if (el.dataset[flag] === '1') return;
    el.dataset[flag] = '1';
    apply();
  }

  function onMediaEvent(e) {
    var el = e.target;
    if (!(el instanceof Element) || !el.hasAttribute('data-gate')) return;
    var flag = (RULES[el.dataset.gate] || {})[e.type];
    if (flag) mark(el, flag);
  }
  // load/error/ended don't bubble, but they do pass through the capture phase on document.
  ['load', 'error', 'ended'].forEach(function (type) {
    document.addEventListener(type, onMediaEvent, true);
  });

  async function renderPdf(container) {
    var pdfjsLib = await import(container.dataset.pdfjs);
    pdfjsLib.GlobalWorkerOptions.workerSrc = container.dataset.worker;
    // isEvalSupported:false — PDF.js would otherwise probe new Function(), which CSP forbids.
    var pdf = await pdfjsLib.getDocument({ url: container.dataset.src, isEvalSupported: false }).promise;
    for (var n = 1; n <= pdf.numPages; n++) {
      var page = await pdf.getPage(n);
      var scale = (container.clientWidth - 24) / page.getViewport({ scale: 1 }).width;
      var viewport = page.getViewport({ scale: scale });
      var canvas = document.createElement('canvas');
      canvas.setAttribute('role', 'img');  // COM-007: pages are pixels; name them
      canvas.setAttribute('aria-label', 'Page ' + n + ' of ' + pdf.numPages);
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.className = 'mx-auto mb-3 block max-w-full';
      container.appendChild(canvas);
      await page.render({ canvasContext: canvas.getContext('2d'), viewport: viewport }).promise;
    }
  }

  function initPdf(container) {
    function atEnd() {
      if (container.scrollTop + container.clientHeight >= container.scrollHeight - 8) mark(container, 'reviewed');
    }
    container.addEventListener('scroll', atEnd, { passive: true });
    renderPdf(container)
      .then(atEnd)  // whole doc fits without scrolling (e.g. single page) -> unlock immediately
      .catch(function (err) {
        // ROB-004: missing object, bad response or not a real PDF. Nothing was shown, so stay
        // locked (no false completion). SEC-020 forces application/pdf, so a native-viewer
        // fallback couldn't display a mis-typed file anyway. textContent only — never HTML.
        console.error('PDF.js could not render this file:', err);
        var missing = err && (err.name === 'MissingPDFException' || err.name === 'UnexpectedResponseException');
        container.textContent = missing
          ? 'This file is unavailable. Please contact HR.'
          : "This file can't be displayed. Please contact HR.";
        container.setAttribute('role', 'alert');
        mark(container, 'failed');  // T9.11: the dock says so too, and Mark complete stays disabled
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    apply();  // events captured before #mc-btn was parsed take effect now
    var pdf = document.querySelector('[data-gate="pdf"]');
    if (pdf) initPdf(pdf);
  });
})();

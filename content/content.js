'use strict';

(function () {

  // ── 1. Inject hook script into the page's JS world ─────────────────────────
  (function injectHookScript() {
    const s = document.createElement('script');
    s.src = browser.runtime.getURL('content/injected.js');
    s.onload = () => s.remove();
    (document.head || document.documentElement).appendChild(s);
  })();

  // ── 2. Forward fingerprint events from injected.js → background ────────────
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (!event.data || event.data.source !== 'PRIVACY_GUARD_INJECTED') return;
    browser.runtime.sendMessage({
      type: 'fingerprintDetected',
      method: event.data.method,
      detail: event.data.detail
    }).catch(() => {});
  });

  // ── 3. Read Web Storage and send to background ─────────────────────────────
  function collectAndSendStorage() {
    const storage = { localStorage: [], sessionStorage: [], indexedDB: [] };

    try {
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i);
        const val = window.localStorage.getItem(key) || '';
        storage.localStorage.push({ key, value: val.substring(0, 120), size: val.length });
      }
    } catch (_) {}

    try {
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i);
        const val = window.sessionStorage.getItem(key) || '';
        storage.sessionStorage.push({ key, value: val.substring(0, 120), size: val.length });
      }
    } catch (_) {}

    const send = () => browser.runtime.sendMessage({ type: 'storageData', data: storage }).catch(() => {});

    if (window.indexedDB && typeof window.indexedDB.databases === 'function') {
      window.indexedDB.databases()
        .then((dbs) => {
          storage.indexedDB = dbs.map(db => ({ name: db.name, version: db.version }));
          send();
        })
        .catch(send);
    } else {
      send();
    }
  }

  // ── 4. Detect browser-hijacking signals ────────────────────────────────────
  function detectHijacking() {
    // a) Scripts with obfuscated/hash-like filenames
    document.querySelectorAll('script[src]').forEach((s) => {
      const filename = (s.src || '').split('/').pop().split('?')[0];
      if (/^[a-f0-9]{20,}\.js$/i.test(filename) || /^[a-z0-9]{32,}\.js$/i.test(filename)) {
        browser.runtime.sendMessage({
          type: 'hijackingDetected',
          data: {
            type: 'obfuscated_script',
            description: `Script com nome ofuscado: ${filename}`,
            url: s.src
          }
        }).catch(() => {});
      }
    });

    // b) Hidden cross-domain iframes (common for cookie syncing / tracking pixels)
    document.querySelectorAll('iframe[src]').forEach((f) => {
      try {
        const iframeHost = new URL(f.src).hostname;
        const pageHost = window.location.hostname;
        const sameDomain = (h1, h2) => h1.split('.').slice(-2).join('.') === h2.split('.').slice(-2).join('.');
        if (!sameDomain(iframeHost, pageHost)) {
          const cs = window.getComputedStyle(f);
          const isHidden =
            cs.display === 'none' || cs.visibility === 'hidden' ||
            parseInt(cs.width) < 2 || parseInt(cs.height) < 2 ||
            f.width === '0' || f.height === '0';
          if (isHidden) {
            browser.runtime.sendMessage({
              type: 'hijackingDetected',
              data: {
                type: 'hidden_iframe',
                description: `iframe oculto de domínio externo: ${iframeHost}`,
                url: f.src
              }
            }).catch(() => {});
          }
        }
      } catch (_) {}
    });

    // c) Check if window.open was overridden (possible pop-under hijack)
    try {
      const src = window.open.toString();
      if (!src.includes('[native code]')) {
        browser.runtime.sendMessage({
          type: 'hijackingDetected',
          data: {
            type: 'window_open_override',
            description: 'window.open() foi sobrescrito por script da página',
            url: window.location.href
          }
        }).catch(() => {});
      }
    } catch (_) {}
  }

  // ── 5. Message handler (popup can request fresh storage data) ──────────────
  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'getStorage') {
      // Collect synchronously what we can, then send
      const storage = { localStorage: [], sessionStorage: [], indexedDB: [] };
      try {
        for (let i = 0; i < window.localStorage.length; i++) {
          const key = window.localStorage.key(i);
          const val = window.localStorage.getItem(key) || '';
          storage.localStorage.push({ key, value: val.substring(0, 120), size: val.length });
        }
      } catch (_) {}
      try {
        for (let i = 0; i < window.sessionStorage.length; i++) {
          const key = window.sessionStorage.key(i);
          const val = window.sessionStorage.getItem(key) || '';
          storage.sessionStorage.push({ key, value: val.substring(0, 120), size: val.length });
        }
      } catch (_) {}
      sendResponse({ storage });
      return true;
    }
  });

  // ── 6. Run after DOM is ready ───────────────────────────────────────────────
  function onReady() {
    collectAndSendStorage();
    detectHijacking();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
  } else {
    onReady();
  }

  // Re-collect after full load (scripts may have added storage keys)
  window.addEventListener('load', () => {
    collectAndSendStorage();
    detectHijacking();
  }, { once: true });

})();

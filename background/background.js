'use strict';

// ─── Known tracker / ad-network domains ──────────────────────────────────────
const KNOWN_TRACKERS = new Set([
  'google-analytics.com', 'googletagmanager.com', 'googlesyndication.com',
  'doubleclick.net', 'googleadservices.com', 'google.com',
  'facebook.net', 'connect.facebook.net', 'facebook.com',
  'analytics.twitter.com', 'ads.twitter.com', 'static.ads-twitter.com',
  'linkedin.com', 'snap.licdn.com', 'analytics.linkedin.com',
  'hotjar.com', 'static.hotjar.com', 'script.hotjar.com',
  'mixpanel.com', 'api.mixpanel.com', 'cdn.mxpnl.com',
  'segment.io', 'segment.com', 'api.segment.io',
  'amplitude.com', 'api.amplitude.com', 'cdn.amplitude.com',
  'heap.io', 'heapanalytics.com',
  'intercom.io', 'intercom.com', 'widget.intercom.io',
  'hubspot.com', 'hs-scripts.com', 'hs-analytics.net', 'js.hsforms.net',
  'newrelic.com', 'nr-data.net', 'datadog-browser-agent.com',
  'quantserve.com', 'scorecardresearch.com', 'chartbeat.com',
  'parsely.com', 'comscore.com', 'omtrdc.net', 'demdex.net',
  'criteo.com', 'criteo.net', 'outbrain.com', 'taboola.com',
  'rubiconproject.com', 'openx.net', 'pubmatic.com',
  'appnexus.com', 'adnxs.com', 'adsrvr.org', 'casalemedia.com',
  'indexexchange.com', 'advertising.com', 'adobedtm.com',
  'mathtag.com', 'crwdcntrl.net', 'addthis.com', 'sharethis.com',
  'mouseflow.com', 'fullstory.com', 'logrocket.com',
  'tealiumiq.com', 'ensighten.com', 'everesttech.net',
  'rlcdn.com', 'spotxchange.com', 'sizmek.com', 'moatads.com',
  'bidswitch.net', 'smartadserver.com', 'eyeota.net', 'imrworldwide.com',
  'doubleverify.com', 'iasds01.com', 'adsafeprotected.com',
  'agkn.com', '2mdn.net', 'bluekai.com', 'exelator.com',
  'turn.com', 'yieldmanager.com', 'mopub.com', 'sovrn.com',
  'sentry.io', 'bugsnag.com', 'rollbar.com', 'raygun.io',
  'optimizely.com', 'vwo.com', 'crazyegg.com', 'luckyorange.com',
  'clarity.ms', 'msnmc.com', 'bing.com', 'bat.bing.com',
  'pinterest.com', 'ct.pinterest.com', 'tiktok.com', 'analytics.tiktok.com'
]);

// URL parameter names commonly used in cookie-syncing
const ID_PARAMS = [
  'id', 'uid', 'uuid', 'userid', 'user_id', 'visitor_id', 'visitorid',
  'sync_id', 'partner_uid', 'partner_id', 'client_id', 'clientid',
  'device_id', 'deviceid', 'aid', 'pid', 'tid', 'external_id',
  'google_nid', 'fb_id', 'ttd_id', 'gdpr_consent', 'us_privacy',
  'redir', 'bounce', 'cm_id', 'muid', 'rtd'
];

// ─── Per-tab data storage ─────────────────────────────────────────────────────
const tabData = new Map();

function createTabData() {
  return {
    url: '',
    hostname: '',
    thirdPartyRequests: [],   // {domain, type, url, isTracker}
    cookies: [],              // {name, domain, isThirdParty, isSession, isSecure, sameSite}
    cookieSyncing: [],        // {domain, param, partialValue, timestamp}
    supercookies: [],         // {type, domain, description}
    webStorage: {
      localStorage: [],
      sessionStorage: [],
      indexedDB: []
    },
    fingerprinting: {
      canvas: { detected: false, methods: [] },
      webgl:  { detected: false, methods: [] },
      audio:  { detected: false, methods: [] }
    },
    hijacking: [],            // {type, description, url}
    redirects: []             // {from, to, type}
  };
}

function getTabData(tabId) {
  if (!tabData.has(tabId)) {
    tabData.set(tabId, createTabData());
  }
  return tabData.get(tabId);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function extractHostname(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

function getBaseDomain(hostname) {
  if (!hostname) return '';
  const parts = hostname.split('.');
  return parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
}

function isSameDomain(h1, h2) {
  if (!h1 || !h2) return false;
  return getBaseDomain(h1) === getBaseDomain(h2);
}

function isKnownTracker(hostname) {
  if (!hostname) return false;
  if (KNOWN_TRACKERS.has(hostname)) return true;
  const base = getBaseDomain(hostname);
  return KNOWN_TRACKERS.has(base);
}

function looksLikeUserId(value) {
  if (!value || value.length < 10) return false;
  // UUID v4
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return true;
  // Long hex string (≥ 24 chars)
  if (/^[0-9a-f]{24,}$/i.test(value)) return true;
  // Base64-like random string
  if (/^[A-Za-z0-9+/=_-]{20,64}$/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value)) return true;
  return false;
}

// ─── webNavigation: reset tab data on each top-level navigation ───────────────
browser.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId !== 0) return;
  const hostname = extractHostname(details.url);
  if (!hostname) return;
  const fresh = createTabData();
  fresh.url = details.url;
  fresh.hostname = hostname;
  tabData.set(details.tabId, fresh);
});

// ─── webRequest: track third-party connections & cookie syncing ───────────────
browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const data = getTabData(details.tabId);
    if (!data.hostname) return;

    const reqHost = extractHostname(details.url);
    if (!reqHost) return;
    if (isSameDomain(reqHost, data.hostname)) return;

    const isTracker = isKnownTracker(reqHost);
    const resourceType = details.type || 'other';

    // Track unique domain + type pairs
    const alreadyTracked = data.thirdPartyRequests.some(
      r => r.domain === reqHost && r.type === resourceType
    );
    if (!alreadyTracked) {
      data.thirdPartyRequests.push({
        domain: reqHost,
        type: resourceType,
        url: details.url,
        isTracker
      });
    }

    // Cookie syncing: tracker domain + user-ID-like URL parameter
    if (isTracker) {
      try {
        const urlObj = new URL(details.url);
        for (const [key, value] of urlObj.searchParams) {
          const keyLow = key.toLowerCase();
          if (ID_PARAMS.some(p => keyLow.includes(p)) && looksLikeUserId(value)) {
            const dup = data.cookieSyncing.some(
              cs => cs.domain === reqHost && cs.param === key
            );
            if (!dup) {
              data.cookieSyncing.push({
                domain: reqHost,
                param: key,
                partialValue: value.substring(0, 14) + '…',
                timestamp: Date.now()
              });
            }
          }
        }
      } catch (_) {}

      // External scripts from tracker domains → potential hooking
      if (resourceType === 'script') {
        const dup = data.hijacking.some(
          h => h.type === 'tracker_script' && h.url === details.url
        );
        if (!dup) {
          data.hijacking.push({
            type: 'tracker_script',
            description: `Script de rastreador: ${reqHost}`,
            url: details.url
          });
        }
      }
    }
  },
  { urls: ['<all_urls>'] },
  ['requestBody']
);

// ─── webRequest: response headers → cookies & supercookies ───────────────────
browser.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const data = getTabData(details.tabId);
    if (!data.hostname) return;

    const reqHost = extractHostname(details.url);
    const isThirdParty = !isSameDomain(reqHost, data.hostname);

    for (const header of (details.responseHeaders || [])) {
      const name = header.name.toLowerCase();

      // Parse Set-Cookie
      if (name === 'set-cookie') {
        const raw = header.value;
        const cookieName = (raw.split('=')[0] || '').trim();
        const isSession = !/expires=/i.test(raw) && !/max-age=/i.test(raw);
        const isSecure = /;\s*secure/i.test(raw);
        const sameSiteM = /samesite=(\w+)/i.exec(raw);
        const sameSite = sameSiteM ? sameSiteM[1] : 'None';

        data.cookies.push({
          name: cookieName,
          domain: reqHost,
          isThirdParty,
          isSession,
          isSecure,
          sameSite
        });
      }

      // ETag supercookie (third-party ETag that looks like a user ID)
      if (name === 'etag' && isThirdParty) {
        const etag = header.value.replace(/['"W/]/g, '');
        if (looksLikeUserId(etag)) {
          const dup = data.supercookies.some(
            s => s.type === 'ETag' && s.domain === reqHost
          );
          if (!dup) {
            data.supercookies.push({
              type: 'ETag',
              domain: reqHost,
              description: `ETag de terceiro com padrão de ID: ${reqHost}`
            });
          }
        }
      }

      // HSTS supercookie: third-party HSTS with very long max-age (> 1 year)
      if (name === 'strict-transport-security' && isThirdParty) {
        const m = /max-age=(\d+)/i.exec(header.value);
        if (m && parseInt(m[1]) > 31536000) {
          const dup = data.supercookies.some(
            s => s.type === 'HSTS' && s.domain === reqHost
          );
          if (!dup) {
            data.supercookies.push({
              type: 'HSTS',
              domain: reqHost,
              description: `HSTS longa duração de terceiro: ${reqHost} (max-age=${m[1]}s)`
            });
          }
        }
      }
    }
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

// ─── webRequest: cross-domain redirects → hijacking detection ─────────────────
browser.webRequest.onBeforeRedirect.addListener(
  (details) => {
    if (details.tabId < 0) return;
    const data = getTabData(details.tabId);

    const fromHost = extractHostname(details.url);
    const toHost = extractHostname(details.redirectUrl);
    if (!fromHost || !toHost) return;
    if (isSameDomain(fromHost, toHost)) return;

    data.redirects.push({ from: fromHost, to: toHost, type: details.type });

    // Main-frame or sub-frame cross-domain redirect is suspicious
    if (details.type === 'main_frame' || details.type === 'sub_frame') {
      const dup = data.hijacking.some(
        h => h.type === 'redirect' && h.description.includes(fromHost)
      );
      if (!dup) {
        data.hijacking.push({
          type: 'redirect',
          description: `Redirecionamento externo: ${fromHost} → ${toHost}`,
          url: details.redirectUrl
        });
      }
    }
  },
  { urls: ['<all_urls>'] }
);

// ─── Cleanup on tab close ─────────────────────────────────────────────────────
browser.tabs.onRemoved.addListener((tabId) => tabData.delete(tabId));

// ─── Message handler ──────────────────────────────────────────────────────────
browser.runtime.onMessage.addListener((message, sender, sendResponse) => {

  // Popup requests all data for a tab
  if (message.type === 'getTabData') {
    const data = getTabData(message.tabId);
    sendResponse({ success: true, data });
    return true;
  }

  // Content script reports fingerprinting
  if (message.type === 'fingerprintDetected' && sender.tab) {
    const data = getTabData(sender.tab.id);
    const { method } = message;

    if (method.startsWith('canvas.')) {
      data.fingerprinting.canvas.detected = true;
      if (!data.fingerprinting.canvas.methods.includes(method))
        data.fingerprinting.canvas.methods.push(method);
    } else if (method.startsWith('webgl.')) {
      data.fingerprinting.webgl.detected = true;
      if (!data.fingerprinting.webgl.methods.includes(method))
        data.fingerprinting.webgl.methods.push(method);
    } else if (method.startsWith('audio.')) {
      data.fingerprinting.audio.detected = true;
      if (!data.fingerprinting.audio.methods.includes(method))
        data.fingerprinting.audio.methods.push(method);
    }

    sendResponse({ success: true });
    return true;
  }

  // Content script sends Web Storage snapshot
  if (message.type === 'storageData' && sender.tab) {
    const data = getTabData(sender.tab.id);
    data.webStorage = message.data;
    sendResponse({ success: true });
    return true;
  }

  // Content script reports hijacking signals
  if (message.type === 'hijackingDetected' && sender.tab) {
    const data = getTabData(sender.tab.id);
    const h = message.data;
    const dup = data.hijacking.some(
      x => x.type === h.type && x.description === h.description
    );
    if (!dup) data.hijacking.push(h);
    sendResponse({ success: true });
    return true;
  }
});

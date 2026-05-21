'use strict';

// ─── Privacy Score Methodology ────────────────────────────────────────────────
// Base score: 100 points.
// Deductions (capped individually so a single vector cannot zero the score alone):
//   • Third-party domains   : -2 per domain          (max -20)
//   • Known trackers        : -5 per tracker domain  (max -25)  [cumulative with above]
//   • Canvas fingerprinting : -10
//   • WebGL fingerprinting  : -10
//   • AudioContext fp       : -10
//   • Third-party cookies   : -3 per cookie          (max -15)
//   • Supercookies detected : -15
//   • Cookie syncing        : -10 per attempt        (max -20)
//   • Hijacking threats     : -10 per threat         (max -20)
//   • localStorage keys     : -1 per key             (max -10)
// Minimum score: 0
//
// Grades:  A 85-100 · B 70-84 · C 50-69 · D 30-49 · F 0-29

function calcScore(data) {
  let score = 100;
  const deductions = [];

  const uniqueDomains  = [...new Set(data.thirdPartyRequests.map(r => r.domain))];
  const uniqueTrackers = [...new Set(data.thirdPartyRequests.filter(r => r.isTracker).map(r => r.domain))];

  const tpDed = Math.min(uniqueDomains.length * 2, 20);
  if (tpDed) { score -= tpDed; deductions.push(`-${tpDed}: ${uniqueDomains.length} domínio(s) terceiro(s)`); }

  const trDed = Math.min(uniqueTrackers.length * 5, 25);
  if (trDed) { score -= trDed; deductions.push(`-${trDed}: ${uniqueTrackers.length} rastreador(es) conhecido(s)`); }

  if (data.fingerprinting.canvas.detected) { score -= 10; deductions.push('-10: Canvas fingerprinting'); }
  if (data.fingerprinting.webgl.detected)  { score -= 10; deductions.push('-10: WebGL fingerprinting'); }
  if (data.fingerprinting.audio.detected)  { score -= 10; deductions.push('-10: AudioContext fingerprinting'); }

  const thirdCookies = data.cookies.filter(c => c.isThirdParty);
  const ckDed = Math.min(thirdCookies.length * 3, 15);
  if (ckDed) { score -= ckDed; deductions.push(`-${ckDed}: ${thirdCookies.length} cookie(s) de terceiro(s)`); }

  if (data.supercookies.length) { score -= 15; deductions.push('-15: Supercookies detectados'); }

  const csDed = Math.min(data.cookieSyncing.length * 10, 20);
  if (csDed) { score -= csDed; deductions.push(`-${csDed}: ${data.cookieSyncing.length} tentativa(s) de cookie syncing`); }

  const hjDed = Math.min(data.hijacking.length * 10, 20);
  if (hjDed) { score -= hjDed; deductions.push(`-${hjDed}: ${data.hijacking.length} ameaça(s) de hijacking`); }

  const lsKeys = (data.webStorage.localStorage || []).length;
  const lsDed = Math.min(lsKeys, 10);
  if (lsDed) { score -= lsDed; deductions.push(`-${lsDed}: ${lsKeys} chave(s) no localStorage`); }

  score = Math.max(0, score);
  let grade, label, cls;
  if      (score >= 85) { grade = 'A'; label = 'Excelente';  cls = 'ring-a'; }
  else if (score >= 70) { grade = 'B'; label = 'Bom';        cls = 'ring-b'; }
  else if (score >= 50) { grade = 'C'; label = 'Regular';    cls = 'ring-c'; }
  else if (score >= 30) { grade = 'D'; label = 'Ruim';       cls = 'ring-d'; }
  else                  { grade = 'F'; label = 'Crítico';    cls = 'ring-f'; }

  return { score, grade, label, cls, deductions };
}

// ─── Render helpers ───────────────────────────────────────────────────────────

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls)  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function badge(text, cls) {
  return el('span', `badge ${cls}`, text);
}

function listItem(domain, sub, extraClass, ...badges) {
  const li = el('div', `list-item ${extraClass || ''}`);
  const main = el('div', 'item-main');
  const d = el('div', 'item-domain', domain);
  badges.forEach(b => d.appendChild(b));
  main.appendChild(d);
  if (sub) main.appendChild(el('div', 'item-sub', sub));
  li.appendChild(main);
  return li;
}

function setList(containerId, items) {
  const c = document.getElementById(containerId);
  c.innerHTML = '';
  if (!items.length) {
    c.appendChild(el('em', 'empty', 'Nenhum item encontrado.'));
    return;
  }
  items.forEach(i => c.appendChild(i));
}

// ─── Render functions ─────────────────────────────────────────────────────────

function renderScore(data) {
  const { score, grade, label, cls, deductions } = calcScore(data);
  const ring  = document.getElementById('scoreRing');
  const val   = document.getElementById('scoreValue');
  const gr    = document.getElementById('scoreGrade');
  const lbl   = document.getElementById('scoreLabel');
  const dedsEl = document.getElementById('scoreDeductions');

  ring.className = `score-ring ${cls}`;
  val.textContent  = score;
  gr.textContent   = grade;
  lbl.textContent  = label;

  dedsEl.innerHTML = '';
  if (!deductions.length) {
    const li = el('li', '', 'Sem deduções — ótimo!');
    dedsEl.appendChild(li);
  } else {
    deductions.forEach(d => dedsEl.appendChild(el('li', '', d)));
  }
}

function renderStats(data) {
  const uniqueDomains  = new Set(data.thirdPartyRequests.map(r => r.domain)).size;
  const uniqueTrackers = new Set(data.thirdPartyRequests.filter(r => r.isTracker).map(r => r.domain)).size;
  const fpCount = [data.fingerprinting.canvas, data.fingerprinting.webgl, data.fingerprinting.audio]
                    .filter(f => f.detected).length;
  const hjCount = data.hijacking.length;

  document.getElementById('st-tp').textContent = uniqueDomains;
  document.getElementById('st-tr').textContent = uniqueTrackers;
  document.getElementById('st-ck').textContent = data.cookies.length;
  document.getElementById('st-fp').textContent = fpCount;
  document.getElementById('st-hj').textContent = hjCount;
}

function renderThirdParty(data) {
  // Group by domain
  const map = {};
  data.thirdPartyRequests.forEach(r => {
    if (!map[r.domain]) map[r.domain] = { types: new Set(), isTracker: r.isTracker };
    map[r.domain].types.add(r.type);
    if (r.isTracker) map[r.domain].isTracker = true;
  });

  const items = Object.entries(map)
    .sort(([, a], [, b]) => b.isTracker - a.isTracker)
    .map(([domain, info]) => {
      const types = [...info.types].join(', ');
      const cls = info.isTracker ? 'tracker' : '';
      const li = listItem(domain, types, cls);
      if (info.isTracker) li.querySelector('.item-domain').appendChild(badge(' rastreador', 'tracker'));
      return li;
    });

  setList('tpList', items);
}

function renderCookies(data) {
  // Supercookie alert
  const scBox = document.getElementById('supercookieBox');
  if (data.supercookies.length) {
    scBox.className = 'alert danger';
    scBox.innerHTML = `<strong>⚠️ Supercookies detectados (${data.supercookies.length}):</strong> ` +
      data.supercookies.map(s => `${s.type} em ${s.domain}`).join('; ');
  } else {
    scBox.className = 'alert hidden';
  }

  // Cookie syncing alert
  const csBox = document.getElementById('cookieSyncBox');
  if (data.cookieSyncing.length) {
    csBox.className = 'alert';
    csBox.innerHTML = `<strong>⚠️ Cookie syncing detectado (${data.cookieSyncing.length}):</strong> ` +
      data.cookieSyncing.map(cs => `${cs.domain} (param: ${cs.param})`).join('; ');
  } else {
    csBox.className = 'alert hidden';
  }

  const items = data.cookies.map(c => {
    const label = `${c.domain} — SameSite: ${c.sameSite}${c.isSecure ? ' · Secure' : ''}`;
    const cls = c.isThirdParty ? 'tracker' : '';
    const li = listItem(c.name, label, cls,
      badge(c.isThirdParty ? '3ª parte' : '1ª parte', c.isThirdParty ? 'tp' : 'fp'),
      badge(c.isSession ? 'sessão' : 'persist.', c.isSession ? 'se' : 'pe')
    );
    return li;
  });

  setList('cookieList', items);
}

function renderStorage(data) {
  const ls = data.webStorage.localStorage || [];
  const ss = data.webStorage.sessionStorage || [];
  const idb = data.webStorage.indexedDB || [];

  document.getElementById('lsCount').textContent = ls.length;
  document.getElementById('ssCount').textContent = ss.length;
  document.getElementById('idbCount').textContent = idb.length;

  const storageItem = (entry) => {
    const sizeStr = entry.size > 1024
      ? `${(entry.size / 1024).toFixed(1)} KB`
      : `${entry.size} B`;
    return listItem(entry.key, `${sizeStr} · ${(entry.value || '').substring(0, 60)}`, '');
  };

  setList('lsList',  ls.map(storageItem));
  setList('ssList',  ss.map(storageItem));
  setList('idbList', idb.map(db => listItem(db.name, `versão ${db.version}`, '')));
}

function renderFingerprint(data) {
  const apis = [
    { key: 'canvas', id: 'fpCanvas', badgeId: 'fpCanvasBadge', methodsId: 'fpCanvasMethods' },
    { key: 'webgl',  id: 'fpWebGL',  badgeId: 'fpWebGLBadge',  methodsId: 'fpWebGLMethods'  },
    { key: 'audio',  id: 'fpAudio',  badgeId: 'fpAudioBadge',  methodsId: 'fpAudioMethods'  }
  ];

  apis.forEach(({ key, id, badgeId, methodsId }) => {
    const fp = data.fingerprinting[key];
    const card = document.getElementById(id);
    const bdg  = document.getElementById(badgeId);
    const mth  = document.getElementById(methodsId);

    if (fp.detected) {
      card.classList.add('detected');
      bdg.className = 'fp-badge detected';
      bdg.textContent = '⚠️ Detectado';
      mth.textContent = fp.methods.join(' · ');
    } else {
      card.classList.remove('detected');
      bdg.className = 'fp-badge safe';
      bdg.textContent = '✅ Seguro';
      mth.textContent = '';
    }
  });
}

function renderHijacking(data) {
  const typeLabels = {
    tracker_script:       '📜 Script rastreador',
    obfuscated_script:    '🔒 Script ofuscado',
    hidden_iframe:        '🖼️ iframe oculto',
    redirect:             '↪️ Redirecionamento',
    window_open_override: '🪟 window.open sobrescrito'
  };

  const items = data.hijacking.map(h => {
    const label = typeLabels[h.type] || h.type;
    const li = listItem(label, h.description, 'danger');
    if (h.url) li.title = h.url;
    return li;
  });

  if (!items.length) {
    document.getElementById('hijackList').innerHTML = '<em class="empty">✅ Nenhuma ameaça detectada.</em>';
  } else {
    setList('hijackList', items);
  }

  // Redirects sub-section
  document.getElementById('redirCount').textContent = data.redirects.length;
  const redirItems = data.redirects.map(r =>
    listItem(`${r.from} → ${r.to}`, `tipo: ${r.type}`, r.type === 'main_frame' ? 'warning' : '')
  );
  setList('redirList', redirItems);
}

// ─── Main render ─────────────────────────────────────────────────────────────

async function render() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  // Show URL
  try {
    const url = new URL(tab.url);
    document.getElementById('currentUrl').textContent = url.hostname + url.pathname;
  } catch (_) {
    document.getElementById('currentUrl').textContent = tab.url || '—';
  }

  // Request data from background
  let data;
  try {
    const resp = await browser.runtime.sendMessage({ type: 'getTabData', tabId: tab.id });
    data = resp.data;
  } catch (e) {
    document.getElementById('scoreLabel').textContent = 'Erro ao carregar dados';
    return;
  }

  // Also request fresh Web Storage from content script
  try {
    const storageResp = await browser.tabs.sendMessage(tab.id, { type: 'getStorage' });
    if (storageResp && storageResp.storage) {
      // Merge: keep IndexedDB from background snapshot if content script didn't provide it
      const freshStorage = storageResp.storage;
      if (!freshStorage.indexedDB.length && data.webStorage.indexedDB.length) {
        freshStorage.indexedDB = data.webStorage.indexedDB;
      }
      data.webStorage = freshStorage;
    }
  } catch (_) { /* content script may not be available on special pages */ }

  renderScore(data);
  renderStats(data);
  renderThirdParty(data);
  renderCookies(data);
  renderStorage(data);
  renderFingerprint(data);
  renderHijacking(data);

  document.getElementById('lastUpdate').textContent =
    'Atualizado: ' + new Date().toLocaleTimeString('pt-BR');
}

// ─── Tab switching ────────────────────────────────────────────────────────────

document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`panel-${btn.dataset.tab}`).classList.add('active');
  });
});

document.getElementById('btnRefresh').addEventListener('click', render);

// ─── Init ─────────────────────────────────────────────────────────────────────
render();

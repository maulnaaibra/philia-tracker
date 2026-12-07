function formatSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function renderState(res) {
  const badge = document.getElementById('statusBadge');
  const titleEl = document.getElementById('sessionTitle');
  const metaEl = document.getElementById('sessionMeta');
  const timerEl = document.getElementById('sessionTimer');
  const statsEl = document.getElementById('sessionStats');
  const btnFlush = document.getElementById('btnFlush');
  const pendingEl = document.getElementById('pendingNote');
  const optVideo = document.getElementById('optVideo');
  const optReading = document.getElementById('optReading');
  const optHud = document.getElementById('optHud');

  if (!res || !res.ok) return;

  if (res.settings) {
    optVideo.checked = res.settings.autoVideo !== false;
    optReading.checked = res.settings.autoReading !== false;
    optHud.checked = res.settings.showHud !== false;
  }

  const sess = res.liveSession;
  if (sess && sess.active) {
    badge.textContent = sess.playing ? 'Playing' : 'Reading Live';
    titleEl.textContent = sess.title || 'Sesi Aktif';
    metaEl.textContent = `${sess.site || sess.category} • ${sess.browser || 'browser'}`;
    timerEl.textContent = formatSec(sess.activeSeconds || 0);
    const parts = [];
    if (sess.chars > 0) parts.push(`${sess.chars.toLocaleString('id-ID')} kar`);
    if (sess.words > 0) parts.push(`${sess.words.toLocaleString('id-ID')} kata`);
    if (sess.pages > 0) parts.push(`Hal ${sess.pages}`);
    statsEl.textContent = parts.join(' • ');
    btnFlush.disabled = false;
  } else {
    badge.textContent = res.agentOnline ? 'Agent PC OK' : 'Siap';
    titleEl.textContent = 'Menunggu aktivitas anime/manga';
    metaEl.textContent =
      'Putar video atau baca manga/novel, atau klik Track Tab Ini.';
    timerEl.textContent = '00:00';
    statsEl.textContent = '';
    btnFlush.disabled = true;
  }

  pendingEl.textContent =
    res.pendingCount > 0
      ? `${res.pendingCount} log menunggu sinkron ke Dashboard Philia.`
      : 'Semua log tersinkron saat tab Dashboard terbuka.';
}

function refresh() {
  chrome.runtime.sendMessage({ type: 'philia-get-live-state' }, renderState);
}

document.addEventListener('DOMContentLoaded', () => {
  refresh();
  setInterval(refresh, 2000);

  document.getElementById('btnFlush').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'philia-flush-session' }, () => refresh());
  });

  document.getElementById('btnPinTab').addEventListener('click', () => {
    chrome.runtime.sendMessage(
      { type: 'philia-manual-track-tab', category: 'manga' },
      () => refresh()
    );
  });

  const saveSettings = () => {
    chrome.runtime.sendMessage(
      {
        type: 'philia-update-settings',
        settings: {
          autoVideo: document.getElementById('optVideo').checked,
          autoReading: document.getElementById('optReading').checked,
          showHud: document.getElementById('optHud').checked,
        },
      },
      () => refresh()
    );
  };

  document.getElementById('optVideo').addEventListener('change', saveSettings);
  document.getElementById('optReading').addEventListener('change', saveSettings);
  document.getElementById('optHud').addEventListener('change', saveSettings);
});

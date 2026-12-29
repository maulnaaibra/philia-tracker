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
  const optAnkiReview = document.getElementById('optAnkiReview');
  const optBettermelonSync = document.getElementById('optBettermelonSync');
  const optHud = document.getElementById('optHud');

  if (!res || !res.ok) return;

  if (res.settings) {
    optVideo.checked = res.settings.autoVideo !== false;
    optReading.checked = res.settings.autoReading !== false;
    if (optAnkiReview) optAnkiReview.checked = res.settings.autoAnkiReview !== false;
    optBettermelonSync.checked = res.settings.autoSyncBettermelon !== false;
    optHud.checked = res.settings.showHud !== false;
  }

  const sess = res.liveSession;
  if (sess && sess.active) {
    badge.textContent =
      sess.mode === 'anki'
        ? 'Anki Live'
        : sess.playing
          ? 'Playing'
          : 'Reading Live';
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
    badge.textContent = 'Siap';
    titleEl.textContent = 'Menunggu aktivitas anime/manga';
    metaEl.textContent =
      'Putar video atau baca manga/novel, atau klik Track Tab Ini.';
    timerEl.textContent = '00:00';
    statsEl.textContent = '';
    btnFlush.disabled = true;
  }

  const pendingParts = [];
  if (res.pendingCount > 0) {
    pendingParts.push(`${res.pendingCount} log menunggu sinkron`);
  }
  if ((res.pendingEpisodeCount || 0) > 0) {
    pendingParts.push(`${res.pendingEpisodeCount} episode menunggu sinkron`);
  }
  pendingEl.textContent =
    pendingParts.length > 0
      ? `${pendingParts.join(' • ')} ke Dashboard Philia.`
      : 'Semua log tersinkron saat tab Dashboard terbuka.';
}

let activeBettermelonUrl = '';
let lastEpisodeNote = '';

function refreshActiveTabInfo() {
  try {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      const url = tab && tab.url ? String(tab.url) : '';
      const match = url.match(/^https?:\/\/bettermelon\.ru\/watch\/(\d+)\/(\d+)/i);
      activeBettermelonUrl = match ? url : '';
      const btn = document.getElementById('btnMarkEpisode');
      const note = document.getElementById('episodeNote');
      if (!btn || !note) return;
      btn.disabled = !match;
      if (match) {
        if (!lastEpisodeNote) {
          note.textContent = `Episode ${match[2]} siap ditandai selesai di Philia (Anime ID ${match[1]}).`;
        }
      } else {
        note.textContent = 'Buka halaman tonton Bettermelon untuk menandai episode.';
      }
    });
  } catch {
    // ignore
  }
}

function refresh() {
  chrome.runtime.sendMessage({ type: 'philia-get-live-state' }, renderState);
}

document.addEventListener('DOMContentLoaded', () => {
  try {
    const ver =
      (chrome.runtime &&
        chrome.runtime.getManifest &&
        chrome.runtime.getManifest().version) ||
      '2.7.4';
    const brandEl = document.getElementById('popupBrand');
    if (brandEl) brandEl.textContent = `Philia Tracker v${ver}`;
  } catch {
    // ignore
  }
  refresh();
  refreshActiveTabInfo();
  setInterval(refresh, 2000);

  document.getElementById('btnFlush').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'philia-flush-session' }, () => refresh());
  });

  document.getElementById('btnMarkEpisode').addEventListener('click', () => {
    const note = document.getElementById('episodeNote');
    chrome.runtime.sendMessage(
      { type: 'philia-sync-active-episode' },
      (res) => {
        if (chrome.runtime.lastError) {
          if (note) note.textContent = 'Gagal menghubungi background ekstensi.';
          return;
        }
        if (res && res.ok) {
          lastEpisodeNote = `Episode ${res.episode} masuk antrean sinkron. Buka Dashboard Philia agar tersimpan.`;
          if (note) note.textContent = lastEpisodeNote;
          refresh();
        } else {
          if (note) note.textContent = (res && res.error) || 'Gagal menandai episode.';
        }
      }
    );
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
          autoAnkiReview: document.getElementById('optAnkiReview').checked,
          autoSyncBettermelon: document.getElementById('optBettermelonSync').checked,
          showHud: document.getElementById('optHud').checked,
        },
      },
      () => refresh()
    );
  };

  document.getElementById('optVideo').addEventListener('change', saveSettings);
  document.getElementById('optReading').addEventListener('change', saveSettings);
  document.getElementById('optAnkiReview').addEventListener('change', saveSettings);
  document.getElementById('optBettermelonSync').addEventListener('change', saveSettings);
  document.getElementById('optHud').addEventListener('change', saveSettings);

  const btnOptions = document.getElementById('btnOpenOptions');
  if (btnOptions) {
    btnOptions.addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
    });
  }
});

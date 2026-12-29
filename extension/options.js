(function () {
  'use strict';
  var core = window.PhiliaSubCore;
  if (!core) return;

  var settings = core.normalizeSubSettings(null);
  var trackingSettings = {
    autoVideo: true,
    autoReading: true,
    autoAnkiReview: true,
    autoSyncBettermelon: true,
    showHud: false,
  };
  var recordingKey = '';
  var dictPollTimer = null;
  var lastDictState = { status: 'idle', progressPct: 0, termCount: 0, revision: '', error: '' };

  var TAB_META = {
    lookup: {
      title: 'Lookup',
      subtitle: 'Kamus popup, kamus offline Jitendex JP-ID, dan target kartu Anki.',
      icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    },
    subtitle: {
      title: 'Subtitle',
      subtitle: 'Overlay interaktif YouTube, offset waktu, dan masker hardsub.',
      icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="14" x="3" y="5" rx="2"/><path d="M7 15h4m4 0h2M7 11h2m4 0h4"/></svg>',
    },
    style: {
      title: 'Gaya',
      subtitle: 'Font Jepang, ukuran, jarak huruf, latar, bayangan, dan outline subtitle.',
      icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" x2="15" y1="20" y2="20"/><line x1="12" x2="12" y1="4" y2="20"/></svg>',
    },
    tracking: {
      title: 'Tracking',
      subtitle: 'Pelacakan otomatis video, bacaan manga/novel, Anki, dan Bettermelon.',
      icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
    },
    shortcuts: {
      title: 'Pintasan',
      subtitle: 'Atur tombol cepat keyboard untuk mengendalikan subtitle di YouTube.',
      icon: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"/></svg>',
    },
  };

  var SHORTCUT_ITEMS = [
    { key: 'toggleSubtitle', label: 'Sembunyikan / tampilkan subtitle' },
    { key: 'toggleMask', label: 'Aktifkan / matikan masker subtitle' },
    { key: 'togglePanel', label: 'Buka / tutup panel transkrip' },
    { key: 'offsetMinus', label: 'Geser waktu −0.1 detik' },
    { key: 'offsetPlus', label: 'Geser waktu +0.1 detik' },
  ];

  function computeContrastInk(hex) {
    var clean = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#062e6f';
    var r = parseInt(clean.slice(0, 2), 16);
    var g = parseInt(clean.slice(2, 4), 16);
    var b = parseInt(clean.slice(4, 6), 16);
    var luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luma > 0.56 ? '#0f172a' : '#ffffff';
  }

  function hexToRgba(hex, alpha) {
    var clean = String(hex || '').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '';
    var r = parseInt(clean.slice(0, 2), 16);
    var g = parseInt(clean.slice(2, 4), 16);
    var b = parseInt(clean.slice(4, 6), 16);
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
  }

  function applyThemeObject(rawTheme) {
    if (!rawTheme || typeof rawTheme !== 'object') return;
    var root = document.documentElement;
    var isDark = rawTheme.darkMode !== false;
    root.setAttribute('data-theme', isDark ? 'dark' : 'light');

    if (typeof rawTheme.customAccentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawTheme.customAccentColor)) {
      root.style.setProperty('--accent', rawTheme.customAccentColor);
      root.style.setProperty('--accent-on', computeContrastInk(rawTheme.customAccentColor));
      root.style.setProperty('--accent-soft', hexToRgba(rawTheme.customAccentColor, isDark ? 0.14 : 0.11));
    }
    if (isDark && typeof rawTheme.customBgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawTheme.customBgColor)) {
      root.style.setProperty('--bg', rawTheme.customBgColor);
    }
    if (isDark && typeof rawTheme.customCardColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawTheme.customCardColor)) {
      root.style.setProperty('--surface', rawTheme.customCardColor);
    }
  }

  function applyActiveTheme() {
    try {
      var rawLocal = localStorage.getItem('immersiontrack_appearance_v2');
      if (rawLocal) {
        applyThemeObject(JSON.parse(rawLocal));
      }
    } catch (_) {}
    try {
      chrome.storage.local.get(['immersiontrack_appearance_v2', 'philia_theme'], function (res) {
        if (chrome.runtime.lastError || !res) return;
        var candidate = res.immersiontrack_appearance_v2 || res.philia_theme;
        if (typeof candidate === 'string') {
          try {
            candidate = JSON.parse(candidate);
          } catch (_) {
            candidate = null;
          }
        }
        if (candidate && typeof candidate === 'object') {
          applyThemeObject(candidate);
        }
      });
    } catch (_) {}
  }

  function save(patch) {
    settings = core.normalizeSubSettings(Object.assign({}, settings, patch));
    var payload = {};
    payload[core.STORAGE_KEY] = settings;
    chrome.storage.local.set(payload, function () {
      var note = document.getElementById('saveNote');
      if (note) note.textContent = 'Perubahan tersimpan otomatis';
    });
    render();
  }

  function saveTracking(patch) {
    trackingSettings = Object.assign({}, trackingSettings, patch);
    chrome.runtime.sendMessage({ type: 'philia-update-settings', settings: patch });
    var note = document.getElementById('saveNote');
    if (note) note.textContent = 'Perubahan tersimpan otomatis';
  }

  function refreshStatus(onDone) {
    var dotP = document.getElementById('dotPhilia');
    var txtP = document.getElementById('txtPhilia');
    var dotA = document.getElementById('dotAnki');
    var txtA = document.getElementById('txtAnki');
    var btnRef = document.getElementById('btnRefreshStatus');
    var bridgeEl = document.getElementById('bridgeEndpoint');

    txtP.textContent = 'Mengecek...';
    txtA.textContent = 'Mengecek...';
    if (btnRef) btnRef.classList.add('spinning');

    chrome.runtime.sendMessage({ type: 'philia-check-status' }, function (res) {
      if (btnRef) btnRef.classList.remove('spinning');
      if (chrome.runtime.lastError || !res || !res.ok) {
        dotP.className = 'dot off';
        txtP.textContent = 'Tidak aktif';
        dotA.className = 'dot off';
        txtA.textContent = 'Tidak aktif';
        if (typeof onDone === 'function') onDone(null);
        return;
      }
      var verEl = document.getElementById('extVer');
      if (verEl) verEl.textContent = 'v' + (res.version || '2.7.4');
      dotP.className = 'dot ' + (res.philiaConnected ? 'ok' : 'off');
      txtP.textContent = res.philiaConnected ? 'Terhubung' : 'Tab tertutup';
      dotA.className = 'dot ' + (res.ankiConnected ? 'ok' : 'off');
      txtA.textContent = res.ankiConnected ? 'Terhubung' : 'Offline';
      if (bridgeEl) {
        bridgeEl.textContent = res.ankiConnected
          ? '127.0.0.1:8765 · 127.0.0.1:8766'
          : '127.0.0.1:8765 (offline) · :8766';
      }

      fillSelect('optAnkiDeck', res.decks || [], settings.ankiDeck);
      fillSelect('optAnkiModel', res.models || [], settings.ankiModel);
      if (typeof onDone === 'function') onDone(res);
    });
    refreshDictStatus();
  }

  function renderDictStatus(dict) {
    var txt = document.getElementById('txtDictStatus');
    var btn = document.getElementById('btnInstallDict');
    var progWrap = document.getElementById('dictProgressWrap');
    var progBar = document.getElementById('dictProgressBar');
    if (!txt || !btn) return;
    lastDictState = dict || { status: 'idle', progressPct: 0, termCount: 0, revision: '', error: '' };
    var st = lastDictState.status;
    var pct = Math.max(0, Math.min(100, Number(lastDictState.progressPct) || 0));

    if (progWrap && progBar) {
      var showProg = st === 'downloading' || st === 'indexing';
      progWrap.classList.toggle('active', showProg);
      progBar.style.width = pct + '%';
    }

    if (st === 'ready') {
      var cnt = Number(lastDictState.termCount) || 0;
      var rev = lastDictState.revision ? ' · ' + lastDictState.revision : '';
      txt.textContent = 'Terpasang · ' + cnt.toLocaleString('id-ID') + ' entri' + rev;
      btn.disabled = false;
      btn.textContent = 'Perbarui';
      stopDictPoll();
    } else if (st === 'downloading') {
      txt.textContent = 'Mengunduh Jitendex JP-ID... ' + pct + '%';
      btn.disabled = true;
      btn.textContent = 'Mengunduh...';
      startDictPoll();
    } else if (st === 'indexing') {
      txt.textContent = 'Mengindeks kamus offline... ' + pct + '%';
      btn.disabled = true;
      btn.textContent = 'Mengindeks...';
      startDictPoll();
    } else if (st === 'error') {
      txt.textContent = 'Gagal: ' + (lastDictState.error || 'tidak diketahui');
      btn.disabled = false;
      btn.textContent = 'Coba lagi';
      stopDictPoll();
    } else {
      txt.textContent = 'Belum dipasang. Klik untuk mengunduh kamus Bahasa Indonesia.';
      btn.disabled = false;
      btn.textContent = 'Pasang';
      stopDictPoll();
    }
  }

  function stopDictPoll() {
    if (dictPollTimer) {
      clearTimeout(dictPollTimer);
      dictPollTimer = null;
    }
  }

  function startDictPoll() {
    if (dictPollTimer) return;
    dictPollTimer = setTimeout(function () {
      dictPollTimer = null;
      refreshDictStatus();
    }, 1500);
  }

  function refreshDictStatus() {
    var txt = document.getElementById('txtDictStatus');
    chrome.runtime.sendMessage({ type: 'philia-dict-status' }, function (res) {
      if (chrome.runtime.lastError || !res || !res.ok) {
        if (txt) txt.textContent = 'Status kamus tidak terbaca.';
        stopDictPoll();
        return;
      }
      renderDictStatus(res.dict);
    });
  }

  function fillSelect(id, options, selected) {
    var sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = '';
    var autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = 'Otomatis';
    sel.appendChild(autoOpt);
    options.forEach(function (val) {
      var opt = document.createElement('option');
      opt.value = val;
      opt.textContent = val;
      sel.appendChild(opt);
    });
    if (selected && !options.includes(selected)) {
      var custom = document.createElement('option');
      custom.value = selected;
      custom.textContent = selected;
      sel.appendChild(custom);
    }
    sel.value = selected || '';
  }

  function renderPreview() {
    var pill = document.getElementById('previewPill');
    if (!pill) return;
    pill.style.fontFamily = core.FONT_STACKS[settings.font] || core.FONT_STACKS.default;
    pill.style.fontSize = Math.round(22 * (settings.fontScale / 100)) + 'px';
    pill.style.letterSpacing = settings.letterSpacing + 'em';
    pill.style.textShadow = core.SHADOW_CSS[settings.shadow] || core.SHADOW_CSS.soft;
    pill.style.webkitTextStroke =
      settings.outlineWidth > 0 ? settings.outlineWidth * 2 + 'px #000000' : '0px transparent';
    pill.classList.toggle('with-bg', Boolean(settings.showBackground));
  }

  function renderShortcuts() {
    var wrap = document.getElementById('shortcutRows');
    if (!wrap) return;
    wrap.innerHTML = '';
    SHORTCUT_ITEMS.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'row';
      var info = document.createElement('div');
      info.className = 'row-info';
      var lbl = document.createElement('div');
      lbl.className = 'row-label';
      lbl.textContent = item.label;
      info.appendChild(lbl);

      var btn = document.createElement('button');
      btn.type = 'button';
      var isRec = recordingKey === item.key;
      btn.className = 'key-btn' + (isRec ? ' recording' : '');
      btn.textContent = isRec ? 'Tekan...' : core.formatShortcutCode(settings.shortcuts[item.key]);
      btn.addEventListener('click', function () {
        recordingKey = isRec ? '' : item.key;
        renderShortcuts();
      });

      row.appendChild(info);
      row.appendChild(btn);
      wrap.appendChild(row);
    });
  }

  function render() {
    document.getElementById('optLookupEnabled').checked = settings.lookupEnabled;
    document.getElementById('optHoverSub').checked = settings.hoverLookupSubtitle;
    document.getElementById('optShiftHover').checked = settings.shiftHoverWebpage;
    document.getElementById('optAutoPause').checked = settings.autoPauseOnLookup;
    document.getElementById('optAutoResume').checked = settings.autoResumeOnClose;
    document.getElementById('optAutoAudio').checked = settings.autoPlayAudio;
    document.getElementById('optAnkiDeck').value = settings.ankiDeck || '';
    document.getElementById('optAnkiModel').value = settings.ankiModel || '';

    document.getElementById('optOverlayEnabled').checked = settings.overlayEnabled;
    document.getElementById('optReplaceNative').checked = settings.replaceNative;
    document.getElementById('optMergeAsr').checked = settings.mergeAsr;
    document.getElementById('optHideSub').checked = settings.hideSubtitle;
    document.getElementById('valOffsetMs').textContent = core.formatOffsetSec(settings.offsetMs || 0) + 's';

    document.getElementById('optStudyTrack').checked = trackingSettings.autoVideo;
    document.getElementById('optTrackReading').checked = trackingSettings.autoReading;
    document.getElementById('optTrackAnki').checked = trackingSettings.autoAnkiReview;
    document.getElementById('optSyncBettermelon').checked = trackingSettings.autoSyncBettermelon;
    document.getElementById('optShowHud').checked = trackingSettings.showHud;

    document.getElementById('optMaskEnabled').checked = settings.maskEnabled;
    document.getElementById('optMaskBlur').value = String(settings.maskBlur);
    document.getElementById('valMaskBlur').textContent = settings.maskBlur + 'px';
    document.getElementById('optMaskOpacity').value = String(settings.maskOpacity);
    document.getElementById('valMaskOpacity').textContent = settings.maskOpacity + '%';
    document.getElementById('rowMaskBlur').style.display = settings.maskMode === 'blur' ? 'flex' : 'none';
    document.getElementById('rowMaskOpacity').style.display = settings.maskMode === 'solid' ? 'flex' : 'none';
    document.querySelectorAll('#segMaskMode .seg-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-val') === settings.maskMode);
    });

    document.getElementById('optFontScale').value = String(settings.fontScale);
    document.getElementById('valFontScale').textContent = settings.fontScale + '%';
    document.getElementById('optLetterSpacing').value = String(settings.letterSpacing);
    document.getElementById('valLetterSpacing').textContent =
      Math.abs(settings.letterSpacing) < 0.005 ? 'Normal' : settings.letterSpacing.toFixed(2) + 'em';
    document.getElementById('optShowBg').checked = settings.showBackground;
    document.getElementById('optOutline').value = String(settings.outlineWidth);
    document.getElementById('valOutline').textContent = settings.outlineWidth + 'px';

    document.querySelectorAll('#segFont .seg-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-val') === settings.font);
    });
    document.querySelectorAll('#segShadow .seg-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-val') === settings.shadow);
    });

    renderPreview();
    renderShortcuts();
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tab = btn.getAttribute('data-tab');
        var meta = TAB_META[tab] || TAB_META.lookup;
        document.querySelectorAll('.nav-btn').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        document.querySelectorAll('.tab-panel').forEach(function (p) {
          p.classList.toggle('active', p.id === 'tab-' + tab);
        });
        var titleEl = document.getElementById('pageTitle');
        var subEl = document.getElementById('pageSubtitle');
        var iconEl = document.getElementById('pageIcon');
        if (titleEl) titleEl.textContent = meta.title;
        if (subEl) subEl.textContent = meta.subtitle;
        if (iconEl) iconEl.innerHTML = meta.icon;
      });
    });

    // Collapsible Opsi lanjutan in Lookup
    var btnMoreLookup = document.getElementById('btnMoreLookup');
    var moreLookupPanel = document.getElementById('moreLookupPanel');
    if (btnMoreLookup && moreLookupPanel) {
      btnMoreLookup.addEventListener('click', function () {
        var isOpen = moreLookupPanel.classList.toggle('open');
        btnMoreLookup.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      });
    }

    // Font buttons
    var segFont = document.getElementById('segFont');
    core.FONT_OPTIONS.forEach(function (opt) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn';
      b.setAttribute('data-val', opt.id);
      b.style.fontFamily = opt.stack;
      b.textContent = opt.label;
      b.addEventListener('click', function () {
        save({ font: opt.id });
      });
      segFont.appendChild(b);
    });

    document.getElementById('btnRefreshStatus').addEventListener('click', function () {
      refreshStatus();
    });

    var btnTestAnki = document.getElementById('btnTestAnki');
    var txtAnkiTest = document.getElementById('txtAnkiTest');
    if (btnTestAnki && txtAnkiTest) {
      btnTestAnki.addEventListener('click', function () {
        txtAnkiTest.hidden = false;
        txtAnkiTest.className = 'inline-status';
        txtAnkiTest.textContent = 'Menguji koneksi ke AnkiConnect...';
        refreshStatus(function (res) {
          if (res && res.ankiConnected) {
            txtAnkiTest.className = 'inline-status ok';
            var deckCount = Array.isArray(res.decks) ? res.decks.length : 0;
            txtAnkiTest.textContent = 'Terhubung · ' + deckCount + ' deck ditemukan.';
          } else {
            txtAnkiTest.className = 'inline-status err';
            txtAnkiTest.textContent = 'Offline — pastikan Anki Desktop & AnkiConnect terbuka.';
          }
        });
      });
    }

    var btnInstallDict = document.getElementById('btnInstallDict');
    if (btnInstallDict) {
      btnInstallDict.addEventListener('click', function () {
        var force = lastDictState && lastDictState.status === 'ready';
        btnInstallDict.disabled = true;
        btnInstallDict.textContent = 'Menyiapkan...';
        chrome.runtime.sendMessage({ type: 'philia-dict-install', force: force }, function (res) {
          if (chrome.runtime.lastError || !res || !res.ok) {
            renderDictStatus({
              status: 'error',
              error: (res && res.error) || 'Gagal memulai unduhan',
            });
            return;
          }
          renderDictStatus(res.dict);
        });
      });
    }

    // Subtitle/Lookup/Mask switches
    var boolBindings = [
      ['optLookupEnabled', 'lookupEnabled'],
      ['optHoverSub', 'hoverLookupSubtitle'],
      ['optShiftHover', 'shiftHoverWebpage'],
      ['optAutoPause', 'autoPauseOnLookup'],
      ['optAutoResume', 'autoResumeOnClose'],
      ['optAutoAudio', 'autoPlayAudio'],
      ['optOverlayEnabled', 'overlayEnabled'],
      ['optReplaceNative', 'replaceNative'],
      ['optMergeAsr', 'mergeAsr'],
      ['optHideSub', 'hideSubtitle'],
      ['optMaskEnabled', 'maskEnabled'],
      ['optShowBg', 'showBackground'],
    ];
    boolBindings.forEach(function (pair) {
      document.getElementById(pair[0]).addEventListener('change', function (e) {
        var p = {};
        p[pair[1]] = e.target.checked;
        save(p);
      });
    });

    // Global tracking switches (background.js settings)
    var trackingBindings = [
      ['optStudyTrack', 'autoVideo'],
      ['optTrackReading', 'autoReading'],
      ['optTrackAnki', 'autoAnkiReview'],
      ['optSyncBettermelon', 'autoSyncBettermelon'],
      ['optShowHud', 'showHud'],
    ];
    trackingBindings.forEach(function (pair) {
      document.getElementById(pair[0]).addEventListener('change', function (e) {
        var p = {};
        p[pair[1]] = e.target.checked;
        saveTracking(p);
      });
    });

    // Offset buttons
    document.getElementById('btnOffsetMinus').addEventListener('click', function () {
      save({ offsetMs: (settings.offsetMs || 0) - 100 });
    });
    document.getElementById('btnOffsetPlus').addEventListener('click', function () {
      save({ offsetMs: (settings.offsetMs || 0) + 100 });
    });
    document.getElementById('btnResetOffset').addEventListener('click', function () {
      save({ offsetMs: 0 });
    });

    document.getElementById('optAnkiDeck').addEventListener('change', function (e) {
      save({ ankiDeck: e.target.value });
    });
    document.getElementById('optAnkiModel').addEventListener('change', function (e) {
      save({ ankiModel: e.target.value });
    });

    document.querySelectorAll('#segMaskMode .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        save({ maskMode: b.getAttribute('data-val') });
      });
    });
    document.querySelectorAll('#segShadow .seg-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        save({ shadow: b.getAttribute('data-val') });
      });
    });

    document.getElementById('optMaskBlur').addEventListener('input', function (e) {
      save({ maskBlur: Number(e.target.value) });
    });
    document.getElementById('optMaskOpacity').addEventListener('input', function (e) {
      save({ maskOpacity: Number(e.target.value) });
    });
    document.getElementById('optFontScale').addEventListener('input', function (e) {
      save({ fontScale: Number(e.target.value) });
    });
    document.getElementById('optLetterSpacing').addEventListener('input', function (e) {
      save({ letterSpacing: Number(e.target.value) });
    });
    document.getElementById('optOutline').addEventListener('input', function (e) {
      save({ outlineWidth: Number(e.target.value) });
    });

    document.getElementById('btnResetMask').addEventListener('click', function () {
      save({ maskRect: core.DEFAULT_MASK_RECT });
    });
    document.getElementById('btnResetStyle').addEventListener('click', function () {
      save({
        font: 'default',
        fontScale: 100,
        letterSpacing: 0,
        showBackground: true,
        shadow: 'soft',
        outlineWidth: 0,
      });
    });
    document.getElementById('btnResetShortcuts').addEventListener('click', function () {
      save({ shortcuts: core.DEFAULT_SHORTCUTS });
    });

    document.addEventListener('keydown', function (e) {
      if (!recordingKey) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        recordingKey = '';
        renderShortcuts();
        return;
      }
      var nextSc = Object.assign({}, settings.shortcuts);
      nextSc[recordingKey] = e.code;
      recordingKey = '';
      save({ shortcuts: nextSc });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    applyActiveTheme();
    try {
      var manifestVer = chrome.runtime.getManifest && chrome.runtime.getManifest().version;
      if (manifestVer) {
        var verEl = document.getElementById('extVer');
        if (verEl) verEl.textContent = 'v' + manifestVer;
      }
    } catch (_) {}
    bindEvents();
    chrome.storage.local.get([core.STORAGE_KEY], function (res) {
      if (res && res[core.STORAGE_KEY]) {
        settings = core.normalizeSubSettings(res[core.STORAGE_KEY]);
      }
      render();
      refreshStatus();
    });
    chrome.runtime.sendMessage({ type: 'philia-get-live-state' }, function (res) {
      if (!chrome.runtime.lastError && res && res.settings) {
        trackingSettings = {
          autoVideo: res.settings.autoVideo !== false,
          autoReading: res.settings.autoReading !== false,
          autoAnkiReview: res.settings.autoAnkiReview !== false,
          autoSyncBettermelon: res.settings.autoSyncBettermelon !== false,
          showHud: res.settings.showHud === true,
        };
        render();
      }
    });
  });
})();

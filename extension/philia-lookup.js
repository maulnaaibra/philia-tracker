/* Philia Tracker — Dictionary Lookup Popup (Shadow DOM, Fullscreen-aware)
 * Material 3 Neutral Dark (#1e1f20 / #333537 / #a8c7fa).
 * Tidak aktif di philiatracker.my.id / localhost supaya tidak pernah bentrok dobel.
 */
(function () {
  'use strict';
  if (window !== window.top) return;

  var host = location.hostname.toLowerCase();
  if (
    /(^|\.)philiatracker\.my\.id$/i.test(host) ||
    host === 'localhost' ||
    host === '127.0.0.1'
  ) {
    return;
  }

  var core = window.PhiliaSubCore;
  if (!core) return;

  var HOST_ID = 'philia-lookup-host';
  var JP_CHAR_RE = /[\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/;

  var settings = core.normalizeSubSettings(null);
  var shadowHost = null;
  var shadow = null;
  var popupEl = null;
  var isOpenFlag = false;
  var pausedVideoRef = null;
  var currentEntry = null;
  var currentSentence = '';
  var currentSourceTitle = '';
  var currentAudioUrl = '';
  var currentAudioObj = null;
  var hoverCloseTimer = null;
  var openedByHover = false;
  var lastQueryToken = 0;

  var segmenter = null;
  try {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
    }
  } catch (_) {}

  function getParentTarget() {
    var fs = null;
    try {
      fs = document.fullscreenElement || null;
    } catch (_) {}
    if (fs && String(fs.tagName || '').toUpperCase() !== 'VIDEO') return fs;
    return document.documentElement || document.body;
  }

  function ensurePopup() {
    var parent = getParentTarget();
    if (!shadowHost) {
      shadowHost = document.createElement('div');
      shadowHost.id = HOST_ID;
      shadowHost.style.cssText =
        'position:fixed;inset:0;width:0;height:0;overflow:visible;z-index:2147483646;pointer-events:none;';
      shadow = shadowHost.attachShadow({ mode: 'open' });
      shadow.innerHTML = [
        '<style>',
        ':host{all:initial;font-family:"Inter","Noto Sans JP",system-ui,sans-serif;}',
        '.popup{',
        '  position:fixed;width:320px;max-width:calc(100vw - 24px);max-height:360px;',
        '  display:flex;flex-direction:column;pointer-events:auto;',
        '  background:#1e1f20;color:#e3e3e3;border:1px solid #333537;border-radius:12px;',
        '  box-shadow:0 12px 32px rgba(0,0,0,0.58);overflow:hidden;font-size:13px;line-height:1.45;',
        '  box-sizing:border-box;',
        '}',
        '.popup *{box-sizing:border-box;}',
        '.head{',
        '  display:flex;align-items:flex-start;justify-content:space-between;gap:8px;',
        '  padding:12px 12px 10px;border-bottom:1px solid #2b2d30;',
        '}',
        '.head-left{min-width:0;flex:1;}',
        '.reading{font-size:11.5px;color:#a8c7fa;margin-bottom:2px;font-family:"Noto Sans JP","Inter",sans-serif;}',
        '.word-row{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;}',
        '.word{font-size:20px;font-weight:600;color:#e3e3e3;font-family:"Noto Sans JP","Inter",sans-serif;line-height:1.25;}',
        '.jlpt{',
        '  font-size:10.5px;font-weight:600;color:#c4c7c5;background:#282a2c;',
        '  border:1px solid #333537;border-radius:6px;padding:1px 6px;',
        '}',
        '.actions{display:flex;align-items:center;gap:4px;flex-shrink:0;}',
        '.btn-icon{',
        '  width:28px;height:28px;border:1px solid transparent;border-radius:8px;',
        '  background:transparent;color:#c4c7c5;cursor:pointer;display:inline-flex;',
        '  align-items:center;justify-content:center;padding:0;transition:background .15s,color .15s;',
        '}',
        '.btn-icon:hover{background:#282a2c;color:#e3e3e3;}',
        '.btn-anki{',
        '  height:28px;padding:0 9px;border-radius:8px;border:1px solid #333537;',
        '  background:#282a2c;color:#a8c7fa;font-size:11.5px;font-weight:600;',
        '  cursor:pointer;white-space:nowrap;transition:background .15s;',
        '}',
        '.btn-anki:hover{background:#333537;}',
        '.btn-anki:disabled{opacity:.55;cursor:default;}',
        '.body{padding:10px 12px 12px;overflow-y:auto;flex:1;min-height:0;}',
        '.body::-webkit-scrollbar{width:6px;}',
        '.body::-webkit-scrollbar-thumb{background:#333537;border-radius:99px;}',
        '.pos{font-size:11px;color:#8e918f;margin-bottom:4px;}',
        '.gloss-list{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:4px;}',
        '.gloss-id{color:#e3e3e3;font-size:13px;}',
        '.gloss-en{color:#8e918f;font-size:11.5px;margin-top:2px;}',
        '.entry{padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid #2b2d30;}',
        '.entry:last-child{padding-bottom:0;margin-bottom:0;border-bottom:none;}',
        '.alt-head{display:flex;align-items:baseline;gap:6px;margin-bottom:3px;}',
        '.alt-word{font-size:14px;font-weight:600;color:#e3e3e3;font-family:"Noto Sans JP","Inter",sans-serif;}',
        '.alt-read{font-size:11.5px;color:#a8c7fa;font-family:"Noto Sans JP","Inter",sans-serif;}',
        '.state{color:#8e918f;font-size:12.5px;padding:10px 0;}',
        '.toast{',
        '  padding:6px 12px;border-top:1px solid #2b2d30;font-size:11.5px;color:#c4c7c5;background:#18191b;',
        '}',
        '.toast.err{color:#f2b8b5;}',
        '.toast.ok{color:#81c995;}',
        '</style>',
        '<div class="popup" id="popup" role="dialog" aria-label="Kamus Philia">',
        '  <div class="head">',
        '    <div class="head-left">',
        '      <div class="reading" id="reading"></div>',
        '      <div class="word-row">',
        '        <span class="word" id="word"></span>',
        '        <span class="jlpt" id="jlpt" hidden></span>',
        '      </div>',
        '    </div>',
        '    <div class="actions">',
        '      <button type="button" class="btn-icon" id="btnAudio" title="Putar audio" aria-label="Putar audio">',
        '        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>',
        '      </button>',
        '      <button type="button" class="btn-anki" id="btnAnki" title="Simpan ke Anki">+ Anki</button>',
        '      <button type="button" class="btn-icon" id="btnClose" title="Tutup" aria-label="Tutup">',
        '        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
        '      </button>',
        '    </div>',
        '  </div>',
        '  <div class="body" id="body"><div class="state">Mencari...</div></div>',
        '  <div class="toast" id="toast" hidden></div>',
        '</div>',
      ].join('');

      popupEl = shadow.getElementById('popup');

      // Stop event leaking to YouTube / host players
      ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'dblclick', 'keydown', 'keyup', 'wheel'].forEach(
        function (evt) {
          popupEl.addEventListener(evt, function (e) {
            e.stopPropagation();
          });
        }
      );

      popupEl.addEventListener('pointerenter', function () {
        if (hoverCloseTimer) {
          clearTimeout(hoverCloseTimer);
          hoverCloseTimer = null;
        }
      });
      popupEl.addEventListener('pointerleave', function () {
        if (openedByHover) {
          scheduleHoverClose();
        }
      });

      shadow.getElementById('btnClose').addEventListener('click', function () {
        close();
      });
      shadow.getElementById('btnAudio').addEventListener('click', function () {
        if (!currentEntry) return;
        playWordAudio(currentEntry.word || currentEntry.reading, currentEntry.reading);
      });
      shadow.getElementById('btnAnki').addEventListener('click', function () {
        mineCurrentToAnki();
      });
    }

    if (parent && shadowHost.parentNode !== parent) {
      parent.appendChild(shadowHost);
    }
    return popupEl;
  }

  function showToast(text, kind) {
    if (!shadow) return;
    var el = shadow.getElementById('toast');
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = text;
    el.className = 'toast' + (kind ? ' ' + kind : '');
  }

  function positionPopup(rect) {
    var el = ensurePopup();
    var vw = window.innerWidth || 1280;
    var vh = window.innerHeight || 720;
    var w = Math.min(320, vw - 24);
    var h = Math.min(340, vh - 24);
    var r = rect || { left: vw / 2, right: vw / 2, top: vh / 2, bottom: vh / 2 };
    var left = Math.max(12, Math.min(vw - w - 12, r.left - 8));
    var top;
    if (r.top > h + 20) {
      top = r.top - h - 10;
    } else if (vh - r.bottom > h + 20) {
      top = r.bottom + 10;
    } else {
      top = Math.max(12, Math.min(vh - h - 12, r.top - h / 2));
    }
    el.style.width = w + 'px';
    el.style.maxHeight = h + 'px';
    el.style.left = Math.round(left) + 'px';
    el.style.top = Math.round(top) + 'px';
  }

  function playFallbackTts(text) {
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(String(text || ''));
        u.lang = 'ja-JP';
        u.rate = 0.95;
        window.speechSynthesis.speak(u);
      }
    } catch (_) {}
  }

  function playWordAudio(term, reading) {
    var cleanTerm = String(term || '').trim();
    if (!cleanTerm) return;
    if (currentAudioObj) {
      try {
        currentAudioObj.pause();
      } catch (_) {}
      currentAudioObj = null;
    }
    try {
      chrome.runtime.sendMessage(
        { type: 'philia-audio-lookup', term: cleanTerm, reading: reading || cleanTerm },
        function (res) {
          if (chrome.runtime.lastError || !res || !res.ok || !res.audioUrl) {
            playFallbackTts(reading || cleanTerm);
            return;
          }
          currentAudioUrl = res.audioUrl;
          try {
            var audio = new Audio(res.audioUrl);
            currentAudioObj = audio;
            audio.play().catch(function () {
              playFallbackTts(reading || cleanTerm);
            });
          } catch (_) {
            playFallbackTts(reading || cleanTerm);
          }
        }
      );
    } catch (_) {
      playFallbackTts(reading || cleanTerm);
    }
  }

  function renderEntries(entries, query) {
    if (!shadow) return;
    var wordEl = shadow.getElementById('word');
    var readingEl = shadow.getElementById('reading');
    var jlptEl = shadow.getElementById('jlpt');
    var bodyEl = shadow.getElementById('body');
    var btnAnki = shadow.getElementById('btnAnki');
    bodyEl.innerHTML = '';

    if (!Array.isArray(entries) || !entries.length) {
      currentEntry = { word: query, reading: '', meanings: [] };
      wordEl.textContent = query;
      readingEl.textContent = '';
      jlptEl.hidden = true;
      btnAnki.disabled = true;
      var empty = document.createElement('div');
      empty.className = 'state';
      empty.textContent = 'Arti belum ditemukan.';
      bodyEl.appendChild(empty);
      return;
    }

    var first = entries[0];
    currentEntry = first;
    currentAudioUrl = '';
    wordEl.textContent = first.word || first.reading || query;
    readingEl.textContent = first.reading && first.reading !== first.word ? first.reading : '';
    if (first.jlpt) {
      jlptEl.hidden = false;
      jlptEl.textContent = String(first.jlpt).toUpperCase().replace(/^JLPT-?/, '');
    } else {
      jlptEl.hidden = true;
    }
    btnAnki.disabled = false;
    btnAnki.textContent = '+ Anki';

    entries.slice(0, 4).forEach(function (entry, idx) {
      var wrap = document.createElement('div');
      wrap.className = 'entry';

      if (idx > 0) {
        var ah = document.createElement('div');
        ah.className = 'alt-head';
        var aw = document.createElement('span');
        aw.className = 'alt-word';
        aw.textContent = entry.word || entry.reading || '';
        ah.appendChild(aw);
        if (entry.reading && entry.reading !== entry.word) {
          var ar = document.createElement('span');
          ar.className = 'alt-read';
          ar.textContent = entry.reading;
          ah.appendChild(ar);
        }
        wrap.appendChild(ah);
      }

      if (Array.isArray(entry.partsOfSpeech) && entry.partsOfSpeech.length) {
        var pos = document.createElement('div');
        pos.className = 'pos';
        pos.textContent = entry.partsOfSpeech.slice(0, 3).join(' · ');
        wrap.appendChild(pos);
      }

      var list = document.createElement('ol');
      list.className = 'gloss-list';
      var meanings = Array.isArray(entry.meanings) && entry.meanings.length
        ? entry.meanings
        : entry.englishMeanings || [];
      meanings.slice(0, 4).forEach(function (m) {
        var li = document.createElement('li');
        var idSpan = document.createElement('div');
        idSpan.className = 'gloss-id';
        idSpan.textContent = m;
        li.appendChild(idSpan);
        list.appendChild(li);
      });
      wrap.appendChild(list);

      if (
        entry.englishMeanings &&
        entry.englishMeanings.length &&
        entry.meanings &&
        entry.meanings.length &&
        entry.englishMeanings[0] !== entry.meanings[0]
      ) {
        var en = document.createElement('div');
        en.className = 'gloss-en';
        en.textContent = entry.englishMeanings.slice(0, 2).join('; ');
        wrap.appendChild(en);
      }

      bodyEl.appendChild(wrap);
    });

    if (settings.autoPlayAudio) {
      playWordAudio(first.word || first.reading, first.reading);
    }
  }

  function mineCurrentToAnki() {
    if (!currentEntry || !shadow) return;
    var btn = shadow.getElementById('btnAnki');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
    showToast('');
    var meanings = Array.isArray(currentEntry.meanings) && currentEntry.meanings.length
      ? currentEntry.meanings
      : currentEntry.englishMeanings || [];
    try {
      chrome.runtime.sendMessage(
        {
          type: 'philia-mine-anki',
          payload: {
            word: currentEntry.word || currentEntry.reading || '',
            reading: currentEntry.reading || '',
            meaning: meanings.slice(0, 4).join('; '),
            sentence: currentSentence || '',
            sourceTitle: currentSourceTitle || document.title || '',
            audioUrl: currentAudioUrl || '',
            deck: settings.ankiDeck || '',
            model: settings.ankiModel || '',
          },
        },
        function (res) {
          if (chrome.runtime.lastError || !res || !res.ok) {
            btn.disabled = false;
            btn.textContent = '+ Anki';
            showToast((res && res.error) || 'Gagal terhubung ke AnkiConnect.', 'err');
            return;
          }
          btn.textContent = 'Tersimpan';
          showToast(
            res.audioStored ? 'Masuk ke Anki lengkap dengan audio.' : 'Masuk ke Anki.',
            'ok'
          );
        }
      );
    } catch (_) {
      btn.disabled = false;
      btn.textContent = '+ Anki';
      showToast('Koneksi ekstensi terputus.', 'err');
    }
  }

  function scheduleHoverClose() {
    if (hoverCloseTimer) clearTimeout(hoverCloseTimer);
    hoverCloseTimer = setTimeout(function () {
      close();
    }, 260);
  }

  function openAt(opts) {
    if (!settings.lookupEnabled) return;
    var text = String((opts && opts.text) || '').trim();
    if (!text) return;
    if (hoverCloseTimer) {
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = null;
    }

    openedByHover = Boolean(opts.byHover);
    currentSentence = String(opts.sentence || '').trim();
    currentSourceTitle = String(opts.sourceTitle || document.title || '').trim();

    var videoEl = opts.videoEl || null;
    if (settings.autoPauseOnLookup && videoEl && !videoEl.paused && !videoEl.ended) {
      try {
        videoEl.pause();
        pausedVideoRef = videoEl;
      } catch (_) {}
    }

    ensurePopup();
    isOpenFlag = true;
    shadowHost.style.display = 'block';
    shadow.getElementById('word').textContent = text;
    shadow.getElementById('reading').textContent = '';
    shadow.getElementById('jlpt').hidden = true;
    shadow.getElementById('btnAnki').disabled = true;
    shadow.getElementById('btnAnki').textContent = '+ Anki';
    shadow.getElementById('body').innerHTML = '<div class="state">Mencari...</div>';
    showToast('');
    positionPopup(opts.rect);

    var token = ++lastQueryToken;
    var candidates = core.deinflectJapanese(text);
    try {
      chrome.runtime.sendMessage(
        { type: 'philia-dict-lookup', text: text, candidates: candidates },
        function (res) {
          if (token !== lastQueryToken || !isOpenFlag) return;
          if (chrome.runtime.lastError || !res || !res.ok) {
            renderEntries([], text);
            showToast((res && res.error) || 'Lookup gagal.', 'err');
            return;
          }
          renderEntries(res.entries || [], text);
        }
      );
    } catch (_) {
      if (token === lastQueryToken) renderEntries([], text);
    }
  }

  function close() {
    if (hoverCloseTimer) {
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = null;
    }
    if (!isOpenFlag) return;
    isOpenFlag = false;
    openedByHover = false;
    if (currentAudioObj) {
      try {
        currentAudioObj.pause();
      } catch (_) {}
      currentAudioObj = null;
    }
    if (shadowHost) {
      shadowHost.style.display = 'none';
    }
    if (settings.autoResumeOnClose && pausedVideoRef) {
      var v = pausedVideoRef;
      pausedVideoRef = null;
      try {
        var p = v.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (_) {}
    } else {
      pausedVideoRef = null;
    }
  }

  function updateSettings(next) {
    settings = core.normalizeSubSettings(next);
  }

  function loadSettings() {
    try {
      chrome.storage.local.get([core.STORAGE_KEY], function (res) {
        if (res && res[core.STORAGE_KEY]) {
          settings = core.normalizeSubSettings(res[core.STORAGE_KEY]);
        }
      });
    } catch (_) {}
  }

  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === 'local' && changes[core.STORAGE_KEY]) {
        settings = core.normalizeSubSettings(changes[core.STORAGE_KEY].newValue);
      }
    });
  } catch (_) {}

  document.addEventListener('fullscreenchange', function () {
    if (shadowHost && isOpenFlag) {
      var parent = getParentTarget();
      if (parent && shadowHost.parentNode !== parent) {
        parent.appendChild(shadowHost);
      }
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpenFlag) {
      close();
    }
  });

  document.addEventListener(
    'pointerdown',
    function (e) {
      if (!isOpenFlag || !shadowHost) return;
      var path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.indexOf(shadowHost) >= 0) return;
      if (e.target && e.target.id === 'philia-yt-shadow-host') return;
      close();
    },
    true
  );

  // Shift + hover lookup on general webpages
  var hoverTimer = null;
  var lastHoverKey = '';

  function extractJapaneseWordAtPoint(clientX, clientY) {
    var node = null;
    var offset = 0;
    try {
      if (document.caretPositionFromPoint) {
        var cp = document.caretPositionFromPoint(clientX, clientY);
        if (cp) {
          node = cp.offsetNode;
          offset = cp.offset;
        }
      } else if (document.caretRangeFromPoint) {
        var cr = document.caretRangeFromPoint(clientX, clientY);
        if (cr) {
          node = cr.startContainer;
          offset = cr.startOffset;
        }
      }
    } catch (_) {}
    if (!node || node.nodeType !== 3) return null;
    var parentEl = node.parentElement;
    if (!parentEl) return null;
    if (parentEl.closest('#philia-yt-shadow-host, #philia-lookup-host, input, textarea')) {
      return null;
    }
    var raw = String(node.nodeValue || '');
    if (!raw || !JP_CHAR_RE.test(raw)) return null;

    var word = '';
    var start = offset;
    var end = offset;
    if (segmenter) {
      var segs = segmenter.segment(raw);
      for (var seg of segs) {
        var sIdx = seg.index;
        var eIdx = sIdx + seg.segment.length;
        if (offset >= sIdx && offset <= eIdx) {
          if (seg.isWordLike && JP_CHAR_RE.test(seg.segment)) {
            word = seg.segment;
            start = sIdx;
            end = eIdx;
          }
          break;
        }
      }
    }
    if (!word) return null;
    var range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, Math.min(raw.length, end));
    var rect = range.getBoundingClientRect();
    if (!rect || rect.width === 0) return null;
    return { word: word, rect: rect, sentence: raw.trim().slice(0, 140) };
  }

  document.addEventListener(
    'mousemove',
    function (e) {
      if (!settings.lookupEnabled || !settings.shiftHoverWebpage || !e.shiftKey) {
        lastHoverKey = '';
        return;
      }
      if (shadowHost && typeof e.composedPath === 'function' && e.composedPath().indexOf(shadowHost) >= 0) {
        return;
      }
      if (hoverTimer) clearTimeout(hoverTimer);
      var x = e.clientX;
      var y = e.clientY;
      hoverTimer = setTimeout(function () {
        var hit = extractJapaneseWordAtPoint(x, y);
        if (!hit) return;
        var key = hit.word + '@' + Math.round(hit.rect.left) + ',' + Math.round(hit.rect.top);
        if (key === lastHoverKey && isOpenFlag) return;
        lastHoverKey = key;
        openAt({
          text: hit.word,
          rect: hit.rect,
          sentence: hit.sentence,
          sourceTitle: document.title,
          videoEl: null,
          byHover: true,
        });
      }, 90);
    },
    { passive: true }
  );

  loadSettings();

  window.PhiliaLookup = {
    openAt: openAt,
    close: close,
    scheduleHoverClose: scheduleHoverClose,
    isOpen: function () {
      return isOpenFlag;
    },
    updateSettings: updateSettings,
  };
})();

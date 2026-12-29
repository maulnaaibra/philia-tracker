/* Philia Tracker — Spacious Jitendex JP-ID Dictionary Lookup Popup
 * Shadow DOM dipasang di document.fullscreenElement || document.documentElement.
 * Material 3 Neutral Dark (#1e1f20 / #282a2c / #333537 / #a8c7fa).
 * Lebar 390px, teks utama 25px, arti Indonesia 14.5px — lega & nyaman dibaca.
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
  var onCloseCb = null;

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
    return document.body || document.documentElement;
  }

  function ensurePopup() {
    var parent = getParentTarget();
    if (!shadowHost) {
      shadowHost = document.createElement('div');
      shadowHost.id = HOST_ID;
      shadowHost.style.cssText =
        'position:fixed;top:0;left:0;width:0;height:0;overflow:visible;z-index:2147483646;pointer-events:none;';
      shadow = shadowHost.attachShadow({ mode: 'open' });
      shadow.innerHTML = [
        '<style>',
        ':host{all:initial;font-family:"Inter","Noto Sans JP",system-ui,sans-serif;}',
        '*{box-sizing:border-box;}',
        '.popup{',
        '  position:fixed;width:396px;max-width:calc(100vw - 24px);max-height:420px;',
        '  display:flex;flex-direction:column;pointer-events:auto;',
        '  background:#1e1f20;color:#e3e3e3;border:1px solid #333537;border-radius:14px;',
        '  box-shadow:0 18px 44px rgba(0,0,0,0.68);overflow:hidden;font-size:14px;line-height:1.55;',
        '}',
        '.head{',
        '  display:flex;align-items:flex-start;justify-content:space-between;gap:12px;',
        '  padding:14px 16px 12px;border-bottom:1px solid #2b2d30;background:#1a1b1d;',
        '}',
        '.head-left{min-width:0;flex:1;}',
        '.reading{font-size:13.5px;color:#a8c7fa;margin-bottom:2px;font-family:"Noto Sans JP","Inter",sans-serif;line-height:1.3;}',
        '.word-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
        '.word{font-size:25px;font-weight:700;color:#f5f5f5;font-family:"Noto Sans JP","Inter",sans-serif;line-height:1.2;letter-spacing:0.01em;}',
        '.badge{',
        '  font-size:11px;font-weight:600;color:#c4c7c5;background:#282a2c;',
        '  border:1px solid #3a3d40;border-radius:6px;padding:2px 7px;line-height:1.25;',
        '}',
        '.badge.prio{color:#a8c7fa;border-color:rgba(168,199,250,0.35);background:rgba(168,199,250,0.1);}',
        '.actions{display:flex;align-items:center;gap:6px;flex-shrink:0;padding-top:2px;}',
        '.btn-icon{',
        '  width:32px;height:32px;border:1px solid transparent;border-radius:8px;',
        '  background:transparent;color:#c4c7c5;cursor:pointer;display:inline-flex;',
        '  align-items:center;justify-content:center;padding:0;transition:background .15s,color .15s;',
        '}',
        '.btn-icon:hover{background:#282a2c;color:#f5f5f5;}',
        '.btn-anki{',
        '  height:32px;padding:0 12px;border-radius:8px;border:1px solid #3a3d40;',
        '  background:#282a2c;color:#a8c7fa;font-size:12.5px;font-weight:600;',
        '  cursor:pointer;white-space:nowrap;transition:background .15s;',
        '}',
        '.btn-anki:hover{background:#333537;}',
        '.btn-anki:disabled{opacity:.55;cursor:default;}',
        '.body{padding:14px 16px 16px;overflow-y:auto;flex:1;min-height:0;display:flex;flex-direction:column;gap:14px;}',
        '.body::-webkit-scrollbar{width:6px;}',
        '.body::-webkit-scrollbar-thumb{background:#3a3d40;border-radius:99px;}',
        '.konsep{',
        '  background:#26282b;border-left:3px solid #a8c7fa;border-radius:8px;',
        '  padding:9px 12px;font-size:14px;color:#ececec;line-height:1.55;',
        '}',
        '.konsep-lbl{font-size:11px;font-weight:600;color:#a8c7fa;margin-bottom:3px;letter-spacing:0.03em;}',
        '.sense-list{display:flex;flex-direction:column;gap:10px;}',
        '.sense-item{display:flex;flex-direction:column;gap:4px;}',
        '.pos-row{display:flex;gap:5px;flex-wrap:wrap;}',
        '.pos-tag{font-size:11.5px;color:#b8bcba;background:#282a2c;border-radius:5px;padding:1px 7px;}',
        '.gloss-ol{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:5px;}',
        '.gloss-id{color:#ececec;font-size:14.5px;line-height:1.55;}',
        '.gloss-en{color:#9aa0a6;font-size:12px;margin-top:2px;}',
        '.note-box{font-size:12.5px;color:#c4c7c5;background:#242629;border-radius:6px;padding:6px 10px;line-height:1.45;}',
        '.ex-box{border-left:2px solid #3a3d40;padding-left:9px;margin-top:3px;}',
        '.ex-ja{font-size:13.5px;color:#e3e3e3;font-family:"Noto Sans JP","Inter",sans-serif;}',
        '.ex-id{font-size:12.5px;color:#9aa0a6;}',
        '.entry{padding-bottom:14px;border-bottom:1px solid #2b2d30;display:flex;flex-direction:column;gap:9px;}',
        '.entry:last-child{padding-bottom:0;border-bottom:none;}',
        '.alt-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;}',
        '.alt-word{font-size:17px;font-weight:600;color:#f0f0f0;font-family:"Noto Sans JP","Inter",sans-serif;}',
        '.alt-read{font-size:13px;color:#a8c7fa;font-family:"Noto Sans JP","Inter",sans-serif;}',
        '.state{color:#9aa0a6;font-size:13.5px;padding:8px 0;}',
        '.src-note{',
        '  padding:6px 16px;border-top:1px solid #2b2d30;font-size:11.5px;color:#8e918f;',
        '  background:#18191b;display:flex;justify-content:space-between;align-items:center;gap:8px;',
        '}',
        '.toast{',
        '  padding:8px 16px;border-top:1px solid #2b2d30;font-size:12.5px;color:#c4c7c5;background:#18191b;',
        '}',
        '.toast.err{color:#f2b8b5;}',
        '.toast.ok{color:#81c995;}',
        '</style>',
        '<div class="popup" id="popup" role="dialog" aria-label="Kamus Jitendex JP-ID">',
        '  <div class="head">',
        '    <div class="head-left">',
        '      <div class="reading" id="reading"></div>',
        '      <div class="word-row">',
        '        <span class="word" id="word"></span>',
        '        <span class="badge" id="jlpt" hidden></span>',
        '        <span class="badge prio" id="prio" hidden>Umum</span>',
        '      </div>',
        '    </div>',
        '    <div class="actions">',
        '      <button type="button" class="btn-icon" id="btnAudio" title="Putar pelafalan" aria-label="Putar audio">',
        '        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>',
        '      </button>',
        '      <button type="button" class="btn-anki" id="btnAnki" title="Simpan ke Anki">+ Anki</button>',
        '      <button type="button" class="btn-icon" id="btnClose" title="Tutup" aria-label="Tutup">',
        '        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
        '      </button>',
        '    </div>',
        '  </div>',
        '  <div class="body" id="body"><div class="state">Mencari di Jitendex JP-ID...</div></div>',
        '  <div class="toast" id="toast" hidden></div>',
        '  <div class="src-note" id="srcNote"><span>Jitendex JP-ID</span><span id="dictBadge"></span></div>',
        '</div>',
      ].join('');

      popupEl = shadow.getElementById('popup');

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
        if (openedByHover) scheduleHoverClose();
      });

      shadow.getElementById('btnClose').addEventListener('click', close);
      shadow.getElementById('btnAudio').addEventListener('click', function () {
        if (!currentEntry) return;
        playWordAudio(currentEntry.word || currentEntry.reading, currentEntry.reading);
      });
      shadow.getElementById('btnAnki').addEventListener('click', mineCurrentToAnki);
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
    var w = Math.min(396, vw - 24);
    var h = Math.min(420, vh - 32);
    var r = rect || { left: vw / 2 - w / 2, right: vw / 2 + w / 2, top: vh - 120, bottom: vh - 80 };

    // Center horizontally around anchor, strictly clamped inside viewport
    var anchorCx = (r.left + r.right) / 2;
    var left = Math.max(12, Math.min(vw - w - 12, anchorCx - w / 2));

    // Prefer opening cleanly ABOVE the subtitle/anchor word
    var top;
    if (r.top > 240) {
      var desiredH = Math.min(h, r.top - 22);
      top = Math.max(12, r.top - desiredH - 12);
      el.style.maxHeight = Math.max(220, desiredH) + 'px';
    } else if (vh - r.bottom > 220) {
      top = Math.min(vh - 220 - 12, r.bottom + 12);
      el.style.maxHeight = Math.min(h, vh - top - 16) + 'px';
    } else {
      top = Math.max(12, Math.round((vh - h) / 2));
      el.style.maxHeight = h + 'px';
    }

    el.style.width = w + 'px';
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

  function renderEntries(res, query) {
    if (!shadow) return;
    var entries = (res && Array.isArray(res.entries) && res.entries) || [];
    var sourceLabel = res && res.source === 'jitendex' ? 'Jitendex JP-ID' : 'Jisho (exact)';
    var wordEl = shadow.getElementById('word');
    var readingEl = shadow.getElementById('reading');
    var jlptEl = shadow.getElementById('jlpt');
    var prioEl = shadow.getElementById('prio');
    var bodyEl = shadow.getElementById('body');
    var btnAnki = shadow.getElementById('btnAnki');
    var srcNote = shadow.getElementById('srcNote');
    var dictBadge = shadow.getElementById('dictBadge');
    srcNote.firstChild.textContent = sourceLabel;
    dictBadge.textContent =
      res && res.dictStatus === 'downloading'
        ? 'Mengunduh kamus offline...'
        : res && res.dictStatus === 'indexing'
          ? 'Mengindeks kamus offline...'
          : '';

    bodyEl.innerHTML = '';

    if (!entries.length) {
      currentEntry = { word: query, reading: '', meanings: [] };
      wordEl.textContent = query;
      readingEl.textContent = '';
      jlptEl.hidden = true;
      prioEl.hidden = true;
      btnAnki.disabled = true;
      var empty = document.createElement('div');
      empty.className = 'state';
      empty.textContent = 'Entri persis belum ditemukan di kamus.';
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
    prioEl.hidden = !first.isPriority;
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
        if (entry.jlpt) {
          var jb = document.createElement('span');
          jb.className = 'badge';
          jb.textContent = String(entry.jlpt).toUpperCase().replace(/^JLPT-?/, '');
          ah.appendChild(jb);
        }
        wrap.appendChild(ah);
      }

      if (entry.konsep) {
        var kp = document.createElement('div');
        kp.className = 'konsep';
        var kl = document.createElement('div');
        kl.className = 'konsep-lbl';
        kl.textContent = 'Konsep';
        var kt = document.createElement('div');
        kt.textContent = entry.konsep;
        kp.appendChild(kl);
        kp.appendChild(kt);
        wrap.appendChild(kp);
      }

      if (Array.isArray(entry.senses) && entry.senses.length) {
        var sList = document.createElement('div');
        sList.className = 'sense-list';
        entry.senses.slice(0, 4).forEach(function (sense) {
          var sItem = document.createElement('div');
          sItem.className = 'sense-item';
          if (Array.isArray(sense.tags) && sense.tags.length) {
            var pRow = document.createElement('div');
            pRow.className = 'pos-row';
            sense.tags.slice(0, 3).forEach(function (tg) {
              var pt = document.createElement('span');
              pt.className = 'pos-tag';
              pt.textContent = tg;
              pRow.appendChild(pt);
            });
            sItem.appendChild(pRow);
          }
          if (Array.isArray(sense.glosses) && sense.glosses.length) {
            var ol = document.createElement('ol');
            ol.className = 'gloss-ol';
            sense.glosses.slice(0, 4).forEach(function (g) {
              var li = document.createElement('li');
              li.className = 'gloss-id';
              li.textContent = g;
              ol.appendChild(li);
            });
            sItem.appendChild(ol);
          }
          if (Array.isArray(sense.notes) && sense.notes.length) {
            sense.notes.slice(0, 1).forEach(function (nt) {
              var nb = document.createElement('div');
              nb.className = 'note-box';
              nb.textContent = nt;
              sItem.appendChild(nb);
            });
          }
          if (Array.isArray(sense.examples) && sense.examples.length) {
            sense.examples.slice(0, 1).forEach(function (ex) {
              var eb = document.createElement('div');
              eb.className = 'ex-box';
              var ej = document.createElement('div');
              ej.className = 'ex-ja';
              ej.textContent = ex.ja;
              eb.appendChild(ej);
              if (ex.id) {
                var ei = document.createElement('div');
                ei.className = 'ex-id';
                ei.textContent = ex.id;
                eb.appendChild(ei);
              }
              sItem.appendChild(eb);
            });
          }
          sList.appendChild(sItem);
        });
        wrap.appendChild(sList);
      } else {
        if (Array.isArray(entry.partsOfSpeech) && entry.partsOfSpeech.length) {
          var pos = document.createElement('div');
          pos.className = 'pos-row';
          entry.partsOfSpeech.slice(0, 3).forEach(function (p) {
            var pt2 = document.createElement('span');
            pt2.className = 'pos-tag';
            pt2.textContent = p;
            pos.appendChild(pt2);
          });
          wrap.appendChild(pos);
        }
        var meanings =
          Array.isArray(entry.meanings) && entry.meanings.length
            ? entry.meanings
            : entry.englishMeanings || [];
        if (meanings.length) {
          var list = document.createElement('ol');
          list.className = 'gloss-ol';
          meanings.slice(0, 4).forEach(function (m) {
            var li = document.createElement('li');
            li.className = 'gloss-id';
            li.textContent = m;
            list.appendChild(li);
          });
          wrap.appendChild(list);
        }
      }

      if (Array.isArray(entry.englishMeanings) && entry.englishMeanings.length && sourceLabel !== 'Jitendex JP-ID') {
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

  function buildAnkiMeaningHtml(entry) {
    var parts = [];
    if (entry.konsep) parts.push('<b>Konsep:</b> ' + entry.konsep);
    if (Array.isArray(entry.senses) && entry.senses.length) {
      entry.senses.slice(0, 4).forEach(function (s) {
        if (Array.isArray(s.glosses) && s.glosses.length) {
          parts.push(s.glosses.slice(0, 3).join('; '));
        }
      });
    } else if (Array.isArray(entry.meanings) && entry.meanings.length) {
      parts.push(entry.meanings.slice(0, 4).join('; '));
    }
    return parts.join('\n');
  }

  function mineCurrentToAnki() {
    if (!currentEntry || !shadow) return;
    var btn = shadow.getElementById('btnAnki');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';
    showToast('');
    try {
      chrome.runtime.sendMessage(
        {
          type: 'philia-mine-anki',
          payload: {
            word: currentEntry.word || currentEntry.reading || '',
            reading: currentEntry.reading || '',
            meaning: buildAnkiMeaningHtml(currentEntry),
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
    hoverCloseTimer = setTimeout(close, 260);
  }

  function openAt(opts) {
    if (!settings.lookupEnabled) return;
    var text = String((opts && opts.text) || '').trim();
    var sliceText = String((opts && opts.sliceText) || text).trim();
    if (!text) return;
    if (hoverCloseTimer) {
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = null;
    }

    onCloseCb = typeof opts.onClose === 'function' ? opts.onClose : null;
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
    shadow.getElementById('prio').hidden = true;
    shadow.getElementById('btnAnki').disabled = true;
    shadow.getElementById('btnAnki').textContent = '+ Anki';
    shadow.getElementById('body').innerHTML = '<div class="state">Mencari di Jitendex JP-ID...</div>';
    shadow.getElementById('dictBadge').textContent = '';
    showToast('');
    positionPopup(opts.rect);

    var token = ++lastQueryToken;
    var candidates = core.buildLookupCandidates
      ? core.buildLookupCandidates(text, sliceText)
      : core.deinflectJapanese(text);

    try {
      chrome.runtime.sendMessage(
        { type: 'philia-dict-lookup', text: text, sliceText: sliceText, candidates: candidates },
        function (res) {
          if (token !== lastQueryToken || !isOpenFlag) return;
          if (chrome.runtime.lastError || !res || !res.ok) {
            renderEntries({ entries: [], source: 'jitendex' }, text);
            showToast((res && res.error) || 'Lookup gagal.', 'err');
            return;
          }
          renderEntries(res, text);
          // Re-clamp vertical height now that full content is rendered
          positionPopup(opts.rect);
        }
      );
    } catch (_) {
      if (token === lastQueryToken) renderEntries({ entries: [], source: 'jitendex' }, text);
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
    if (shadowHost) shadowHost.style.display = 'none';
    if (onCloseCb) {
      var cb = onCloseCb;
      onCloseCb = null;
      try {
        cb();
      } catch (_) {}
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
      if (parent && shadowHost.parentNode !== parent) parent.appendChild(shadowHost);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpenFlag) close();
  });

  document.addEventListener('yt-navigate-start', close, true);
  window.addEventListener('pagehide', close);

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
      for (var seg of segmenter.segment(raw)) {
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
    return {
      word: word,
      sliceText: raw.slice(start, start + 16),
      rect: rect,
      sentence: raw.trim().slice(0, 140),
    };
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
          sliceText: hit.sliceText,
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

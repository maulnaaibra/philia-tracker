/* Philia Tracker — Core Subtitle, Mask & Japanese Deinflection Utilities
 * Pure module loaded by extension content scripts, options.html, and Node tests.
 */
(function (root, factory) {
  var api = factory();
  try {
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
  } catch (_) {}
  if (root) root.PhiliaSubCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STORAGE_KEY = 'philiaSubSettings';

  var FONT_OPTIONS = Object.freeze([
    { id: 'default', label: 'Bawaan', stack: "'Noto Sans JP', 'Inter', system-ui, sans-serif" },
    { id: 'mincho', label: 'Mincho', stack: "'Shippori Mincho', 'Noto Serif JP', 'Yu Mincho', serif" },
    { id: 'maru', label: 'Maru', stack: "'Zen Maru Gothic', 'Hiragino Maru Gothic ProN', 'Noto Sans JP', sans-serif" },
    { id: 'kaku', label: 'Kaku', stack: "'M PLUS 1p', 'BIZ UDPGothic', 'Noto Sans JP', sans-serif" },
  ]);

  var FONT_STACKS = Object.freeze({
    default: "'Noto Sans JP', 'Inter', system-ui, sans-serif",
    mincho: "'Shippori Mincho', 'Noto Serif JP', 'Yu Mincho', serif",
    maru: "'Zen Maru Gothic', 'Hiragino Maru Gothic ProN', 'Noto Sans JP', sans-serif",
    kaku: "'M PLUS 1p', 'BIZ UDPGothic', 'Noto Sans JP', sans-serif",
  });

  var SHADOW_CSS = Object.freeze({
    none: 'none',
    soft: '0 1px 3px rgba(0, 0, 0, 0.92), 0 0 8px rgba(0, 0, 0, 0.55)',
    strong: '0 0 3px #000, 0 2px 6px #000, 1px 1px 2px #000, -1px -1px 2px #000',
  });

  var DEFAULT_MASK_RECT = Object.freeze({
    left: 0.15,
    top: 0.80,
    width: 0.70,
    height: 0.13,
  });

  var DEFAULT_SHORTCUTS = Object.freeze({
    toggleSubtitle: 'KeyH',
    toggleMask: 'KeyM',
    togglePanel: 'KeyL',
    offsetMinus: 'Comma',
    offsetPlus: 'Period',
  });

  var DEFAULT_SUB_SETTINGS = Object.freeze({
    overlayEnabled: true,
    replaceNative: true,
    mergeAsr: true,
    showBackground: true,
    hideSubtitle: false,
    maskEnabled: false,
    maskMode: 'blur',
    maskBlur: 14,
    maskOpacity: 88,
    maskRect: DEFAULT_MASK_RECT,
    font: 'default',
    fontScale: 100,
    letterSpacing: 0,
    shadow: 'soft',
    outlineWidth: 0,
    lookupEnabled: true,
    hoverLookupSubtitle: false,
    shiftHoverWebpage: true,
    autoPauseOnLookup: true,
    autoResumeOnClose: true,
    autoPlayAudio: false,
    offsetMs: 0,
    shortcuts: DEFAULT_SHORTCUTS,
    ankiDeck: '',
    ankiModel: '',
  });

  var MIN_MASK_W = 0.06;
  var MIN_MASK_H = 0.04;

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function round4(v) {
    return Math.round(v * 10000) / 10000;
  }

  function clampMaskRect(raw) {
    var src = raw && typeof raw === 'object' ? raw : DEFAULT_MASK_RECT;
    var w = isFiniteNum(Number(src.width)) ? Number(src.width) : DEFAULT_MASK_RECT.width;
    var h = isFiniteNum(Number(src.height)) ? Number(src.height) : DEFAULT_MASK_RECT.height;
    w = clamp(w, MIN_MASK_W, 1);
    h = clamp(h, MIN_MASK_H, 1);
    var l = isFiniteNum(Number(src.left)) ? Number(src.left) : DEFAULT_MASK_RECT.left;
    var t = isFiniteNum(Number(src.top)) ? Number(src.top) : DEFAULT_MASK_RECT.top;
    l = clamp(l, 0, 1 - w);
    t = clamp(t, 0, 1 - h);
    return { left: round4(l), top: round4(t), width: round4(w), height: round4(h) };
  }

  function normalizeSubSettings(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    var font = FONT_STACKS[s.font] ? s.font : DEFAULT_SUB_SETTINGS.font;
    var shadow = SHADOW_CSS[s.shadow] !== undefined ? s.shadow : DEFAULT_SUB_SETTINGS.shadow;
    var maskMode = s.maskMode === 'solid' ? 'solid' : 'blur';
    var scRaw = s.shortcuts && typeof s.shortcuts === 'object' ? s.shortcuts : {};
    var shortcuts = {
      toggleSubtitle: typeof scRaw.toggleSubtitle === 'string' && scRaw.toggleSubtitle ? scRaw.toggleSubtitle : DEFAULT_SHORTCUTS.toggleSubtitle,
      toggleMask: typeof scRaw.toggleMask === 'string' && scRaw.toggleMask ? scRaw.toggleMask : DEFAULT_SHORTCUTS.toggleMask,
      togglePanel: typeof scRaw.togglePanel === 'string' && scRaw.togglePanel ? scRaw.togglePanel : DEFAULT_SHORTCUTS.togglePanel,
      offsetMinus: typeof scRaw.offsetMinus === 'string' && scRaw.offsetMinus ? scRaw.offsetMinus : DEFAULT_SHORTCUTS.offsetMinus,
      offsetPlus: typeof scRaw.offsetPlus === 'string' && scRaw.offsetPlus ? scRaw.offsetPlus : DEFAULT_SHORTCUTS.offsetPlus,
    };

    var rawBlur = Number(s.maskBlur);
    var rawOpacity = Number(s.maskOpacity);
    var rawScale = Number(s.fontScale);
    var rawSpacing = Number(s.letterSpacing);
    var rawOutline = Number(s.outlineWidth);
    var rawOffset = Number(s.offsetMs);

    return {
      overlayEnabled: typeof s.overlayEnabled === 'boolean' ? s.overlayEnabled : DEFAULT_SUB_SETTINGS.overlayEnabled,
      replaceNative: typeof s.replaceNative === 'boolean' ? s.replaceNative : DEFAULT_SUB_SETTINGS.replaceNative,
      mergeAsr: typeof s.mergeAsr === 'boolean' ? s.mergeAsr : DEFAULT_SUB_SETTINGS.mergeAsr,
      showBackground: typeof s.showBackground === 'boolean' ? s.showBackground : DEFAULT_SUB_SETTINGS.showBackground,
      hideSubtitle: typeof s.hideSubtitle === 'boolean' ? s.hideSubtitle : DEFAULT_SUB_SETTINGS.hideSubtitle,
      maskEnabled: typeof s.maskEnabled === 'boolean' ? s.maskEnabled : DEFAULT_SUB_SETTINGS.maskEnabled,
      maskMode: maskMode,
      maskBlur: isFiniteNum(rawBlur) ? Math.round(clamp(rawBlur, 4, 32)) : DEFAULT_SUB_SETTINGS.maskBlur,
      maskOpacity: isFiniteNum(rawOpacity) ? Math.round(clamp(rawOpacity, 20, 100)) : DEFAULT_SUB_SETTINGS.maskOpacity,
      maskRect: clampMaskRect(s.maskRect),
      font: font,
      fontScale: isFiniteNum(rawScale) ? Math.round(clamp(rawScale, 60, 220)) : DEFAULT_SUB_SETTINGS.fontScale,
      letterSpacing: isFiniteNum(rawSpacing) ? Math.round(clamp(rawSpacing, -0.02, 0.25) * 100) / 100 : DEFAULT_SUB_SETTINGS.letterSpacing,
      shadow: shadow,
      outlineWidth: isFiniteNum(rawOutline) ? Math.round(clamp(rawOutline, 0, 4) * 2) / 2 : DEFAULT_SUB_SETTINGS.outlineWidth,
      lookupEnabled: typeof s.lookupEnabled === 'boolean' ? s.lookupEnabled : DEFAULT_SUB_SETTINGS.lookupEnabled,
      hoverLookupSubtitle: typeof s.hoverLookupSubtitle === 'boolean' ? s.hoverLookupSubtitle : DEFAULT_SUB_SETTINGS.hoverLookupSubtitle,
      shiftHoverWebpage: typeof s.shiftHoverWebpage === 'boolean' ? s.shiftHoverWebpage : DEFAULT_SUB_SETTINGS.shiftHoverWebpage,
      autoPauseOnLookup: typeof s.autoPauseOnLookup === 'boolean' ? s.autoPauseOnLookup : DEFAULT_SUB_SETTINGS.autoPauseOnLookup,
      autoResumeOnClose: typeof s.autoResumeOnClose === 'boolean' ? s.autoResumeOnClose : DEFAULT_SUB_SETTINGS.autoResumeOnClose,
      autoPlayAudio: typeof s.autoPlayAudio === 'boolean' ? s.autoPlayAudio : DEFAULT_SUB_SETTINGS.autoPlayAudio,
      offsetMs: isFiniteNum(rawOffset) ? Math.round(clamp(rawOffset, -3600000, 3600000)) : 0,
      shortcuts: shortcuts,
      ankiDeck: typeof s.ankiDeck === 'string' ? s.ankiDeck.trim().slice(0, 160) : '',
      ankiModel: typeof s.ankiModel === 'string' ? s.ankiModel.trim().slice(0, 160) : '',
    };
  }

  function applyMaskDrag(startRect, dir, dx, dy) {
    var s = clampMaskRect(startRect);
    var ddx = isFiniteNum(dx) ? dx : 0;
    var ddy = isFiniteNum(dy) ? dy : 0;
    if (dir === 'move') {
      return clampMaskRect({
        left: clamp(s.left + ddx, 0, 1 - s.width),
        top: clamp(s.top + ddy, 0, 1 - s.height),
        width: s.width,
        height: s.height,
      });
    }
    var d = String(dir || '');
    var left = s.left;
    var right = s.left + s.width;
    var top = s.top;
    var bottom = s.top + s.height;
    if (d.indexOf('w') >= 0) left = clamp(s.left + ddx, 0, right - MIN_MASK_W);
    if (d.indexOf('e') >= 0) right = clamp(right + ddx, left + MIN_MASK_W, 1);
    if (d.indexOf('n') >= 0) top = clamp(s.top + ddy, 0, bottom - MIN_MASK_H);
    if (d.indexOf('s') >= 0) bottom = clamp(bottom + ddy, top + MIN_MASK_H, 1);
    return clampMaskRect({ left: left, top: top, width: right - left, height: bottom - top });
  }

  function computeVideoContentRect(video) {
    if (!video || typeof video.getBoundingClientRect !== 'function') return null;
    var rect = video.getBoundingClientRect();
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
    var cs = null;
    try {
      cs = typeof window !== 'undefined' && window.getComputedStyle ? window.getComputedStyle(video) : null;
    } catch (_) {}
    var iw = Number(video.videoWidth) || 0;
    var ih = Number(video.videoHeight) || 0;
    var fit = cs ? String(cs.objectFit || 'contain').trim().toLowerCase() : 'contain';
    if (!(iw > 0) || !(ih > 0) || fit === 'fill') {
      return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    }
    var scale = fit === 'cover'
      ? Math.max(rect.width / iw, rect.height / ih)
      : Math.min(rect.width / iw, rect.height / ih);
    var cw = iw * scale;
    var ch = ih * scale;
    return {
      left: rect.left + (rect.width - cw) / 2,
      top: rect.top + (rect.height - ch) / 2,
      width: cw,
      height: ch,
    };
  }

  /* ---- Binary search active cue at timeMs ---- */
  function findCueIndexAt(cues, timeMs) {
    if (!Array.isArray(cues) || !cues.length || !isFiniteNum(timeMs)) return -1;
    var lo = 0;
    var hi = cues.length - 1;
    var last = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (cues[mid].startMs <= timeMs) {
        last = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    for (var i = last; i >= 0; i--) {
      if (timeMs < cues[i].endMs) return i;
    }
    return -1;
  }

  /* ---- Merge fragmented YouTube auto-captions (ASR) into whole sentences ---- */
  var SENTENCE_END_RE = /[。．.！!？?…‥][\s"'”’」』）)\]】]*$/;
  var NOTE_RE = /^[[［(（【][^\]］)）】]*[\]］)）】]$/;
  var CJK_RE = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/;
  var ASR_PAUSE_MS = 1200;
  var ASR_GAP_MS = 600;
  var ASR_MAX_MS = 12000;
  var ASR_MAX_CJK = 60;
  var ASR_MAX_LATIN = 180;

  function joinAsrText(a, b) {
    if (!a) return b;
    if (!b) return a;
    // Deduplicate progressive prefix (e.g. "このポッ" + "このポッドキャストは")
    if (b.indexOf(a) === 0) return b;
    if (a.indexOf(b) >= 0 && a.length >= b.length) return a;
    // Trim shared boundary overlap (length 2..18)
    var maxOv = Math.min(18, a.length, b.length);
    for (var len = maxOv; len >= 2; len--) {
      if (a.slice(a.length - len) === b.slice(0, len)) {
        b = b.slice(len).trim();
        if (!b) return a;
        break;
      }
    }
    if (CJK_RE.test(a[a.length - 1]) || CJK_RE.test(b[0])) return a + b;
    return a + ' ' + b;
  }

  function charLen(text) {
    return String(text || '').replace(/\s+/g, '').length;
  }

  function splitLineTokens(cue) {
    var text = String(cue.text || '').replace(/\s+/g, ' ').trim();
    var lineChars = charLen(text);
    var whole = [{
      startMs: cue.startMs,
      endMs: cue.endMs,
      text: text,
      timed: false,
      lineStart: true,
      lineEndMs: cue.endMs,
      lineChars: lineChars,
    }];
    var words = Array.isArray(cue.words)
      ? cue.words.filter(function (w) {
          return w && typeof w.text === 'string' && w.text && isFiniteNum(Number(w.offsetMs));
        })
      : [];
    if (words.length < 2) return whole;
    if (words.map(function (w) { return w.text; }).join('').replace(/\s+/g, ' ').trim() !== text) {
      return whole;
    }
    var out = [];
    var prevStart = cue.startMs;
    for (var i = 0; i < words.length; i++) {
      var st = Math.min(cue.endMs, Math.max(prevStart, cue.startMs + Math.max(0, Number(words[i].offsetMs))));
      prevStart = st;
      out.push({
        startMs: st,
        endMs: cue.endMs,
        text: words[i].text,
        timed: true,
        lineStart: i === 0,
        lineEndMs: cue.endMs,
        lineChars: lineChars,
      });
    }
    for (var j = 0; j < out.length - 1; j++) {
      out[j].endMs = out[j + 1].startMs;
    }
    return out;
  }

  function mergeAsrCues(cues) {
    if (!Array.isArray(cues) || !cues.length) return [];
    var lines = cues
      .filter(function (c) {
        return c && isFiniteNum(c.startMs) && isFiniteNum(c.endMs) && String(c.text || '').trim();
      })
      .slice()
      .sort(function (a, b) { return a.startMs - b.startMs; });

    var result = [];
    var cur = null;
    var prev = null;

    function flush() {
      if (!cur) return;
      var txt = cur.text.replace(/\s+/g, ' ').trim();
      if (txt) {
        result.push({
          startMs: cur.startMs,
          endMs: Math.max(cur.startMs + 200, cur.endMs),
          text: txt,
        });
      }
      cur = null;
    }

    for (var i = 0; i < lines.length; i++) {
      var tokens = splitLineTokens(lines[i]);
      for (var j = 0; j < tokens.length; j++) {
        var tok = tokens[j];
        var isNote = tokens.length === 1 && NOTE_RE.test(tok.text);
        if (cur && prev) {
          var paused =
            (prev.timed && tok.timed && tok.startMs - prev.startMs >= ASR_PAUSE_MS) ||
            tok.startMs - prev.endMs >= ASR_GAP_MS;
          var capped = false;
          if (tok.lineStart) {
            var cap = CJK_RE.test(cur.text + tok.text) ? ASR_MAX_CJK : ASR_MAX_LATIN;
            capped =
              tok.lineEndMs - cur.startMs > ASR_MAX_MS ||
              charLen(cur.text) + tok.lineChars > cap;
          }
          if (isNote || paused || capped) flush();
        }
        if (!cur) {
          cur = { startMs: tok.startMs, endMs: tok.endMs, text: tok.text.trim() };
        } else {
          cur.text = tok.lineStart ? joinAsrText(cur.text.trim(), tok.text.trim()) : cur.text + tok.text;
          cur.endMs = tok.endMs;
        }
        prev = tok;
        if (isNote || SENTENCE_END_RE.test(tok.text.trim())) flush();
      }
    }
    flush();
    return result;
  }

  /* ---- Lightweight Japanese Deinflector ---- */
  var DEINFLECT_RULES = [
    ['ていなかった', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ていました', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ていません', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ています', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ている', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ていた', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ていない', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['てる', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['てた', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['なかった', ['る', 'い']],
    ['ませんでした', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ましょう', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ました', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ません', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['ます', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['られる', ['る']],
    ['させる', ['る']],
    ['させた', ['る']],
    ['された', ['る']],
    ['される', ['る']],
    ['くない', ['い']],
    ['かった', ['い', 'う', 'つ', 'る']],
    ['たい', ['る', 'う', 'く', 'す', 'つ', 'む', 'ぶ', 'ぬ', 'ぐ']],
    ['ない', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['だった', ['だ', '']],
    ['でした', ['だ', '']],
    ['んだ', ['む', 'ぶ', 'ぬ']],
    ['んで', ['む', 'ぶ', 'ぬ']],
    ['いた', ['く', 'ぐ']],
    ['いて', ['く', 'ぐ']],
    ['した', ['す', 'する']],
    ['して', ['す', 'する']],
    ['った', ['う', 'つ', 'る']],
    ['って', ['う', 'つ', 'る']],
    ['て', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['た', ['る', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む']],
    ['く', ['い']],
    ['そう', ['い', 'る']],
    ['よう', ['る']],
  ];

  var GODAN_I_TO_U = {
    い: 'う',
    き: 'く',
    ぎ: 'ぐ',
    し: 'す',
    ち: 'つ',
    に: 'ぬ',
    び: 'ぶ',
    み: 'む',
    り: 'る',
  };

  function deinflectJapanese(word) {
    var clean = String(word || '').trim();
    if (!clean) return [];
    var seen = new Set();
    var out = [];
    function push(c) {
      var t = String(c || '').trim();
      if (!t || seen.has(t)) return;
      seen.add(t);
      out.push(t);
    }
    push(clean);

    // Special irregulars
    if (/^(し|して|した|しない|します|しました|される|させる)$/.test(clean)) push('する');
    if (/^(来|き|きて|きた|こない|来ない|きます|来ます)$/.test(clean)) push('来る');

    for (var i = 0; i < DEINFLECT_RULES.length; i++) {
      var rule = DEINFLECT_RULES[i];
      var suffix = rule[0];
      var reps = rule[1];
      if (clean.length > suffix.length && clean.endsWith(suffix)) {
        var stem = clean.slice(0, clean.length - suffix.length);
        // Handle godan i-stem before ます / たい
        if ((suffix.startsWith('ま') || suffix === 'たい') && stem.length >= 1) {
          var last = stem[stem.length - 1];
          if (GODAN_I_TO_U[last]) {
            push(stem.slice(0, -1) + GODAN_I_TO_U[last]);
          }
          if (last === 'し') push(stem.slice(0, -1) + 'する');
        }
        // Handle godan a-stem before ない / なかった
        if ((suffix === 'ない' || suffix === 'なかった') && stem.length >= 1) {
          var aMap = { わ: 'う', か: 'く', が: 'ぐ', さ: 'す', た: 'つ', な: 'ぬ', ば: 'ぶ', ま: 'む', ら: 'る' };
          var lastA = stem[stem.length - 1];
          if (aMap[lastA]) push(stem.slice(0, -1) + aMap[lastA]);
        }
        for (var j = 0; j < reps.length; j++) {
          push(stem + reps[j]);
        }
      }
    }
    return out.slice(0, 10);
  }

  function buildLookupCandidates(clickedText, sliceText) {
    var seen = new Set();
    var out = [];
    function push(s) {
      var clean = String(s || '').trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      out.push(clean);
    }
    var base = String(clickedText || '').trim();
    var slice = String(sliceText || base).trim();
    // Prioritize exact clicked token + its deinflections first
    if (base) {
      deinflectJapanese(base).forEach(push);
    }
    // Then scan longest-to-shortest substrings from sliceText (like Yomitan / Philia Reader)
    if (slice) {
      var maxLen = Math.min(14, slice.length);
      for (var l = maxLen; l >= 1; l--) {
        var sub = slice.slice(0, l).trim();
        if (!sub || /^[、。？！…,.?!\s「」『』（）()]+$/.test(sub)) continue;
        deinflectJapanese(sub).forEach(push);
        if (out.length >= 28) break;
      }
    }
    return out.slice(0, 28);
  }

  function formatOffsetSec(ms) {
    var n = Number(ms);
    if (!Number.isFinite(n) || n === 0) return '0';
    var sec = Math.round(n / 10) / 100;
    if (sec === 0) return '0';
    return (sec > 0 ? '+' : '') + String(sec);
  }

  function formatTimestamp(ms) {
    var safe = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    var h = Math.floor(safe / 3600);
    var m = Math.floor((safe % 3600) / 60);
    var s = safe % 60;
    if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    return m + ':' + String(s).padStart(2, '0');
  }

  function formatShortcutCode(code) {
    var c = String(code || '');
    if (!c) return '-';
    if (c.startsWith('Key')) return c.slice(3);
    if (c.startsWith('Digit')) return c.slice(5);
    var map = {
      Comma: ',',
      Period: '.',
      Slash: '/',
      Semicolon: ';',
      Quote: "'",
      BracketLeft: '[',
      BracketRight: ']',
      Space: 'Space',
      ArrowLeft: '←',
      ArrowRight: '→',
      ArrowUp: '↑',
      ArrowDown: '↓',
    };
    return map[c] || c;
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    FONT_OPTIONS: FONT_OPTIONS,
    FONT_STACKS: FONT_STACKS,
    SHADOW_CSS: SHADOW_CSS,
    DEFAULT_MASK_RECT: DEFAULT_MASK_RECT,
    DEFAULT_SHORTCUTS: DEFAULT_SHORTCUTS,
    DEFAULT_SUB_SETTINGS: DEFAULT_SUB_SETTINGS,
    clampMaskRect: clampMaskRect,
    normalizeSubSettings: normalizeSubSettings,
    applyMaskDrag: applyMaskDrag,
    computeVideoContentRect: computeVideoContentRect,
    findCueIndexAt: findCueIndexAt,
    mergeAsrCues: mergeAsrCues,
    deinflectJapanese: deinflectJapanese,
    buildLookupCandidates: buildLookupCandidates,
    formatOffsetSec: formatOffsetSec,
    formatTimestamp: formatTimestamp,
    formatShortcutCode: formatShortcutCode,
  };
});

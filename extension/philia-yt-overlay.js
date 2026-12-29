/* Philia Tracker — YouTube Subtitle Overlay, Mask, Quick Menu & Transcript Panel
 * Shadow DOM dipasang di document.fullscreenElement || document.documentElement sehingga
 * tetap terlihat penuh saat YouTube masuk mode Fullscreen.
 */
(function () {
  'use strict';
  if (window !== window.top) return;

  var host = location.hostname.toLowerCase();
  if (!/(^|\.)youtube\.com$/i.test(host)) return;

  var core = window.PhiliaSubCore;
  if (!core) return;

  var BTN_ID = 'philia-yt-btn';
  var SHADOW_HOST_ID = 'philia-yt-shadow-host';
  var HIDE_NATIVE_STYLE_ID = 'philia-hide-yt-captions';

  var settings = core.normalizeSubSettings(null);
  var studyTrackVideo = true;

  var currentVideoKey = '';
  var trackList = []; // [{ lang, languageCode, asr }]
  var rawCuesByKey = {}; // `${videoKey}|${lang}` -> { cues, asr, languageCode }
  var activeLang = '';
  var activeCues = []; // already merged if settings.mergeAsr && asr

  var menuOpen = false;
  var menuPage = 'main'; // 'main' | 'tracks' | 'style'
  var panelOpen = false;
  var maskEditing = false;
  var maskDragState = null;

  var shadowHost = null;
  var shadow = null;
  var maskEl = null;
  var subWrapEl = null;
  var subPillEl = null;
  var menuEl = null;
  var panelEl = null;
  var panelListEl = null;
  var lastRenderedCueIdx = -2;
  var rafId = 0;
  var lastVideoRectKey = '';
  var hoverLookupTimer = null;

  var segmenter = null;
  try {
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
    }
  } catch (_) {}

  var JP_RE = /[\u3040-\u309f\u30a0-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/;

  function getVideoId() {
    var path = location.pathname || '';
    var match = path.match(/^\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{11})/);
    if (match) return match[1];
    try {
      var v = new URLSearchParams(location.search).get('v') || '';
      return /^[A-Za-z0-9_-]{11}$/.test(v) ? v : '';
    } catch (_) {
      return '';
    }
  }

  function isVisibleVideoEl(v) {
    if (!v || typeof v.getBoundingClientRect !== 'function') return false;
    var r = v.getBoundingClientRect();
    var vw = window.innerWidth || 0;
    var vh = window.innerHeight || 0;
    if (r.width < 160 || r.height < 90) return false;
    if (vw > 0 && vh > 0) {
      if (r.right <= 0 || r.left >= vw || r.bottom <= 0 || r.top >= vh) return false;
    }
    try {
      var cs = window.getComputedStyle(v);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) {
        return false;
      }
    } catch (_) {}
    return true;
  }

  function getMainVideo() {
    var fs = null;
    try {
      fs = document.fullscreenElement || null;
    } catch (_) {}
    if (!getVideoId() && !fs) return null;
    if (fs && String(fs.tagName || '').toUpperCase() === 'VIDEO') {
      return isVisibleVideoEl(fs) ? fs : null;
    }
    var root = fs || document;
    var primary = root.querySelectorAll('#movie_player video.html5-main-video, #movie_player video');
    for (var i = 0; i < primary.length; i++) {
      if (isVisibleVideoEl(primary[i])) return primary[i];
    }
    var fallback = root.querySelectorAll('video.html5-main-video, video');
    for (var j = 0; j < fallback.length; j++) {
      if (isVisibleVideoEl(fallback[j])) return fallback[j];
    }
    return null;
  }

  function getHostParent() {
    var fs = null;
    try {
      fs = document.fullscreenElement || null;
    } catch (_) {}
    if (fs && String(fs.tagName || '').toUpperCase() !== 'VIDEO') return fs;
    return document.body || document.documentElement;
  }

  function getCleanVideoTitle() {
    return String(document.title || '')
      .replace(/^\(\d+\)\s+/, '')
      .replace(/\s*[-—|]\s*YouTube\s*$/i, '')
      .trim();
  }

  function stopEventLeak(el) {
    ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'dblclick', 'keydown', 'keyup', 'wheel'].forEach(
      function (evt) {
        el.addEventListener(evt, function (e) {
          e.stopPropagation();
        });
      }
    );
  }

  /* ---- Hide native YouTube captions (separate rules matching Fushi's Chrome fix) ---- */
  function syncNativeCaptionVisibility() {
    var shouldHide =
      (settings.overlayEnabled && settings.replaceNative && activeCues.length > 0) ||
      settings.hideSubtitle;
    var styleEl = document.getElementById(HIDE_NATIVE_STYLE_ID);
    if (shouldHide) {
      var css =
        '.ytp-caption-window-container,.caption-window,.captions-text{visibility:hidden!important;opacity:0!important;pointer-events:none!important;}' +
        'video::cue{visibility:hidden!important;}' +
        'video::-webkit-media-text-track-container{visibility:hidden!important;}';
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = HIDE_NATIVE_STYLE_ID;
        styleEl.textContent = css;
        (document.head || document.documentElement).appendChild(styleEl);
      } else if (styleEl.textContent !== css) {
        styleEl.textContent = css;
      }
    } else if (styleEl) {
      styleEl.remove();
    }
  }

  /* ---- Rebuild active cues list ---- */
  function rebuildActiveCues() {
    lastRenderedCueIdx = -2;
    if (!currentVideoKey || !activeLang) {
      activeCues = [];
      syncNativeCaptionVisibility();
      renderPanelList();
      return;
    }
    var entry = rawCuesByKey[currentVideoKey + '|' + activeLang];
    if (!entry || !Array.isArray(entry.cues) || !entry.cues.length) {
      activeCues = [];
      syncNativeCaptionVisibility();
      renderPanelList();
      return;
    }
    activeCues = entry.asr && settings.mergeAsr ? core.mergeAsrCues(entry.cues) : entry.cues;
    syncNativeCaptionVisibility();
    renderPanelList();
    updateActiveCueVisual(true);
  }

  function pickDefaultTrack(list) {
    if (!Array.isArray(list) || !list.length) return '';
    var jaManual = list.find(function (t) {
      return String(t.languageCode || '').toLowerCase().startsWith('ja') && !t.asr;
    });
    if (jaManual) return jaManual.lang;
    var jaAsr = list.find(function (t) {
      return String(t.languageCode || '').toLowerCase().startsWith('ja');
    });
    if (jaAsr) return jaAsr.lang;
    return list[0].lang;
  }

  /* ---- Shadow DOM stage ---- */
  function ensureStage() {
    var parent = getHostParent();
    if (!shadowHost) {
      shadowHost = document.createElement('div');
      shadowHost.id = SHADOW_HOST_ID;
      shadowHost.style.cssText =
        'position:fixed;top:0;left:0;width:0;height:0;overflow:visible;z-index:2147483640;pointer-events:none;';
      shadow = shadowHost.attachShadow({ mode: 'open' });
      shadow.innerHTML = [
        '<style>',
        ':host{all:initial;font-family:"Inter","Noto Sans JP",system-ui,sans-serif;}',
        '*{box-sizing:border-box;}',
        /* Subtitle Mask */
        '.mask{position:fixed;pointer-events:none;z-index:10;border-radius:6px;display:none;overflow:hidden;contain:strict;isolation:isolate;clip-path:inset(0 round 6px);backdrop-filter:none;-webkit-backdrop-filter:none;}',
        '.mask.visible{display:block;}',
        '.mask.visible.mode-blur{backdrop-filter:blur(var(--mask-blur,14px));-webkit-backdrop-filter:blur(var(--mask-blur,14px));background:rgba(19,19,20,0.18);}',
        '.mask.visible.mode-solid{backdrop-filter:none;-webkit-backdrop-filter:none;background:rgba(19,19,20,var(--mask-opacity,0.88));}',
        '.mask.editing{pointer-events:auto;z-index:40;cursor:move;outline:1.5px solid #a8c7fa;outline-offset:0;}',
        '.mask-handle{display:none;position:absolute;width:11px;height:11px;border-radius:50%;background:#a8c7fa;border:2px solid #062e6f;}',
        '.mask.editing .mask-handle{display:block;}',
        '.h-nw{top:-6px;left:-6px;cursor:nwse-resize;}',
        '.h-n{top:-6px;left:calc(50% - 5.5px);cursor:ns-resize;}',
        '.h-ne{top:-6px;right:-6px;cursor:nesw-resize;}',
        '.h-e{top:calc(50% - 5.5px);right:-6px;cursor:ew-resize;}',
        '.h-se{bottom:-6px;right:-6px;cursor:nwse-resize;}',
        '.h-s{bottom:-6px;left:calc(50% - 5.5px);cursor:ns-resize;}',
        '.h-sw{bottom:-6px;left:-6px;cursor:nesw-resize;}',
        '.h-w{top:calc(50% - 5.5px);left:-6px;cursor:ew-resize;}',
        '.mask-bar{',
        '  display:none;position:absolute;top:-38px;left:50%;transform:translateX(-50%);',
        '  background:#1e1f20;border:1px solid #333537;border-radius:8px;padding:4px 6px;',
        '  gap:6px;align-items:center;white-space:nowrap;box-shadow:0 8px 20px rgba(0,0,0,0.5);',
        '}',
        '.mask.editing .mask-bar{display:flex;}',
        '.mask-btn{',
        '  border:1px solid #333537;background:#282a2c;color:#e3e3e3;border-radius:6px;',
        '  padding:3px 9px;font-size:11.5px;font-weight:500;cursor:pointer;',
        '}',
        '.mask-btn.primary{background:#a8c7fa;border-color:#a8c7fa;color:#062e6f;font-weight:600;}',
        /* Subtitle Overlay */
        '.sub-wrap{',
        '  position:fixed;display:none;justify-content:center;align-items:flex-end;',
        '  pointer-events:none;z-index:20;padding:0 16px;',
        '}',
        '.sub-wrap.visible{display:flex;}',
        '.sub-pill{',
        '  pointer-events:auto;max-width:92%;text-align:center;',
        '  color:#f5f5f5;border-radius:8px;padding:7px 16px;line-height:1.45;',
        '  font-family:var(--sub-font,"Noto Sans JP","Inter",sans-serif);',
        '  font-size:calc(var(--sub-base-px,clamp(18px,2.2vw,32px)) * var(--sub-scale,1));',
        '  letter-spacing:var(--sub-spacing,0em);',
        '  font-weight:500;',
        '  text-shadow:var(--sub-shadow,0 1px 3px rgba(0,0,0,0.92),0 0 8px rgba(0,0,0,0.55));',
        '  -webkit-text-stroke:var(--sub-stroke,0px transparent);',
        '  paint-order:stroke fill;',
        '  user-select:text;',
        '}',
        '.sub-pill.with-bg{background:rgba(19,19,20,0.78);}',
        '.tok{cursor:pointer;border-radius:4px;padding:0 1px;transition:background .12s,color .12s;}',
        '.tok:hover{background:rgba(168,199,250,0.22);color:#fff;}',
        '.tok.active{background:rgba(168,199,250,0.32);color:#fff;}',
        /* Quick Menu */
        '.menu{',
        '  position:fixed;display:none;flex-direction:column;width:272px;max-height:76vh;',
        '  background:#1e1f20;color:#e3e3e3;border:1px solid #333537;border-radius:12px;',
        '  box-shadow:0 14px 36px rgba(0,0,0,0.62);z-index:50;pointer-events:auto;',
        '  overflow:hidden;font-size:12.5px;',
        '}',
        '.menu.open{display:flex;}',
        '.menu-head{',
        '  display:flex;align-items:center;justify-content:space-between;gap:8px;',
        '  padding:10px 12px;border-bottom:1px solid #2b2d30;font-weight:600;font-size:13px;',
        '}',
        '.menu-back{',
        '  border:none;background:transparent;color:#c4c7c5;cursor:pointer;padding:2px 6px 2px 0;',
        '  font-size:12.5px;display:inline-flex;align-items:center;gap:4px;',
        '}',
        '.menu-back:hover{color:#fff;}',
        '.menu-body{padding:6px;overflow-y:auto;display:flex;flex-direction:column;gap:1px;}',
        '.menu-body::-webkit-scrollbar{width:5px;}',
        '.menu-body::-webkit-scrollbar-thumb{background:#333537;border-radius:99px;}',
        '.m-row{',
        '  width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;',
        '  padding:7px 9px;border:none;border-radius:8px;background:transparent;color:#e3e3e3;',
        '  font-size:12.5px;font-family:inherit;cursor:pointer;text-align:left;transition:background .12s;',
        '}',
        '.m-row:hover{background:#282a2c;}',
        '.m-row.sub{color:#c4c7c5;}',
        '.m-row.active{background:rgba(168,199,250,0.14);color:#a8c7fa;}',
        '.m-sep{height:1px;background:#2b2d30;margin:4px 6px;}',
        '.m-detail{font-size:11px;color:#8e918f;max-width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
        '.switch{',
        '  width:32px;height:18px;border-radius:99px;background:#333537;position:relative;flex-shrink:0;',
        '  transition:background .15s;',
        '}',
        '.switch::after{',
        '  content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;',
        '  background:#8e918f;transition:transform .15s,background .15s;',
        '}',
        '.switch.on{background:#a8c7fa;}',
        '.switch.on::after{transform:translateX(14px);background:#062e6f;}',
        '.offset-row{',
        '  display:flex;align-items:center;justify-content:space-between;gap:6px;padding:6px 9px;',
        '}',
        '.offset-ctrls{display:flex;align-items:center;gap:4px;}',
        '.off-btn{',
        '  height:24px;padding:0 7px;border:1px solid #333537;border-radius:6px;',
        '  background:#282a2c;color:#e3e3e3;font-size:11.5px;cursor:pointer;',
        '}',
        '.off-btn:hover{background:#333537;}',
        '.off-inp{',
        '  width:46px;height:24px;border:1px solid #333537;border-radius:6px;',
        '  background:#131314;color:#e3e3e3;font-size:11.5px;text-align:center;',
        '  font-variant-numeric:tabular-nums;outline:none;',
        '}',
        '.style-group{padding:6px 9px;display:flex;flex-direction:column;gap:6px;}',
        '.style-lbl{display:flex;justify-content:space-between;font-size:11.5px;color:#c4c7c5;}',
        '.pills{display:grid;grid-template-columns:repeat(2,1fr);gap:5px;}',
        '.pills-3{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;}',
        '.pill{',
        '  height:28px;border-radius:7px;border:1px solid #333537;background:#282a2c;',
        '  color:#c4c7c5;font-size:11.5px;cursor:pointer;',
        '}',
        '.pill.on{background:rgba(168,199,250,0.16);border-color:#a8c7fa;color:#a8c7fa;font-weight:600;}',
        'input[type=range]{width:100%;accent-color:#a8c7fa;cursor:pointer;}',
        /* Transcript Panel */
        '.panel{',
        '  position:fixed;display:none;flex-direction:column;width:300px;max-width:44vw;',
        '  background:rgba(19,19,20,0.95);color:#e3e3e3;border:1px solid #333537;border-radius:12px;',
        '  box-shadow:0 12px 32px rgba(0,0,0,0.58);z-index:30;pointer-events:auto;overflow:hidden;',
        '}',
        '.panel.open{display:flex;}',
        '.panel-head{',
        '  display:flex;align-items:center;justify-content:space-between;gap:8px;',
        '  padding:10px 12px;border-bottom:1px solid #2b2d30;font-size:12.5px;font-weight:600;',
        '}',
        '.panel-close{',
        '  border:none;background:transparent;color:#8e918f;cursor:pointer;font-size:16px;line-height:1;',
        '  padding:2px 4px;border-radius:6px;',
        '}',
        '.panel-close:hover{color:#e3e3e3;background:#282a2c;}',
        '.panel-list{flex:1;overflow-y:auto;padding:6px;display:flex;flex-direction:column;gap:2px;}',
        '.panel-list::-webkit-scrollbar{width:5px;}',
        '.panel-list::-webkit-scrollbar-thumb{background:#333537;border-radius:99px;}',
        '.cue-row{',
        '  display:flex;gap:8px;align-items:flex-start;padding:6px 8px;border-radius:8px;',
        '  font-size:12.5px;line-height:1.45;cursor:pointer;transition:background .12s;',
        '}',
        '.cue-row:hover{background:#282a2c;}',
        '.cue-row.active{background:rgba(168,199,250,0.14);border-left:2px solid #a8c7fa;}',
        '.cue-ts{font-size:11px;color:#8e918f;font-variant-numeric:tabular-nums;flex-shrink:0;padding-top:1px;}',
        '.cue-txt{flex:1;min-width:0;font-family:"Noto Sans JP","Inter",sans-serif;}',
        '.panel-empty{padding:18px 12px;font-size:12px;color:#8e918f;text-align:center;}',
        '</style>',
        '<div class="mask" id="mask">',
        '  <span class="mask-handle h-nw" data-dir="nw"></span>',
        '  <span class="mask-handle h-n" data-dir="n"></span>',
        '  <span class="mask-handle h-ne" data-dir="ne"></span>',
        '  <span class="mask-handle h-e" data-dir="e"></span>',
        '  <span class="mask-handle h-se" data-dir="se"></span>',
        '  <span class="mask-handle h-s" data-dir="s"></span>',
        '  <span class="mask-handle h-sw" data-dir="sw"></span>',
        '  <span class="mask-handle h-w" data-dir="w"></span>',
        '  <div class="mask-bar">',
        '    <button type="button" class="mask-btn" id="maskReset">Reset</button>',
        '    <button type="button" class="mask-btn primary" id="maskDone">Selesai</button>',
        '  </div>',
        '</div>',
        '<div class="sub-wrap" id="subWrap"><div class="sub-pill" id="subPill"></div></div>',
        '<div class="menu" id="menu" role="menu"></div>',
        '<div class="panel" id="panel">',
        '  <div class="panel-head">',
        '    <span id="panelTitle">Transkrip</span>',
        '    <button type="button" class="panel-close" id="panelClose" aria-label="Tutup">×</button>',
        '  </div>',
        '  <div class="panel-list" id="panelList"></div>',
        '</div>',
      ].join('');

      maskEl = shadow.getElementById('mask');
      subWrapEl = shadow.getElementById('subWrap');
      subPillEl = shadow.getElementById('subPill');
      menuEl = shadow.getElementById('menu');
      panelEl = shadow.getElementById('panel');
      panelListEl = shadow.getElementById('panelList');

      stopEventLeak(subPillEl);
      stopEventLeak(menuEl);
      stopEventLeak(panelEl);
      stopEventLeak(maskEl);

      shadow.getElementById('panelClose').addEventListener('click', function () {
        panelOpen = false;
        panelEl.classList.remove('open');
      });

      shadow.getElementById('maskReset').addEventListener('click', function () {
        saveSubSettings({ maskRect: core.DEFAULT_MASK_RECT });
      });

      shadow.getElementById('maskDone').addEventListener('click', function () {
        maskEditing = false;
        applyMaskVisual();
      });

      setupMaskDrag();
    }

    if (parent && shadowHost.parentNode !== parent) {
      parent.appendChild(shadowHost);
    }
  }

  function setupMaskDrag() {
    maskEl.addEventListener('pointerdown', function (e) {
      if (!maskEditing) return;
      if (e.target && e.target.tagName === 'BUTTON') return;
      var video = getMainVideo();
      var content = core.computeVideoContentRect(video);
      if (!content) return;
      var dir = (e.target && e.target.getAttribute('data-dir')) || 'move';
      e.preventDefault();
      e.stopPropagation();
      maskDragState = {
        dir: dir,
        x0: e.clientX,
        y0: e.clientY,
        start: core.clampMaskRect(settings.maskRect),
        cw: content.width,
        ch: content.height,
        rect: core.clampMaskRect(settings.maskRect),
      };
    });

    window.addEventListener('pointermove', function (e) {
      if (!maskDragState) return;
      var dx = (e.clientX - maskDragState.x0) / maskDragState.cw;
      var dy = (e.clientY - maskDragState.y0) / maskDragState.ch;
      maskDragState.rect = core.applyMaskDrag(maskDragState.start, maskDragState.dir, dx, dy);
      applyMaskVisual();
    });

    window.addEventListener('pointerup', function () {
      if (!maskDragState) return;
      var finalRect = maskDragState.rect;
      maskDragState = null;
      saveSubSettings({ maskRect: finalRect });
    });
  }

  function applySubtitleStyles() {
    if (!subPillEl) return;
    subPillEl.style.setProperty('--sub-font', core.FONT_STACKS[settings.font] || core.FONT_STACKS.default);
    subPillEl.style.setProperty('--sub-scale', String(settings.fontScale / 100));
    subPillEl.style.setProperty('--sub-spacing', settings.letterSpacing + 'em');
    subPillEl.style.setProperty('--sub-shadow', core.SHADOW_CSS[settings.shadow] || core.SHADOW_CSS.soft);
    subPillEl.style.setProperty(
      '--sub-stroke',
      settings.outlineWidth > 0 ? settings.outlineWidth * 2 + 'px #000000' : '0px transparent'
    );
    subPillEl.classList.toggle('with-bg', Boolean(settings.showBackground));
  }

  function hideMask() {
    if (!maskEl) return;
    maskEl.classList.remove('visible', 'editing', 'mode-blur', 'mode-solid');
    maskEl.style.left = '';
    maskEl.style.top = '';
    maskEl.style.width = '';
    maskEl.style.height = '';
    maskEl.style.removeProperty('--mask-blur');
  }

  function cleanupOverlayVisuals(resetTrackState) {
    hideMask();
    if (subWrapEl) subWrapEl.classList.remove('visible');
    menuOpen = false;
    if (menuEl) menuEl.classList.remove('open');
    maskEditing = false;
    maskDragState = null;
    lastVideoRectKey = '';
    if (resetTrackState) {
      currentVideoKey = '';
      trackList = [];
      activeLang = '';
      activeCues = [];
      lastRenderedCueIdx = -2;
      syncNativeCaptionVisibility();
      if (!getVideoId()) {
        panelOpen = false;
        if (panelEl) panelEl.classList.remove('open');
      }
      renderPanelList();
    }
  }

  function applyMaskVisual() {
    if (!maskEl) return;
    var show = Boolean(settings.maskEnabled || maskEditing);
    if (!show || !getVideoId()) {
      hideMask();
      return;
    }

    var video = getMainVideo();
    var content = core.computeVideoContentRect(video);
    if (!content || content.width < 160 || content.height < 90) {
      hideMask();
      return;
    }
    var r = maskDragState ? maskDragState.rect : core.clampMaskRect(settings.maskRect);
    var vw = window.innerWidth || 0;
    var vh = window.innerHeight || 0;
    var rawL = content.left + r.left * content.width;
    var rawT = content.top + r.top * content.height;
    var rawR = rawL + r.width * content.width;
    var rawB = rawT + r.height * content.height;
    var clipL = Math.max(0, content.left, rawL);
    var clipT = Math.max(0, content.top, rawT);
    var clipR = vw > 0 ? Math.min(vw, content.left + content.width, rawR) : Math.min(content.left + content.width, rawR);
    var clipB = vh > 0 ? Math.min(vh, content.top + content.height, rawB) : Math.min(content.top + content.height, rawB);
    var clipW = Math.round(clipR - clipL);
    var clipH = Math.round(clipB - clipT);
    if (clipW < 8 || clipH < 8) {
      hideMask();
      return;
    }
    maskEl.style.left = Math.round(clipL) + 'px';
    maskEl.style.top = Math.round(clipT) + 'px';
    maskEl.style.width = clipW + 'px';
    maskEl.style.height = clipH + 'px';
    maskEl.style.setProperty('--mask-blur', settings.maskBlur + 'px');
    maskEl.style.setProperty('--mask-opacity', String(settings.maskOpacity / 100));
    maskEl.classList.add('visible');
    maskEl.classList.toggle('editing', maskEditing);
    maskEl.classList.toggle('mode-blur', settings.maskMode !== 'solid');
    maskEl.classList.toggle('mode-solid', settings.maskMode === 'solid');
  }

  function tokenizeTextIntoContainer(container, text, sentence, onWordHover) {
    container.innerHTML = '';
    var raw = String(text || '');
    if (!raw) return;
    var parts = [];
    if (segmenter) {
      for (var seg of segmenter.segment(raw)) {
        parts.push({
          text: seg.segment,
          index: seg.index,
          wordLike: Boolean(seg.isWordLike && JP_RE.test(seg.segment)),
        });
      }
    } else {
      parts.push({ text: raw, index: 0, wordLike: JP_RE.test(raw) });
    }
    parts.forEach(function (part) {
      if (!part.wordLike) {
        container.appendChild(document.createTextNode(part.text));
        return;
      }
      var span = document.createElement('span');
      span.className = 'tok';
      span.textContent = part.text;
      var sliceText = raw.slice(part.index, part.index + 16);
      function clearActiveTok() {
        var prev = shadow && shadow.querySelectorAll ? shadow.querySelectorAll('.tok.active') : [];
        for (var k = 0; k < prev.length; k++) prev[k].classList.remove('active');
      }
      span.addEventListener('click', function (e) {
        e.stopPropagation();
        e.preventDefault();
        if (!window.PhiliaLookup) return;
        clearActiveTok();
        span.classList.add('active');
        window.PhiliaLookup.openAt({
          text: part.text,
          sliceText: sliceText,
          rect: span.getBoundingClientRect(),
          sentence: sentence,
          sourceTitle: getCleanVideoTitle(),
          videoEl: getMainVideo(),
          byHover: false,
          onClose: function () {
            span.classList.remove('active');
          },
        });
      });
      if (onWordHover) {
        span.addEventListener('pointerenter', function () {
          if (!settings.hoverLookupSubtitle || !window.PhiliaLookup) return;
          if (hoverLookupTimer) clearTimeout(hoverLookupTimer);
          hoverLookupTimer = setTimeout(function () {
            clearActiveTok();
            span.classList.add('active');
            window.PhiliaLookup.openAt({
              text: part.text,
              sliceText: sliceText,
              rect: span.getBoundingClientRect(),
              sentence: sentence,
              sourceTitle: getCleanVideoTitle(),
              videoEl: getMainVideo(),
              byHover: true,
              onClose: function () {
                span.classList.remove('active');
              },
            });
          }, 160);
        });
        span.addEventListener('pointerleave', function () {
          if (hoverLookupTimer) {
            clearTimeout(hoverLookupTimer);
            hoverLookupTimer = null;
          }
          if (settings.hoverLookupSubtitle && window.PhiliaLookup) {
            window.PhiliaLookup.scheduleHoverClose();
          }
        });
      }
      container.appendChild(span);
    });
  }

  function updateActiveCueVisual(force) {
    ensureStage();
    applySubtitleStyles();
    if (!settings.overlayEnabled || settings.hideSubtitle || !activeCues.length) {
      subWrapEl.classList.remove('visible');
      return;
    }
    var video = getMainVideo();
    if (!video) {
      subWrapEl.classList.remove('visible');
      return;
    }
    var timeMs = Math.round((video.currentTime || 0) * 1000) + (settings.offsetMs || 0);
    var idx = core.findCueIndexAt(activeCues, timeMs);
    if (idx === -1) {
      subWrapEl.classList.remove('visible');
      if (lastRenderedCueIdx !== -1) {
        highlightPanelCue(-1);
        lastRenderedCueIdx = -1;
      }
      return;
    }
    var cue = activeCues[idx];
    subWrapEl.classList.add('visible');
    if (force || idx !== lastRenderedCueIdx) {
      lastRenderedCueIdx = idx;
      tokenizeTextIntoContainer(subPillEl, cue.text, cue.text, true);
      highlightPanelCue(idx);
    }
  }

  function highlightPanelCue(idx) {
    if (!panelListEl) return;
    var prev = panelListEl.querySelector('.cue-row.active');
    if (prev) prev.classList.remove('active');
    if (idx < 0) return;
    var next = panelListEl.querySelector('[data-cue-idx="' + idx + '"]');
    if (next) {
      next.classList.add('active');
      if (panelOpen) {
        try {
          next.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch (_) {}
      }
    }
  }

  function renderPanelList() {
    ensureStage();
    var titleEl = shadow.getElementById('panelTitle');
    titleEl.textContent = activeLang ? 'Transkrip · ' + activeLang : 'Transkrip';
    panelListEl.innerHTML = '';
    if (!activeCues.length) {
      var empty = document.createElement('div');
      empty.className = 'panel-empty';
      empty.textContent = 'Belum ada subtitle untuk video ini.';
      panelListEl.appendChild(empty);
      return;
    }
    activeCues.slice(0, 600).forEach(function (cue, idx) {
      var row = document.createElement('div');
      row.className = 'cue-row';
      row.setAttribute('data-cue-idx', String(idx));
      row.addEventListener('click', function () {
        var v = getMainVideo();
        if (v) {
          v.currentTime = Math.max(0, (cue.startMs - (settings.offsetMs || 0)) / 1000);
        }
      });
      var ts = document.createElement('span');
      ts.className = 'cue-ts';
      ts.textContent = core.formatTimestamp(cue.startMs);
      var txt = document.createElement('span');
      txt.className = 'cue-txt';
      tokenizeTextIntoContainer(txt, cue.text, cue.text, false);
      row.appendChild(ts);
      row.appendChild(txt);
      panelListEl.appendChild(row);
    });
  }

  function layoutOverlay() {
    if (!getVideoId()) {
      hideMask();
      if (subWrapEl) subWrapEl.classList.remove('visible');
      return;
    }
    var video = getMainVideo();
    if (!video || !shadowHost) {
      hideMask();
      if (subWrapEl) subWrapEl.classList.remove('visible');
      return;
    }
    var vr = video.getBoundingClientRect();
    if (vr.width < 120 || vr.height < 80) {
      if (subWrapEl) subWrapEl.classList.remove('visible');
      hideMask();
      return;
    }
    var isFs = Boolean(document.fullscreenElement);
    var bottomPad = isFs ? 78 : 58;
    // Scale base font size proportionally with the actual video width (like Fushi/MPV)
    var basePx = Math.round(Math.max(18, Math.min(36, vr.width * 0.026)));
    if (subPillEl) subPillEl.style.setProperty('--sub-base-px', basePx + 'px');
    subWrapEl.style.left = Math.round(vr.left) + 'px';
    subWrapEl.style.width = Math.round(vr.width) + 'px';
    subWrapEl.style.bottom = Math.round(Math.max(12, window.innerHeight - vr.bottom + bottomPad)) + 'px';

    if (panelOpen) {
      var ph = Math.min(vr.height - 24, window.innerHeight - 32);
      panelEl.style.top = Math.round(Math.max(12, vr.top + 12)) + 'px';
      panelEl.style.height = Math.round(Math.max(180, ph)) + 'px';
      panelEl.style.right = Math.round(Math.max(12, window.innerWidth - vr.right + 12)) + 'px';
    }
    applyMaskVisual();
    if (menuOpen) positionMenu();
  }

  function positionMenu() {
    var btn = document.getElementById(BTN_ID);
    if (!btn || !menuEl) return;
    var br = btn.getBoundingClientRect();
    var mw = 272;
    var mh = menuEl.offsetHeight || 360;
    var left = Math.max(8, Math.min(window.innerWidth - mw - 8, br.right - mw));
    var top = br.top - mh - 8;
    if (top < 8) {
      top = Math.min(window.innerHeight - mh - 8, br.bottom + 8);
    }
    menuEl.style.left = Math.round(left) + 'px';
    menuEl.style.top = Math.round(Math.max(8, top)) + 'px';
  }

  function saveSubSettings(patch) {
    settings = core.normalizeSubSettings(Object.assign({}, settings, patch));
    var obj = {};
    obj[core.STORAGE_KEY] = settings;
    try {
      chrome.storage.local.set(obj);
    } catch (_) {}
    if (window.PhiliaLookup) window.PhiliaLookup.updateSettings(settings);
    if ('mergeAsr' in patch) rebuildActiveCues();
    if ('offsetMs' in patch) updateActiveCueVisual(true);
    applySubtitleStyles();
    applyMaskVisual();
    syncNativeCaptionVisibility();
    updateControlBtnTint();
    if (menuOpen) renderMenu();
  }

  function saveStudyTracking(on) {
    studyTrackVideo = Boolean(on);
    try {
      chrome.runtime.sendMessage({ type: 'philia-update-settings', settings: { autoVideo: studyTrackVideo } });
    } catch (_) {}
    if (menuOpen) renderMenu();
  }

  /* ---- Quick Menu rendering ---- */
  function makeSwitchRow(label, isOn, onClick) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'm-row';
    var sp = document.createElement('span');
    sp.textContent = label;
    var sw = document.createElement('span');
    sw.className = 'switch' + (isOn ? ' on' : '');
    btn.appendChild(sp);
    btn.appendChild(sw);
    btn.addEventListener('click', onClick);
    return btn;
  }

  function makeActionRow(label, detail, onClick) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'm-row';
    var sp = document.createElement('span');
    sp.textContent = label;
    btn.appendChild(sp);
    if (detail) {
      var d = document.createElement('span');
      d.className = 'm-detail';
      d.textContent = detail;
      btn.appendChild(d);
    }
    btn.addEventListener('click', onClick);
    return btn;
  }

  function makeSep() {
    var el = document.createElement('div');
    el.className = 'm-sep';
    return el;
  }

  function renderMenu() {
    ensureStage();
    menuEl.innerHTML = '';

    var head = document.createElement('div');
    head.className = 'menu-head';
    if (menuPage === 'main') {
      var t = document.createElement('span');
      t.textContent = 'Philia Subtitle';
      head.appendChild(t);
    } else {
      var back = document.createElement('button');
      back.type = 'button';
      back.className = 'menu-back';
      back.textContent = menuPage === 'tracks' ? '← Track subtitle' : '← Gaya subtitle';
      back.addEventListener('click', function () {
        menuPage = 'main';
        renderMenu();
      });
      head.appendChild(back);
    }
    menuEl.appendChild(head);

    var body = document.createElement('div');
    body.className = 'menu-body';

    if (menuPage === 'main') {
      body.appendChild(makeSwitchRow('Subtitle Philia', settings.overlayEnabled, function () {
        saveSubSettings({ overlayEnabled: !settings.overlayEnabled });
      }));
      body.appendChild(makeSwitchRow('Ganti subtitle YouTube', settings.replaceNative, function () {
        saveSubSettings({ replaceNative: !settings.replaceNative });
      }));
      body.appendChild(makeSwitchRow('Gabung auto-caption', settings.mergeAsr, function () {
        saveSubSettings({ mergeAsr: !settings.mergeAsr });
      }));
      body.appendChild(makeSwitchRow('Latar subtitle', settings.showBackground, function () {
        saveSubSettings({ showBackground: !settings.showBackground });
      }));
      body.appendChild(makeSwitchRow('Sembunyikan subtitle', settings.hideSubtitle, function () {
        saveSubSettings({ hideSubtitle: !settings.hideSubtitle });
      }));
      body.appendChild(makeSep());

      body.appendChild(makeSwitchRow('Masker subtitle', settings.maskEnabled, function () {
        saveSubSettings({ maskEnabled: !settings.maskEnabled });
      }));
      body.appendChild(makeActionRow('Atur area masker', maskEditing ? 'Aktif' : '', function () {
        maskEditing = !maskEditing;
        menuOpen = false;
        menuEl.classList.remove('open');
        applyMaskVisual();
      }));
      body.appendChild(makeSwitchRow('Catat waktu belajar', studyTrackVideo, function () {
        saveStudyTracking(!studyTrackVideo);
      }));
      body.appendChild(makeSep());

      body.appendChild(makeActionRow('Track subtitle', activeLang || 'Tidak ada', function () {
        menuPage = 'tracks';
        renderMenu();
      }));
      body.appendChild(makeSwitchRow('Panel transkrip', panelOpen, function () {
        panelOpen = !panelOpen;
        panelEl.classList.toggle('open', panelOpen);
        layoutOverlay();
        renderMenu();
      }));

      // Timing offset row
      var offRow = document.createElement('div');
      offRow.className = 'offset-row';
      var offLbl = document.createElement('span');
      offLbl.textContent = 'Offset waktu';
      var offCtrls = document.createElement('div');
      offCtrls.className = 'offset-ctrls';

      var btnMinus = document.createElement('button');
      btnMinus.type = 'button';
      btnMinus.className = 'off-btn';
      btnMinus.textContent = '−0.1';
      btnMinus.addEventListener('click', function () {
        saveSubSettings({ offsetMs: (settings.offsetMs || 0) - 100 });
      });

      var inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'off-inp';
      inp.value = core.formatOffsetSec(settings.offsetMs || 0);
      inp.addEventListener('change', function () {
        var parsed = parseFloat(String(inp.value).replace(',', '.').replace('−', '-'));
        if (Number.isFinite(parsed)) {
          saveSubSettings({ offsetMs: Math.round(parsed * 1000) });
        } else {
          inp.value = core.formatOffsetSec(settings.offsetMs || 0);
        }
      });

      var btnPlus = document.createElement('button');
      btnPlus.type = 'button';
      btnPlus.className = 'off-btn';
      btnPlus.textContent = '+0.1';
      btnPlus.addEventListener('click', function () {
        saveSubSettings({ offsetMs: (settings.offsetMs || 0) + 100 });
      });

      offCtrls.appendChild(btnMinus);
      offCtrls.appendChild(inp);
      offCtrls.appendChild(btnPlus);
      offRow.appendChild(offLbl);
      offRow.appendChild(offCtrls);
      body.appendChild(offRow);

      body.appendChild(makeSep());
      body.appendChild(makeActionRow('Gaya subtitle', '›', function () {
        menuPage = 'style';
        renderMenu();
      }));
      body.appendChild(makeActionRow('Pengaturan ekstensi', '›', function () {
        menuOpen = false;
        menuEl.classList.remove('open');
        try {
          chrome.runtime.sendMessage({ type: 'philia-open-options' });
        } catch (_) {}
      }));
    } else if (menuPage === 'tracks') {
      if (!trackList.length) {
        var empty = document.createElement('div');
        empty.className = 'panel-empty';
        empty.textContent = 'Tidak ada track subtitle.';
        body.appendChild(empty);
      } else {
        trackList.forEach(function (tr) {
          var isAct = tr.lang === activeLang;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'm-row' + (isAct ? ' active' : '');
          btn.textContent = tr.lang + (isAct ? ' ✓' : '');
          btn.addEventListener('click', function () {
            selectTrack(tr.lang);
            menuPage = 'main';
            renderMenu();
          });
          body.appendChild(btn);
        });
      }
    } else if (menuPage === 'style') {
      // Font
      var fg = document.createElement('div');
      fg.className = 'style-group';
      var fl = document.createElement('div');
      fl.className = 'style-lbl';
      fl.textContent = 'Font';
      var fp = document.createElement('div');
      fp.className = 'pills';
      core.FONT_OPTIONS.forEach(function (opt) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'pill' + (settings.font === opt.id ? ' on' : '');
        b.style.fontFamily = opt.stack;
        b.textContent = opt.label;
        b.addEventListener('click', function () {
          saveSubSettings({ font: opt.id });
        });
        fp.appendChild(b);
      });
      fg.appendChild(fl);
      fg.appendChild(fp);
      body.appendChild(fg);

      // Font scale
      var sg = document.createElement('div');
      sg.className = 'style-group';
      var sl = document.createElement('div');
      sl.className = 'style-lbl';
      sl.innerHTML = '<span>Ukuran</span><span>' + settings.fontScale + '%</span>';
      var sr = document.createElement('input');
      sr.type = 'range';
      sr.min = '60';
      sr.max = '220';
      sr.step = '5';
      sr.value = String(settings.fontScale);
      sr.addEventListener('input', function () {
        saveSubSettings({ fontScale: Number(sr.value) });
      });
      sg.appendChild(sl);
      sg.appendChild(sr);
      body.appendChild(sg);

      // Letter spacing
      var lg = document.createElement('div');
      lg.className = 'style-group';
      var ll = document.createElement('div');
      ll.className = 'style-lbl';
      ll.innerHTML =
        '<span>Jarak huruf</span><span>' +
        (Math.abs(settings.letterSpacing) < 0.005 ? 'Normal' : settings.letterSpacing.toFixed(2) + 'em') +
        '</span>';
      var lr = document.createElement('input');
      lr.type = 'range';
      lr.min = '-0.02';
      lr.max = '0.25';
      lr.step = '0.01';
      lr.value = String(settings.letterSpacing);
      lr.addEventListener('input', function () {
        saveSubSettings({ letterSpacing: Number(lr.value) });
      });
      lg.appendChild(ll);
      lg.appendChild(lr);
      body.appendChild(lg);

      body.appendChild(makeSwitchRow('Latar subtitle', settings.showBackground, function () {
        saveSubSettings({ showBackground: !settings.showBackground });
      }));

      // Shadow
      var shg = document.createElement('div');
      shg.className = 'style-group';
      var shl = document.createElement('div');
      shl.className = 'style-lbl';
      shl.textContent = 'Bayangan';
      var shp = document.createElement('div');
      shp.className = 'pills-3';
      [
        { id: 'none', label: 'Mati' },
        { id: 'soft', label: 'Tipis' },
        { id: 'strong', label: 'Tebal' },
      ].forEach(function (opt) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'pill' + (settings.shadow === opt.id ? ' on' : '');
        b.textContent = opt.label;
        b.addEventListener('click', function () {
          saveSubSettings({ shadow: opt.id });
        });
        shp.appendChild(b);
      });
      shg.appendChild(shl);
      shg.appendChild(shp);
      body.appendChild(shg);

      // Outline
      var og = document.createElement('div');
      og.className = 'style-group';
      var ol = document.createElement('div');
      ol.className = 'style-lbl';
      ol.innerHTML = '<span>Outline</span><span>' + settings.outlineWidth + 'px</span>';
      var or = document.createElement('input');
      or.type = 'range';
      or.min = '0';
      or.max = '4';
      or.step = '0.5';
      or.value = String(settings.outlineWidth);
      or.addEventListener('input', function () {
        saveSubSettings({ outlineWidth: Number(or.value) });
      });
      og.appendChild(ol);
      og.appendChild(or);
      body.appendChild(og);
    }

    menuEl.appendChild(body);
    positionMenu();
  }

  function selectTrack(lang) {
    activeLang = lang;
    var key = currentVideoKey + '|' + lang;
    if (rawCuesByKey[key]) {
      rebuildActiveCues();
    } else {
      window.postMessage({ __philiaYtBridge: 'fetchTrack', videoKey: currentVideoKey, lang: lang }, '/');
    }
  }

  /* ---- YouTube player control button (real Philia logo + ON/OFF state, like Fushi) ---- */
  function updateControlBtnTint() {
    var btn = document.getElementById(BTN_ID);
    if (!btn) return;
    var active = settings.overlayEnabled && !settings.hideSubtitle;
    var img = btn.querySelector('.philia-yt-logo');
    var st = btn.querySelector('.philia-yt-state');
    if (img) {
      img.style.filter = active ? 'none' : 'grayscale(1)';
      img.style.opacity = active ? '1' : '0.58';
    }
    if (st) {
      st.textContent = active ? 'ON' : 'OFF';
      st.style.color = active ? '#a8c7fa' : 'rgba(255,255,255,0.68)';
    }
    btn.title = active ? 'Philia Subtitle (Aktif)' : 'Philia Subtitle (Nonaktif)';
  }

  function ensureControlButton() {
    var controls = document.querySelector('#movie_player .ytp-right-controls');
    if (!controls) return;
    var existing = document.getElementById(BTN_ID);
    if (existing) {
      // Guard matching Fushi: never detach/reinsert if already mounted inside controls!
      if (existing.parentNode !== controls) {
        var anchor = controls.querySelector('.ytp-subtitles-button');
        controls.insertBefore(existing, anchor || controls.firstChild || null);
      }
      updateControlBtnTint();
      return;
    }

    var btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.className = 'ytp-button';
    btn.title = 'Philia Subtitle';
    btn.setAttribute('aria-label', 'Philia Subtitle');
    btn.setAttribute('aria-haspopup', 'true');
    btn.style.cssText =
      'display:inline-flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;vertical-align:top;width:44px;height:100%;padding:0;cursor:pointer;line-height:1;';

    var img = document.createElement('img');
    img.className = 'philia-yt-logo';
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    try {
      img.src = chrome.runtime.getURL('icons/icon48.png');
    } catch (_) {}
    img.style.cssText =
      'display:block;width:22px;height:22px;border-radius:6px;object-fit:cover;border:0;transition:filter .15s,opacity .15s;';

    var stateLbl = document.createElement('span');
    stateLbl.className = 'philia-yt-state';
    stateLbl.style.cssText =
      'display:block;font-family:"Inter",system-ui,sans-serif;font-size:8px;font-weight:700;letter-spacing:0.06em;line-height:1;';

    btn.appendChild(img);
    btn.appendChild(stateLbl);

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      e.preventDefault();
      ensureStage();
      menuOpen = !menuOpen;
      menuPage = 'main';
      if (menuOpen) {
        menuEl.classList.add('open');
        renderMenu();
      } else {
        menuEl.classList.remove('open');
      }
    });
    ['mousedown', 'pointerdown', 'dblclick'].forEach(function (evt) {
      btn.addEventListener(evt, function (e) {
        e.stopPropagation();
      });
    });

    var subBtn = controls.querySelector('.ytp-subtitles-button');
    controls.insertBefore(btn, subBtn || controls.firstChild || null);
    updateControlBtnTint();
  }

  /* ---- Bridge messages from MAIN world ---- */
  window.addEventListener('message', function (ev) {
    if (ev.source !== window || !ev.data || !ev.data.__philiaYtBridge) return;
    var msg = ev.data;
    var curId = getVideoId();
    if (!curId) return;
    var expectedKey = 'yt-' + curId;
    if (msg.videoKey !== expectedKey) return;

    if (currentVideoKey !== expectedKey) {
      currentVideoKey = expectedKey;
      trackList = [];
      activeLang = '';
      activeCues = [];
    }

    if (msg.__philiaYtBridge === 'tracks' && Array.isArray(msg.tracks)) {
      trackList = msg.tracks;
      if (!activeLang) {
        activeLang = pickDefaultTrack(trackList);
      }
      if (menuOpen) renderMenu();
    } else if (msg.__philiaYtBridge === 'cues' && Array.isArray(msg.cues)) {
      rawCuesByKey[msg.videoKey + '|' + msg.lang] = {
        cues: msg.cues,
        asr: Boolean(msg.asr),
        languageCode: msg.languageCode || '',
      };
      if (!activeLang || activeLang === msg.lang) {
        activeLang = msg.lang;
        rebuildActiveCues();
      }
      if (menuOpen) renderMenu();
    }
  });

  /* ---- Storage & runtime sync ---- */
  function loadInitialState() {
    try {
      chrome.storage.local.get([core.STORAGE_KEY], function (res) {
        if (res && res[core.STORAGE_KEY]) {
          settings = core.normalizeSubSettings(res[core.STORAGE_KEY]);
          if (window.PhiliaLookup) window.PhiliaLookup.updateSettings(settings);
          applySubtitleStyles();
          applyMaskVisual();
          syncNativeCaptionVisibility();
          updateControlBtnTint();
        }
      });
      chrome.runtime.sendMessage({ type: 'philia-get-live-state' }, function (res) {
        if (!chrome.runtime.lastError && res && res.settings) {
          studyTrackVideo = res.settings.autoVideo !== false;
        }
      });
    } catch (_) {}
  }

  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === 'local' && changes[core.STORAGE_KEY]) {
        settings = core.normalizeSubSettings(changes[core.STORAGE_KEY].newValue);
        if (window.PhiliaLookup) window.PhiliaLookup.updateSettings(settings);
        rebuildActiveCues();
        applySubtitleStyles();
        applyMaskVisual();
        syncNativeCaptionVisibility();
        updateControlBtnTint();
        if (menuOpen) renderMenu();
      }
    });
  } catch (_) {}

  /* ---- Keyboard shortcuts ---- */
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!getVideoId()) return;
    var tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
    var sc = settings.shortcuts;
    if (e.code === sc.toggleSubtitle) {
      saveSubSettings({ hideSubtitle: !settings.hideSubtitle });
    } else if (e.code === sc.toggleMask) {
      saveSubSettings({ maskEnabled: !settings.maskEnabled });
    } else if (e.code === sc.togglePanel) {
      ensureStage();
      panelOpen = !panelOpen;
      panelEl.classList.toggle('open', panelOpen);
      layoutOverlay();
    } else if (e.code === sc.offsetMinus) {
      saveSubSettings({ offsetMs: (settings.offsetMs || 0) - 100 });
    } else if (e.code === sc.offsetPlus) {
      saveSubSettings({ offsetMs: (settings.offsetMs || 0) + 100 });
    } else if (e.key === 'Escape' && menuOpen) {
      menuOpen = false;
      menuEl.classList.remove('open');
    }
  });

  document.addEventListener(
    'pointerdown',
    function (e) {
      if (!menuOpen) return;
      var path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      var btn = document.getElementById(BTN_ID);
      if (path.indexOf(menuEl) >= 0 || (btn && path.indexOf(btn) >= 0)) return;
      menuOpen = false;
      menuEl.classList.remove('open');
    },
    true
  );

  document.addEventListener('fullscreenchange', function () {
    ensureStage();
    layoutOverlay();
  });

  document.addEventListener(
    'yt-navigate-start',
    function () {
      cleanupOverlayVisuals(true);
    },
    true
  );

  document.addEventListener(
    'yt-navigate-finish',
    function () {
      cleanupOverlayVisuals(false);
      var id = getVideoId();
      if (!id) {
        cleanupOverlayVisuals(true);
        return;
      }
      var nextKey = 'yt-' + id;
      if (nextKey !== currentVideoKey) {
        currentVideoKey = nextKey;
        trackList = [];
        activeLang = '';
        activeCues = [];
        lastRenderedCueIdx = -2;
        syncNativeCaptionVisibility();
        renderPanelList();
      }
      ensureControlButton();
      layoutOverlay();
      window.postMessage({ __philiaYtBridge: 'replayCues' }, '/');
    },
    true
  );

  window.addEventListener('scroll', function () {
    lastVideoRectKey = '';
    applyMaskVisual();
  }, { passive: true });

  window.addEventListener('resize', function () {
    lastVideoRectKey = '';
    applyMaskVisual();
  }, { passive: true });

  function teardownOnLeave() {
    cleanupOverlayVisuals(true);
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }
  window.addEventListener('pagehide', teardownOnLeave);
  window.addEventListener('beforeunload', teardownOnLeave);

  /* ---- Shared rAF loop for crisp overlay sync ---- */
  function tick() {
    rafId = requestAnimationFrame(tick);
    if (!getVideoId()) {
      hideMask();
      if (subWrapEl) subWrapEl.classList.remove('visible');
      lastVideoRectKey = '';
      return;
    }
    var video = getMainVideo();
    if (!video) {
      hideMask();
      if (subWrapEl) subWrapEl.classList.remove('visible');
      lastVideoRectKey = '';
      return;
    }
    var r = video.getBoundingClientRect();
    var rectKey =
      Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + ',' + Math.round(r.height) +
      '|' + (document.fullscreenElement ? 'fs' : 'n');
    if (rectKey !== lastVideoRectKey) {
      lastVideoRectKey = rectKey;
      layoutOverlay();
    }
    updateActiveCueVisual(false);
  }

  ensureStage();
  loadInitialState();
  ensureControlButton();
  setInterval(ensureControlButton, 1500);
  window.postMessage({ __philiaYtBridge: 'replayCues' }, '/');
  rafId = requestAnimationFrame(tick);
})();

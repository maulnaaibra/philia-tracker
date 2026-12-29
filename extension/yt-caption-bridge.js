/* Philia Tracker — YouTube Caption Bridge (MAIN world, document_start)
 * Mengambil daftar track & cue subtitle YouTube via fmt=json3 (pure JSON, aman Trusted Types).
 * Tidak menyisipkan/mengubah DOM YouTube sama sekali; hanya kirim data ke content script.
 */
(function () {
  'use strict';
  if (window.__philiaYtBridgeInstalled) return;
  window.__philiaYtBridgeInstalled = true;

  var CACHE_LIMIT = 24;
  var MAX_ATTEMPTS = 6;
  var cache = new Map();
  var pendingTracks = new Map(); // videoKey -> Map(label -> track)
  var lazyInFlight = new Set();
  var fetchingFor = '';
  var backoff = { id: '', attempts: 0, nextAt: 0 };

  function resetBackoff() {
    backoff = { id: '', attempts: 0, nextAt: 0 };
  }

  function noteAcquireFailure(id) {
    fetchingFor = '';
    if (backoff.id !== id) backoff = { id: id, attempts: 0, nextAt: 0 };
    backoff.attempts += 1;
    backoff.nextAt = Date.now() + 1000 * Math.pow(2, backoff.attempts);
  }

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

  function isAsrTrack(track) {
    return Boolean(track && track.kind === 'asr');
  }

  function langBase(code) {
    return String(code || '').toLowerCase().split(/[-_]/)[0];
  }

  function trackLanguageCode(track) {
    return String((track && track.languageCode) || '').replace(/\|/g, '_');
  }

  function trackLabel(track) {
    var name =
      track &&
      track.name &&
      (track.name.simpleText ||
        (Array.isArray(track.name.runs) && track.name.runs[0] && track.name.runs[0].text));
    var label = name || track.displayName || track.languageName || track.languageCode || 'und';
    if (isAsrTrack(track) && !/auto|otomatis/i.test(label)) {
      label += ' (Auto)';
    }
    return String(label).replace(/\|/g, '_');
  }

  function captionRenderer(response) {
    var r = response && response.captions && response.captions.playerCaptionsTracklistRenderer;
    return r && typeof r === 'object' ? r : null;
  }

  function currentPlayerResponse(id) {
    var candidates = [];
    try {
      var player = document.querySelector('#movie_player');
      if (player && typeof player.getPlayerResponse === 'function') {
        candidates.push(player.getPlayerResponse());
      }
    } catch (_) {}
    try {
      candidates.push(window.ytInitialPlayerResponse);
    } catch (_) {}
    for (var i = 0; i < candidates.length; i++) {
      var resp = candidates[i];
      if (resp && resp.videoDetails && resp.videoDetails.videoId === id) {
        return resp;
      }
    }
    return null;
  }

  function getCaptionHints(tracks, audioTrack, renderer) {
    var hints = { defaultTrack: null, defaultIndex: -1, audioLang: '' };
    try {
      if (audioTrack && typeof audioTrack.defaultCaptionTrackIndex === 'number') {
        hints.defaultIndex = audioTrack.defaultCaptionTrackIndex;
      }
      hints.audioLang = langBase(audioTrack && (audioTrack.languageCode || audioTrack.language));
    } catch (_) {}
    try {
      var all = renderer && Array.isArray(renderer.captionTracks) ? renderer.captionTracks : null;
      var audioTracks = renderer && Array.isArray(renderer.audioTracks) ? renderer.audioTracks : [];
      var idx = typeof renderer.defaultAudioTrackIndex === 'number' ? renderer.defaultAudioTrackIndex : 0;
      var cur = audioTracks[idx] || audioTracks[0] || null;
      if (all && cur && cur.hasDefaultTrack !== false && typeof cur.defaultCaptionTrackIndex === 'number') {
        var def = all[cur.defaultCaptionTrackIndex];
        if (def && def.languageCode) {
          hints.defaultTrack = {
            languageCode: String(def.languageCode),
            asr: isAsrTrack(def),
            vssId: String(def.vssId || ''),
          };
        }
      }
    } catch (_) {}
    return hints;
  }

  function isDefaultTrack(track, i, hints) {
    if (i === hints.defaultIndex || track.isDefault === true) return true;
    var def = hints.defaultTrack;
    if (!def) return false;
    if (def.vssId && track.vssId) return String(track.vssId) === def.vssId;
    return String(track.languageCode || '') === def.languageCode && isAsrTrack(track) === def.asr;
  }

  /* Prioritas Philia:
   * 0: Jepang manual
   * 1: Jepang auto-caption (ASR)
   * 2: Track default dari audio track
   * 3: Bahasa lain manual
   * 4: Bahasa lain ASR
   */
  function prioritizeTracks(tracks, audioTrack, renderer) {
    if (!Array.isArray(tracks)) return [];
    var hints = getCaptionHints(tracks, audioTrack, renderer);
    function rank(track, i) {
      if (!track) return 9;
      var isJa = langBase(track.languageCode) === 'ja';
      if (isJa && !isAsrTrack(track)) return 0;
      if (isJa && isAsrTrack(track)) return 1;
      if (isDefaultTrack(track, i, hints)) return 2;
      if (!isAsrTrack(track)) return 3;
      return 4;
    }
    return tracks
      .map(function (t, i) {
        return { t: t, i: i, r: rank(t, i) };
      })
      .sort(function (a, b) {
        return a.r - b.r || a.i - b.i;
      })
      .map(function (item) {
        return item.t;
      });
  }

  var EMPTY_SOURCE = { tracks: [], audioTrack: null, renderer: null };

  function runtimeTracks(id) {
    try {
      var player = document.querySelector('#movie_player');
      var data = player && typeof player.getVideoData === 'function' ? player.getVideoData() : null;
      if (data && data.video_id && data.video_id !== id) return EMPTY_SOURCE;
      var audioTrack = player && typeof player.getAudioTrack === 'function' ? player.getAudioTrack() : null;
      if (!audioTrack || !Array.isArray(audioTrack.captionTracks)) return EMPTY_SOURCE;
      return {
        tracks: audioTrack.captionTracks,
        audioTrack: audioTrack,
        renderer: captionRenderer(currentPlayerResponse(id)),
      };
    } catch (_) {
      return EMPTY_SOURCE;
    }
  }

  function responseTracks(id) {
    try {
      var resp = currentPlayerResponse(id);
      if (!resp && window.ytplayer && window.ytplayer.config && window.ytplayer.config.args) {
        var raw = window.ytplayer.config.args.player_response;
        if (typeof raw === 'string') raw = JSON.parse(raw);
        if (raw && raw.videoDetails && raw.videoDetails.videoId === id) resp = raw;
      }
      var renderer = captionRenderer(resp);
      if (!renderer || !Array.isArray(renderer.captionTracks)) return EMPTY_SOURCE;
      return { tracks: renderer.captionTracks, audioTrack: null, renderer: renderer };
    } catch (_) {
      return EMPTY_SOURCE;
    }
  }

  async function androidTracks(id) {
    try {
      if (!window.ytcfg || typeof window.ytcfg.get !== 'function') return EMPTY_SOURCE;
      var key = window.ytcfg.get('INNERTUBE_API_KEY');
      if (!key) return EMPTY_SOURCE;
      var res = await fetch('/youtubei/v1/player?key=' + encodeURIComponent(key), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'ANDROID',
              clientVersion: '20.10.38',
              hl: window.ytcfg.get('HL') || 'ja',
            },
          },
          videoId: id,
        }),
      });
      if (!res.ok) return EMPTY_SOURCE;
      var renderer = captionRenderer(await res.json());
      if (!renderer || !Array.isArray(renderer.captionTracks)) return EMPTY_SOURCE;
      return { tracks: renderer.captionTracks, audioTrack: null, renderer: renderer };
    } catch (_) {
      return EMPTY_SOURCE;
    }
  }

  function parseJson3(payload, keepWords) {
    var events = payload && Array.isArray(payload.events) ? payload.events : [];
    var cues = [];
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (!ev || !Array.isArray(ev.segs)) continue;
      var text = ev.segs
        .map(function (seg) {
          return (seg && seg.utf8) || '';
        })
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      var start = Number(ev.tStartMs);
      var dur = Number(ev.dDurationMs);
      if (!text || !Number.isFinite(start)) continue;
      if (!Number.isFinite(dur) || dur <= 0) {
        var next = events[i + 1];
        dur = next && Number.isFinite(Number(next.tStartMs))
          ? Math.max(1, Number(next.tStartMs) - start)
          : 1500;
      }
      var cue = { startMs: Math.round(start), endMs: Math.round(start + dur), text: text };
      if (keepWords && ev.segs.length > 1) {
        cue.words = ev.segs
          .map(function (seg) {
            return {
              offsetMs: Number(seg && seg.tOffsetMs) || 0,
              text: (seg && seg.utf8) || '',
            };
          })
          .filter(function (w) {
            return Boolean(w.text);
          });
      }
      cues.push(cue);
    }
    return cues;
  }

  function sortCues(cues) {
    if (!Array.isArray(cues) || cues.length < 2) return cues;
    return cues.slice().sort(function (a, b) {
      return a.startMs - b.startMs;
    });
  }

  function clampAsrOverlaps(cues) {
    var sorted = sortCues(cues);
    for (var i = 0; i < sorted.length - 1; i++) {
      var cur = sorted[i];
      var nextStart = sorted[i + 1].startMs;
      if (nextStart > cur.startMs && cur.endMs > nextStart) {
        cur.endMs = nextStart;
      }
    }
    return sorted;
  }

  async function fetchTrackCues(track) {
    var raw = track && (track.url || track.baseUrl);
    if (!raw) return [];
    var url;
    try {
      url = new URL(raw, location.href);
    } catch (_) {
      return [];
    }
    url.searchParams.set('fmt', 'json3');
    try {
      if (window.ytcfg && typeof window.ytcfg.get === 'function') {
        url.searchParams.set('c', window.ytcfg.get('INNERTUBE_CLIENT_NAME') || 'WEB');
      }
    } catch (_) {}
    try {
      var res = await fetch(url.toString(), { credentials: 'include' });
      if (!res.ok) return [];
      var json = await res.json();
      var asr = isAsrTrack(track);
      var parsed = parseJson3(json, asr);
      return asr ? clampAsrOverlaps(parsed) : sortCues(parsed);
    } catch (_) {
      return [];
    }
  }

  function putCache(key, message) {
    cache.delete(key);
    cache.set(key, message);
    while (cache.size > CACHE_LIMIT) {
      var first = cache.keys().next();
      if (first.done) break;
      cache.delete(first.value);
    }
  }

  function post(message) {
    try {
      window.postMessage(message, '/');
    } catch (_) {}
  }

  function publishCues(id, track, cues) {
    var msg = {
      __philiaYtBridge: 'cues',
      videoKey: 'yt-' + id,
      lang: trackLabel(track),
      languageCode: trackLanguageCode(track),
      asr: isAsrTrack(track),
      cues: cues,
    };
    putCache(msg.videoKey + '|' + msg.lang, msg);
    post(msg);
  }

  async function publishFromSource(id, source) {
    var tracks = prioritizeTracks(source.tracks, source.audioTrack, source.renderer);
    var byLabel = new Map();
    var seen = new Set();
    for (var i = 0; i < tracks.length; i++) {
      var t = tracks[i];
      var raw = t && (t.url || t.baseUrl);
      if (!raw) continue;
      var sig = String(t.languageCode || '') + '|' + String(t.kind || '') + '|' + raw;
      if (seen.has(sig)) continue;
      seen.add(sig);
      var label = trackLabel(t);
      if (!byLabel.has(label)) byLabel.set(label, t);
    }
    if (!byLabel.size) return 0;

    var videoKey = 'yt-' + id;
    pendingTracks.set(videoKey, byLabel);

    var listMsg = {
      __philiaYtBridge: 'tracks',
      videoKey: videoKey,
      tracks: Array.from(byLabel.entries()).map(function (entry) {
        return {
          lang: entry[0],
          languageCode: trackLanguageCode(entry[1]),
          asr: isAsrTrack(entry[1]),
        };
      }),
    };
    putCache(videoKey + '|#tracks', listMsg);
    post(listMsg);

    var topTrack = byLabel.values().next().value;
    if (!topTrack) return 0;
    var cues = await fetchTrackCues(topTrack);
    if (!cues.length || id !== getVideoId()) return 0;
    publishCues(id, topTrack, cues);
    return 1;
  }

  async function fetchLazyTrack(videoKey, lang) {
    var byLabel = pendingTracks.get(videoKey);
    var track = byLabel && byLabel.get(lang);
    if (!track) {
      post({ __philiaYtBridge: 'cuesFailed', videoKey: videoKey, lang: lang, err: 'track-not-found' });
      return;
    }
    var key = videoKey + '|' + lang;
    var cached = cache.get(key);
    if (cached) {
      post(cached);
      return;
    }
    if (lazyInFlight.has(key)) return;
    lazyInFlight.add(key);
    try {
      var cues = await fetchTrackCues(track);
      if (cues.length) {
        publishCues(videoKey.slice(3), track, cues);
      } else {
        post({ __philiaYtBridge: 'cuesFailed', videoKey: videoKey, lang: lang, err: 'empty-cues' });
      }
    } catch (err) {
      post({
        __philiaYtBridge: 'cuesFailed',
        videoKey: videoKey,
        lang: lang,
        err: String((err && err.message) || err || 'fetch-error'),
      });
    } finally {
      lazyInFlight.delete(key);
    }
  }

  async function acquire(force) {
    var id = getVideoId();
    if (!id || fetchingFor === id) return;
    if (backoff.id === id) {
      if (force) backoff.nextAt = 0;
      else if (backoff.attempts >= MAX_ATTEMPTS || Date.now() < backoff.nextAt) return;
    }
    fetchingFor = id;
    try {
      var source = runtimeTracks(id);
      var count = source.tracks.length ? await publishFromSource(id, source) : 0;
      if (!count) {
        source = responseTracks(id);
        count = source.tracks.length ? await publishFromSource(id, source) : 0;
      }
      if (!count) {
        source = await androidTracks(id);
        count = source.tracks.length ? await publishFromSource(id, source) : 0;
      }
      if (count) {
        if (backoff.id === id) resetBackoff();
      } else {
        noteAcquireFailure(id);
      }
    } catch (_) {
      noteAcquireFailure(id);
    }
  }

  window.addEventListener('message', function (ev) {
    if (ev.source !== window || !ev.data) return;
    var kind = ev.data.__philiaYtBridge;
    if (kind === 'fetchTrack') {
      fetchLazyTrack(String(ev.data.videoKey || ''), String(ev.data.lang || ''));
    } else if (kind === 'replayCues') {
      cache.forEach(function (msg) {
        post(msg);
      });
      acquire(true);
    }
  });

  document.addEventListener(
    'yt-navigate-finish',
    function () {
      fetchingFor = '';
      resetBackoff();
      acquire(true);
    },
    true
  );

  setInterval(function () {
    acquire(false);
  }, 1200);

  acquire(true);
})();

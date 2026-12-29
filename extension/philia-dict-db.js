/* Philia Tracker — Offline Jitendex JP-ID Dictionary Engine (MV3 Service Worker + Node testable)
 * Streaming zero-dependency ZIP reader + IndexedDB bucketed store (2048 hash buckets).
 * Mengunduh langsung https://philiatracker.my.id/dicts/jitendex-jp-id.zip & jlpt.zip sekali saja.
 * Pencarian HANYA EXACT MATCH (expression === cand || reading === cand), diurutkan berdasarkan
 * panjang kata terpanjang -> headword exact -> skor prioritas Jitendex (tanpa prefix/Wikipedia ngawur!).
 */
(function (root, factory) {
  var api = factory();
  try {
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
  } catch (_) {}
  if (root) root.PhiliaDictDb = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DB_NAME = 'philia_ext_jitendex_v1';
  var DB_VERSION = 1;
  var STORE_BUCKETS = 'buckets';
  var STORE_JLPT = 'jlpt';
  var STORE_META = 'meta';
  var BUCKET_COUNT = 2048;

  var JITENDEX_URL = 'https://philiatracker.my.id/dicts/jitendex-jp-id.zip';
  var JLPT_URL = 'https://philiatracker.my.id/dicts/jlpt.zip';

  var statusState = {
    status: 'idle', // idle | downloading | indexing | ready | error
    progressPct: 0,
    termCount: 0,
    revision: '',
    error: '',
  };
  var dbPromise = null;
  var installPromise = null;

  function hashBucket(key) {
    var h = 2166136261;
    for (var i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) % BUCKET_COUNT;
  }

  function katakanaToHiragana(str) {
    var out = '';
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code >= 0x30a1 && code <= 0x30f6) {
        out += String.fromCharCode(code - 0x60);
      } else {
        out += str[i];
      }
    }
    return out;
  }

  function clipText(val, maxLen) {
    var s = String(val || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
  }

  /* ---- Jitendex JP-ID Structured-Content Parser ---- */
  function extractPlainText(node) {
    if (node == null) return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) {
      var parts = [];
      for (var i = 0; i < node.length; i++) {
        parts.push(extractPlainText(node[i]));
      }
      return parts.join('');
    }
    if (typeof node !== 'object') return '';
    if (node.type === 'image') return '';
    var data = node.data && typeof node.data === 'object' ? node.data : null;
    var ct = data && typeof data.content === 'string' ? data.content : '';
    if (
      ct === 'attribution' ||
      ct === 'attribution-footnote' ||
      ct === 'backlink' ||
      ct === 'graphic' ||
      ct === 'graphic-attribution' ||
      ct === 'forms'
    ) {
      return '';
    }
    if (node.tag === 'rt' || node.tag === 'rp') return '';
    if (node.type === 'structured-content') return extractPlainText(node.content);
    return extractPlainText(node.content);
  }

  function findByContent(node, targetCt) {
    if (node == null) return '';
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        var found = findByContent(node[i], targetCt);
        if (found) return found;
      }
      return '';
    }
    if (typeof node !== 'object') return '';
    var data = node.data && typeof node.data === 'object' ? node.data : null;
    if (data && data.content === targetCt) {
      return extractPlainText(node.content);
    }
    return findByContent(node.content, targetCt);
  }

  function collectGroupTags(node, out) {
    if (!out) out = [];
    if (node == null) return out;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) collectGroupTags(node[i], out);
      return out;
    }
    if (typeof node !== 'object') return out;
    var data = node.data && typeof node.data === 'object' ? node.data : null;
    var ct = data && typeof data.content === 'string' ? data.content : '';
    if (ct === 'sense' || ct === 'extra-box' || ct === 'sense-note') return out;
    if (ct === 'part-of-speech-info' || (data && data.class === 'tag')) {
      var t = clipText(extractPlainText(node.content), 32);
      if (t && out.indexOf(t) < 0 && out.length < 4) out.push(t);
      return out;
    }
    return collectGroupTags(node.content, out);
  }

  function parseJitendexGlossary(rawGlossary) {
    var konsep = '';
    var senses = [];
    var notes = [];

    function walk(node, groupTags, curSense, parentCt) {
      if (node == null) return;
      if (typeof node === 'string' || typeof node === 'number') {
        if (parentCt === 'glossary' && curSense) {
          var g = clipText(String(node), 260);
          if (g && curSense.glosses.length < 6) curSense.glosses.push(g);
        }
        return;
      }
      if (Array.isArray(node)) {
        for (var i = 0; i < node.length; i++) walk(node[i], groupTags, curSense, parentCt);
        return;
      }
      if (typeof node !== 'object') return;
      if (node.type === 'image') return;
      var data = node.data && typeof node.data === 'object' ? node.data : null;
      var ct = data && typeof data.content === 'string' ? data.content : '';
      if (
        ct === 'attribution' ||
        ct === 'attribution-footnote' ||
        ct === 'backlink' ||
        ct === 'graphic' ||
        ct === 'graphic-attribution' ||
        ct === 'forms' ||
        ct === 'xref' ||
        ct === 'antonym'
      ) {
        return;
      }
      if (node.type === 'structured-content') {
        walk(node.content, groupTags, curSense, parentCt);
        return;
      }
      if (ct === 'info-gloss') {
        var txt = clipText(findByContent(node.content, 'info-gloss-content'), 420);
        if (txt && !konsep) konsep = txt;
        return;
      }
      if (ct === 'sense-group') {
        var tags = collectGroupTags(node.content, []);
        walk(node.content, tags, null, 'sense-group');
        return;
      }
      if (ct === 'sense') {
        var s = { tags: groupTags.slice(), glosses: [], notes: [], examples: [] };
        senses.push(s);
        walk(node.content, groupTags, s, 'sense');
        return;
      }
      if (ct === 'glossary') {
        if (curSense) {
          if (Array.isArray(node.content)) {
            for (var j = 0; j < node.content.length; j++) {
              var li = node.content[j];
              var liTxt = clipText(extractPlainText(li), 260);
              if (liTxt && curSense.glosses.length < 6) curSense.glosses.push(liTxt);
            }
          } else {
            var direct = clipText(extractPlainText(node.content), 260);
            if (direct && curSense.glosses.length < 6) curSense.glosses.push(direct);
          }
        }
        return;
      }
      if (ct === 'sense-note') {
        var nt = clipText(findByContent(node.content, 'sense-note-content'), 280);
        if (nt) {
          if (curSense && curSense.notes.length < 2) curSense.notes.push(nt);
          else if (!curSense && notes.length < 2) notes.push(nt);
        }
        return;
      }
      if (ct === 'example-sentence' || ct === 'examples') {
        if (curSense && curSense.examples.length < 2) {
          var ja = clipText(findByContent(node.content, 'example-sentence-a'), 140);
          var id = clipText(findByContent(node.content, 'example-sentence-b'), 160);
          if (ja) curSense.examples.push({ ja: ja, id: id });
        }
        return;
      }
      walk(node.content, groupTags, curSense, ct || parentCt);
    }

    if (Array.isArray(rawGlossary)) {
      for (var i = 0; i < rawGlossary.length; i++) {
        var item = rawGlossary[i];
        if (typeof item === 'string') {
          var clean = clipText(item, 260);
          if (clean) senses.push({ tags: [], glosses: [clean], notes: [], examples: [] });
        } else {
          walk(item, [], null, '');
        }
      }
    }

    // Filter out empty senses
    var cleanSenses = senses
      .filter(function (s) {
        return s.glosses.length > 0;
      })
      .slice(0, 6);

    // Strip redundant empty arrays for ultra-compact IDB storage
    var compactSenses = cleanSenses.map(function (s) {
      var o = { g: s.glosses };
      if (s.tags.length) o.t = s.tags;
      if (s.notes.length) o.n = s.notes;
      if (s.examples.length) o.e = s.examples;
      return o;
    });

    return { k: konsep, g: compactSenses, n: notes };
  }

  /* ---- Zero-Dependency Central-Directory ZIP Reader ---- */
  function listZipEntries(bytes) {
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocdOffset = -1;
    var minOff = Math.max(0, bytes.byteLength - 65557);
    for (var i = bytes.byteLength - 22; i >= minOff; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) throw new Error('Format ZIP tidak valid');
    var totalEntries = view.getUint16(eocdOffset + 10, true);
    var cdOffset = view.getUint32(eocdOffset + 16, true);
    var dec = new TextDecoder('utf-8');
    var pos = cdOffset;
    var entries = [];
    for (var e = 0; e < totalEntries; e++) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      var method = view.getUint16(pos + 10, true);
      var compSize = view.getUint32(pos + 20, true);
      var nameLen = view.getUint16(pos + 28, true);
      var extraLen = view.getUint16(pos + 30, true);
      var commentLen = view.getUint16(pos + 32, true);
      var localOff = view.getUint32(pos + 42, true);
      var name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      entries.push({ name: name, method: method, compSize: compSize, localOff: localOff });
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  async function readZipEntryText(bytes, entry) {
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var lo = entry.localOff;
    if (view.getUint32(lo, true) !== 0x04034b50) {
      throw new Error('Local header ZIP tidak valid: ' + entry.name);
    }
    var nameLen = view.getUint16(lo + 26, true);
    var extraLen = view.getUint16(lo + 28, true);
    var dataStart = lo + 30 + nameLen + extraLen;
    var compSlice = bytes.subarray(dataStart, dataStart + entry.compSize);

    if (entry.method === 0) {
      return new TextDecoder('utf-8').decode(compSlice);
    }
    if (entry.method === 8) {
      if (typeof DecompressionStream !== 'undefined') {
        var ds = new DecompressionStream('deflate-raw');
        var writer = ds.writable.getWriter();
        writer.write(compSlice);
        writer.close();
        var buf = await new Response(ds.readable).arrayBuffer();
        return new TextDecoder('utf-8').decode(buf);
      }
      throw new Error('DecompressionStream tidak tersedia');
    }
    throw new Error('Metode kompresi ZIP tidak didukung: ' + entry.method);
  }

  /* ---- IndexedDB Storage ---- */
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB tidak tersedia'));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE_BUCKETS)) db.createObjectStore(STORE_BUCKETS);
        if (!db.objectStoreNames.contains(STORE_JLPT)) db.createObjectStore(STORE_JLPT);
        if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META);
      };
      req.onsuccess = function () {
        resolve(req.result);
      };
      req.onerror = function () {
        dbPromise = null;
        reject(req.error || new Error('Gagal membuka IndexedDB kamus'));
      };
    });
    return dbPromise;
  }

  function idbGet(storeName, key) {
    return openDb().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, 'readonly');
          var req = tx.objectStore(storeName).get(key);
          req.onsuccess = function () {
            resolve(req.result);
          };
          req.onerror = function () {
            resolve(undefined);
          };
        } catch (_) {
          resolve(undefined);
        }
      });
    });
  }

  function idbPutBatch(storeName, kvPairs) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(storeName, 'readwrite');
        var st = tx.objectStore(storeName);
        for (var i = 0; i < kvPairs.length; i++) {
          st.put(kvPairs[i][1], kvPairs[i][0]);
        }
        tx.oncomplete = function () {
          resolve();
        };
        tx.onerror = function () {
          reject(tx.error || new Error('IDB write error'));
        };
      });
    });
  }

  function idbClearStore(storeName) {
    return openDb().then(function (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(storeName, 'readwrite');
          tx.objectStore(storeName).clear();
          tx.oncomplete = function () {
            resolve();
          };
          tx.onerror = function () {
            resolve();
          };
        } catch (_) {
          resolve();
        }
      });
    });
  }

  async function initStatus() {
    if (statusState.status === 'ready') return statusState;
    try {
      var meta = await idbGet(STORE_META, 'jitendex');
      if (meta && meta.termCount > 10000) {
        statusState = {
          status: 'ready',
          progressPct: 100,
          termCount: meta.termCount,
          revision: meta.revision || '',
          error: '',
        };
      }
    } catch (_) {}
    return statusState;
  }

  function getStatus() {
    return Object.assign({}, statusState);
  }

  async function isReady() {
    if (statusState.status === 'ready') return true;
    await initStatus();
    return statusState.status === 'ready';
  }

  async function installJlptQuietly() {
    try {
      var resp = await fetch(JLPT_URL);
      if (!resp.ok) return;
      var buf = await resp.arrayBuffer();
      var bytes = new Uint8Array(buf);
      var entries = listZipEntries(bytes);
      var mapObj = {};
      for (var i = 0; i < entries.length; i++) {
        if (!entries[i].name.startsWith('term_meta_bank_')) continue;
        var text = await readZipEntryText(bytes, entries[i]);
        var rows = JSON.parse(text);
        for (var j = 0; j < rows.length; j++) {
          var row = rows[j];
          var word = String((row && row[0]) || '').trim();
          var meta = row && row[2];
          var tag = '';
          if (typeof meta === 'string') tag = meta;
          else if (meta && typeof meta.displayValue === 'string') tag = meta.displayValue;
          else if (meta && typeof meta.value === 'string') tag = meta.value;
          var m = tag.match(/N[1-5]/i);
          if (word && m) mapObj[word] = m[0].toUpperCase();
        }
      }
      var pairs = Object.keys(mapObj).map(function (k) {
        return [k, mapObj[k]];
      });
      if (pairs.length > 0) {
        await idbClearStore(STORE_JLPT);
        await idbPutBatch(STORE_JLPT, pairs);
      }
    } catch (_) {}
  }

  async function installOrUpdate(force) {
    if (installPromise) return installPromise;
    if (!force && (await isReady())) return statusState;

    installPromise = (async function () {
      try {
        statusState = {
          status: 'downloading',
          progressPct: 5,
          termCount: 0,
          revision: '',
          error: '',
        };
        var resp = await fetch(JITENDEX_URL);
        if (!resp.ok) throw new Error('HTTP ' + resp.status + ' saat mengunduh Jitendex JP-ID');
        var buf = await resp.arrayBuffer();
        var bytes = new Uint8Array(buf);
        statusState.progressPct = 35;
        statusState.status = 'indexing';

        var entries = listZipEntries(bytes);
        var revision = '';
        var idxEntry = entries.find(function (e) {
          return e.name === 'index.json';
        });
        if (idxEntry) {
          try {
            var idxJson = JSON.parse(await readZipEntryText(bytes, idxEntry));
            revision = String(idxJson.revision || '');
          } catch (_) {}
        }

        var bankEntries = entries.filter(function (e) {
          return /^term_bank_\d+\.json$/i.test(e.name);
        });
        if (!bankEntries.length) throw new Error('term_bank tidak ditemukan di arsip Jitendex');

        // Keep buckets compact in memory during indexing, then write all buckets to IDB once per chunk
        var buckets = new Array(BUCKET_COUNT);
        for (var b = 0; b < BUCKET_COUNT; b++) buckets[b] = Object.create(null);

        var totalTerms = 0;
        for (var i = 0; i < bankEntries.length; i++) {
          var text = await readZipEntryText(bytes, bankEntries[i]);
          var rows = JSON.parse(text);
          for (var r = 0; r < rows.length; r++) {
            var row = rows[r];
            if (!Array.isArray(row) || row.length < 6) continue;
            var word = String(row[0] || '').trim();
            var reading = String(row[1] || '').trim();
            if (!word && !reading) continue;
            var score = Number(row[4]) || 0;
            var parsed = parseJitendexGlossary(row[5]);
            if (!parsed.k && !parsed.g.length) continue;

            var compact = {
              w: word || reading,
              r: reading,
              s: score,
              k: parsed.k,
              g: parsed.g,
            };
            if (parsed.n && parsed.n.length) compact.n = parsed.n;

            var keyW = word;
            var keyR = reading;
            var seenKeys = Object.create(null);
            if (keyW) {
              seenKeys[keyW] = 1;
              var bw = hashBucket(keyW);
              (buckets[bw][keyW] || (buckets[bw][keyW] = [])).push(compact);
            }
            if (keyR && !seenKeys[keyR]) {
              seenKeys[keyR] = 1;
              var br = hashBucket(keyR);
              (buckets[br][keyR] || (buckets[br][keyR] = [])).push(compact);
            }
            var hiraR = keyR ? katakanaToHiragana(keyR) : '';
            if (hiraR && !seenKeys[hiraR]) {
              var bh = hashBucket(hiraR);
              (buckets[bh][hiraR] || (buckets[bh][hiraR] = [])).push(compact);
            }
            totalTerms += 1;
          }
          if (i % 8 === 0 || i === bankEntries.length - 1) {
            statusState.progressPct = 35 + Math.round(((i + 1) / bankEntries.length) * 55);
          }
        }

        // Write buckets to IDB in chunks of 64 to keep transaction size nimble
        await idbClearStore(STORE_BUCKETS);
        var pairs = [];
        for (var k = 0; k < BUCKET_COUNT; k++) {
          pairs.push([k, buckets[k]]);
          if (pairs.length >= 64) {
            await idbPutBatch(STORE_BUCKETS, pairs);
            pairs = [];
          }
        }
        if (pairs.length) await idbPutBatch(STORE_BUCKETS, pairs);
        buckets = null;

        await idbPutBatch(STORE_META, [
          [
            'jitendex',
            {
              title: 'Jitendex JP-ID',
              revision: revision,
              termCount: totalTerms,
              installedAt: Date.now(),
            },
          ],
        ]);

        // Install tiny JLPT N5-N1 badge dictionary asynchronously
        installJlptQuietly().catch(function () {});

        statusState = {
          status: 'ready',
          progressPct: 100,
          termCount: totalTerms,
          revision: revision,
          error: '',
        };
        return statusState;
      } catch (err) {
        statusState = {
          status: 'error',
          progressPct: 0,
          termCount: 0,
          revision: '',
          error: String((err && err.message) || err || 'Gagal memasang kamus'),
        };
        return statusState;
      } finally {
        installPromise = null;
      }
    })();

    return installPromise;
  }

  /* ---- Exact-Match Longest-Substring Lookup ---- */
  async function lookupExact(candidates) {
    if (!(await isReady())) return [];
    if (!Array.isArray(candidates) || !candidates.length) return [];

    // Group candidates by bucket ID so we fetch each bucket from IDB at most once
    var bucketIds = Object.create(null);
    candidates.forEach(function (cand) {
      var c = String(cand || '').trim();
      if (!c) return;
      bucketIds[hashBucket(c)] = 1;
      var h = katakanaToHiragana(c);
      if (h && h !== c) bucketIds[hashBucket(h)] = 1;
    });

    var loadedBuckets = Object.create(null);
    var bKeys = Object.keys(bucketIds);
    await Promise.all(
      bKeys.map(async function (bk) {
        var bNum = Number(bk);
        loadedBuckets[bNum] = (await idbGet(STORE_BUCKETS, bNum)) || null;
      })
    );

    var results = [];
    var seenEntry = Object.create(null);

    for (var i = 0; i < candidates.length; i++) {
      var cand = String(candidates[i] || '').trim();
      if (!cand) continue;
      var variants = [cand];
      var hira = katakanaToHiragana(cand);
      if (hira && hira !== cand) variants.push(hira);

      for (var v = 0; v < variants.length; v++) {
        var key = variants[v];
        var bucket = loadedBuckets[hashBucket(key)];
        var rows = bucket && bucket[key];
        if (!Array.isArray(rows) || !rows.length) continue;

        for (var r = 0; r < rows.length; r++) {
          var row = rows[r];
          // Strict exact match ONLY — NEVER prefix/Wikipedia junk!
          var exactWord = row.w === key;
          var exactRead = row.r === key || katakanaToHiragana(row.r || '') === key;
          if (!exactWord && !exactRead) continue;

          var sig = row.w + '|' + row.r + '|' + (row.k || '').slice(0, 24);
          if (seenEntry[sig]) continue;
          seenEntry[sig] = 1;

          results.push({
            matchLen: cand.length,
            exactWord: exactWord ? 1 : 0,
            orderIdx: i,
            score: Number(row.s) || 0,
            word: row.w,
            reading: row.r,
            konsep: row.k || '',
            senses: (row.g || []).map(function (s) {
              return {
                tags: s.t || [],
                glosses: s.g || [],
                notes: s.n || [],
                examples: s.e || [],
              };
            }),
            notes: row.n || [],
          });
        }
      }
    }

    // Strict ranking:
    // 1. Exact headword match before reading-only match when same length
    // 2. Longest matched candidate first
    // 3. Highest Jitendex priority score (★ bentuk prioritas = 200)
    results.sort(function (a, b) {
      if (b.matchLen !== a.matchLen) return b.matchLen - a.matchLen;
      if (b.exactWord !== a.exactWord) return b.exactWord - a.exactWord;
      if (b.score !== a.score) return b.score - a.score;
      return a.orderIdx - b.orderIdx;
    });

    var top = results.slice(0, 6);

    // Enrich with JLPT tags
    await Promise.all(
      top.map(async function (entry) {
        try {
          var tag = (await idbGet(STORE_JLPT, entry.word)) || (entry.reading ? await idbGet(STORE_JLPT, entry.reading) : '');
          if (tag) entry.jlpt = tag;
        } catch (_) {}
      })
    );

    return top.map(function (entry) {
      var meanings = [];
      var pos = [];
      entry.senses.forEach(function (s) {
        s.tags.forEach(function (t) {
          if (t && pos.indexOf(t) < 0) pos.push(t);
        });
        s.glosses.forEach(function (g) {
          if (g && meanings.length < 6) meanings.push(g);
        });
      });
      return {
        word: entry.word,
        reading: entry.reading,
        jlpt: entry.jlpt || '',
        isPriority: entry.score >= 150,
        konsep: entry.konsep,
        senses: entry.senses,
        notes: entry.notes,
        partsOfSpeech: pos.slice(0, 3),
        meanings: meanings,
      };
    });
  }

  return {
    parseJitendexGlossary: parseJitendexGlossary,
    initStatus: initStatus,
    getStatus: getStatus,
    isReady: isReady,
    installOrUpdate: installOrUpdate,
    lookupExact: lookupExact,
  };
});

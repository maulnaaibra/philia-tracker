/**
 * Visible-page snapshot for the Page Mode paper-flip animation.
 * Clones ONLY the currently visible block elements (~10-18 nodes) onto a
 * lightweight overlay so the full multi-hundred-page book DOM never receives
 * a 3D transform or mid-turn layout thrash. The copied surface background keeps
 * the flipping sheet on the same theme/custom background as the live page.
 */

const COPY_TYPO_VARS = [
  '--jp-para-gap',
  '--jp-vocab-new',
  '--jp-vocab-learning',
  '--jp-vocab-due',
  '--jp-vocab-known',
  '--jp-vocab-ignored',
  '--jp-vocab-particle',
  '--jp-pos-noun',
  '--jp-pos-verb',
  '--jp-pos-adj',
  '--jp-pos-particle',
  '--jp-pos-adverb',
  '--jp-pos-other',
  '--jp-pitch-heiban',
  '--jp-pitch-atamadaka',
  '--jp-pitch-nakadaka',
  '--jp-pitch-odaka',
  '--jp-pitch-unknown',
  '--jp-ul-width',
  '--jp-ul-offset',
];

function getEffectiveZoom(src: HTMLElement, zoom: number): number {
  if (zoom > 0) return zoom;
  const computed = getComputedStyle(src);
  return Number.parseFloat(computed.zoom || '1') || 1;
}

function copyArticleAttrsAndStyle(
  src: HTMLElement,
  dest: HTMLElement,
  zoom: number
): void {
  const s = src.style;
  dest.style.fontFamily = s.fontFamily;
  const baseFontPx = Number.parseFloat(s.fontSize || '');
  const computed = getComputedStyle(src);
  const effectiveZoom = getEffectiveZoom(src, zoom);
  // Keep the SAME CSS zoom as the live article and the same unzoomed
  // font-size / typography. Baking the zoom into font-size (15.2px at zoom 1
  // instead of 19px at zoom 0.8) changed Chrome's glyph advance rounding:
  // every column held a slightly different number of characters, the drift
  // accumulated across the chapter and the flipping sheet ended up showing a
  // different page slice than the one on screen.
  dest.style.zoom = String(effectiveZoom);
  dest.style.fontSize = Number.isFinite(baseFontPx)
    ? `${baseFontPx}px`
    : computed.fontSize;
  dest.style.fontWeight = s.fontWeight;
  dest.style.lineHeight = s.lineHeight;
  dest.style.letterSpacing = s.letterSpacing;
  dest.style.color = computed.color;
  for (const v of COPY_TYPO_VARS) {
    const val = s.getPropertyValue(v);
    if (val) dest.style.setProperty(v, val);
  }
  for (const attr of Array.from(src.attributes)) {
    if (attr.name.startsWith('data-')) {
      dest.setAttribute(attr.name, attr.value);
    }
  }
}

function copySurfaceBackground(src: HTMLElement, dest: HTMLElement): void {
  let node: HTMLElement | null = src;
  while (node) {
    const cs = getComputedStyle(node);
    const bgColor = cs.backgroundColor;
    const alphaMatch = bgColor.match(
      /^rgba?\([^,]+,[^,]+,[^,]+(?:,\s*([0-9.]+))?\)$/
    );
    const hasColor =
      Boolean(bgColor) &&
      bgColor !== 'transparent' &&
      (!alphaMatch || alphaMatch[1] === undefined || Number(alphaMatch[1]) > 0);
    const hasImage = Boolean(cs.backgroundImage) && cs.backgroundImage !== 'none';
    if (hasColor || hasImage) {
      if (hasColor) dest.style.backgroundColor = bgColor;
      if (hasImage) {
        dest.style.backgroundImage = cs.backgroundImage;
        dest.style.backgroundSize = cs.backgroundSize;
        dest.style.backgroundPosition = cs.backgroundPosition;
        dest.style.backgroundRepeat = cs.backgroundRepeat;
      }
      return;
    }
    node = node.parentElement;
  }
}

function isVisibleBgColor(bg: string): boolean {
  if (!bg || bg === 'transparent') return false;
  const m = bg.match(/^rgba?\([^,]+,[^,]+,[^,]+(?:,\s*([0-9.]+))?\)$/);
  return !m || m[1] === undefined || Number(m[1]) > 0;
}

/**
 * Rebuild the reader's visible page surface (theme color + wallpaper / app
 * background / slideshow / paper texture + glass panel tint) inside the
 * snapshot wrapper, so the flipping sheet looks identical to the live page
 * in every theme and background mode instead of falling back to a dark slab.
 */
function buildSurfaceLayers(
  wrapper: HTMLElement,
  viewport: HTMLElement,
  article: HTMLElement,
  scale = 1
): void {
  const vpRect = viewport.getBoundingClientRect();
  const root = viewport.closest('[data-novel-reader="true"]') as HTMLElement | null;
  if (!root) {
    copySurfaceBackground(article, wrapper);
    return;
  }
  const rootRect = root.getBoundingClientRect();
  const rootCs = getComputedStyle(root);
  if (isVisibleBgColor(rootCs.backgroundColor)) {
    wrapper.style.backgroundColor = rootCs.backgroundColor;
  } else {
    copySurfaceBackground(article, wrapper);
  }
  if (rootCs.backgroundImage && rootCs.backgroundImage !== 'none') {
    wrapper.style.backgroundImage = rootCs.backgroundImage;
    wrapper.style.backgroundSize = rootCs.backgroundSize;
    wrapper.style.backgroundPosition = rootCs.backgroundPosition;
    wrapper.style.backgroundRepeat = rootCs.backgroundRepeat;
  }

  // Root-sized stage clipped to the visible page rect so absolute layers
  // (wallpaper, paper texture) keep their exact live geometry. Rect deltas
  // are divided by `scale` because the reader modal animates in with a
  // transform: scale() — getBoundingClientRect is scaled, layout is not.
  const clip = document.createElement('div');
  clip.style.cssText =
    'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;';
  const stage = document.createElement('div');
  stage.style.cssText = `position:absolute;left:${((rootRect.left - vpRect.left) / scale).toFixed(2)}px;top:${((rootRect.top - vpRect.top) / scale).toFixed(2)}px;width:${(rootRect.width / scale).toFixed(2)}px;height:${(rootRect.height / scale).toFixed(2)}px;overflow:hidden;pointer-events:none;isolation:isolate;`;

  const bgLayer = root.querySelector(
    ':scope > [data-testid="reader-bg-layer"]'
  ) as HTMLElement | null;
  if (bgLayer) {
    const clone = bgLayer.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('iframe').forEach((el) => el.remove());
    const liveVideos = Array.from(bgLayer.querySelectorAll('video'));
    const clonedVideos = Array.from(clone.querySelectorAll('video'));
    clonedVideos.forEach((video, idx) => {
      const live = liveVideos[idx];
      let replaced = false;
      try {
        if (live && live.videoWidth > 0 && live.videoHeight > 0) {
          const canvas = document.createElement('canvas');
          canvas.width = live.videoWidth;
          canvas.height = live.videoHeight;
          const ctx2d = canvas.getContext('2d');
          if (ctx2d) {
            ctx2d.drawImage(live, 0, 0, canvas.width, canvas.height);
            // Throws when the video frame is cross-origin tainted.
            ctx2d.getImageData(0, 0, 1, 1);
            canvas.className = live.className;
            canvas.style.cssText = live.style.cssText;
            video.replaceWith(canvas);
            replaced = true;
          }
        }
      } catch {
        replaced = false;
      }
      if (!replaced) video.remove();
    });
    stage.appendChild(clone);
  }

  root
    .querySelectorAll(':scope > .jp-reader-paper-layer')
    .forEach((layer) => stage.appendChild(layer.cloneNode(true)));

  if (stage.childElementCount > 0) {
    clip.appendChild(stage);
    wrapper.appendChild(clip);
  }

  // Stack ancestor tints (e.g. glass panel rgba over wallpaper) from outermost
  // to innermost, matching each layer's live box and corner radius.
  const tints: Array<{ el: HTMLElement; color: string; radius: string }> = [];
  let node: HTMLElement | null = article.parentElement;
  while (node && node !== root) {
    if (node !== viewport) {
      const cs = getComputedStyle(node);
      if (isVisibleBgColor(cs.backgroundColor)) {
        tints.unshift({
          el: node,
          color: cs.backgroundColor,
          radius: cs.borderRadius,
        });
      }
    }
    node = node.parentElement;
  }
  for (const t of tints) {
    const r = t.el.getBoundingClientRect();
    const ov = document.createElement('div');
    ov.style.position = 'absolute';
    ov.style.left = `${((r.left - vpRect.left) / scale).toFixed(2)}px`;
    ov.style.top = `${((r.top - vpRect.top) / scale).toFixed(2)}px`;
    ov.style.width = `${(r.width / scale).toFixed(2)}px`;
    ov.style.height = `${(r.height / scale).toFixed(2)}px`;
    ov.style.borderRadius = t.radius;
    ov.style.backgroundColor = t.color;
    ov.style.pointerEvents = 'none';
    wrapper.appendChild(ov);
  }
}

function getIntersectingSections(
  article: HTMLElement,
  minX: number,
  maxX: number
): HTMLElement[] {
  const out: HTMLElement[] = [];
  const children = article.children;
  for (let i = 0; i < children.length; i += 1) {
    const child = children[i];
    if (!(child instanceof HTMLElement)) continue;
    const r = child.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right >= minX && r.left <= maxX) {
      out.push(child);
    }
  }
  return out.length > 0 ? out : [article];
}

/**
 * Freeze the live rendered box of every image/svg inside a cloned block.
 * CSS for reader images uses viewport units (`max-height: min(88%, 80vh)`,
 * `max-width: 82vw`). Inside the SVG texture those units resolve against the
 * snapshot's own 848x517 viewport instead of the real window (912x672), so
 * images rendered ~20% smaller and every column after them shifted — the
 * flipping sheet showed a different page slice than the screen. Setting the
 * measured live box with !important makes the sheet layout identical.
 */
function freezeMediaBoxes(
  src: HTMLElement,
  dst: HTMLElement,
  unit: number,
  vertical = false
): void {
  const srcMedia = src.querySelectorAll<HTMLElement>('img, svg, canvas');
  const dstMedia = dst.querySelectorAll<HTMLElement>('img, svg, canvas');
  const n = Math.min(srcMedia.length, dstMedia.length);
  for (let i = 0; i < n; i += 1) {
    const s = srcMedia[i];
    const d = dstMedia[i];
    const r = s.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    d.style.setProperty(
      'width',
      `${(r.width / unit).toFixed(2)}px`,
      'important'
    );
    d.style.setProperty(
      'height',
      `${(r.height / unit).toFixed(2)}px`,
      'important'
    );
    d.style.setProperty('max-width', 'none', 'important');
    d.style.setProperty('max-height', 'none', 'important');
    if (vertical) {
      // Di tulisan vertikal (vertical-rl) margin kanan gambar (sisi start)
      // runtuh keluar dari paragraf di live, sedangkan di clone paragraf
      // ber-lebar auto margin itu ikut dihitung → gambar bergeser ~20px ke
      // kiri/kanan saat halaman jadi lembaran. Nolkan margin kanan supaya
      // posisi gambar identik dengan live.
      d.style.setProperty('margin-right', '0', 'important');
    }
  }
}

// Blok kontainer (mis. section > div > .main > ratusan <p>) tidak boleh
// dikloning utuh: seluruh bab ikut masuk snapshot, subset font jadi
// kelebihan karakter (sebagian glyph jatuh ke font fallback) dan lebar
// kolom bergeser → lembaran gulung menampilkan potongan halaman lain.
// Turun ke anak-anaknya dan kloning hanya blok yang kelihatan.
const CONTAINER_TAGS = new Set([
  'DIV',
  'SECTION',
  'ARTICLE',
  'MAIN',
  'UL',
  'OL',
  'DL',
]);
const BLOCK_CHILD_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'BLOCKQUOTE',
  'PRE',
  'TABLE',
  'FIGURE',
  'HR',
  'UL',
  'OL',
  'DL',
  'DIV',
  'SECTION',
  'ARTICLE',
  'MAIN',
]);
const TEXT_BLOCK_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'BLOCKQUOTE',
  'PRE',
]);
const isBlockContainer = (el: HTMLElement): boolean => {
  if (!CONTAINER_TAGS.has(el.tagName)) return false;
  for (const child of Array.from(el.children)) {
    if (
      child instanceof HTMLElement &&
      BLOCK_CHILD_TAGS.has(child.tagName)
    ) {
      return true;
    }
  }
  return false;
};

export function captureVisiblePageSnapshot(
  viewport: HTMLElement,
  article: HTMLElement,
  writingMode: 'vertical' | 'horizontal',
  pageW: number,
  stride: number,
  zoom = 1
): HTMLElement | null {
  const vpRect = viewport.getBoundingClientRect();
  // The reader modal animates in with transform: scale(); getBoundingClientRect
  // is scaled then while CSS layout is not. Recover layout-space size and
  // offsets so a snapshot taken mid-animation (precache runs 1.2s after open)
  // matches the settled page exactly — otherwise the cached texture is 2.5%
  // smaller and the flipping sheet shows a different page slice.
  const layoutW = viewport.offsetWidth;
  const scale = layoutW > 0 && vpRect.width > 0 ? vpRect.width / layoutW : 1;
  const W = vpRect.width / scale;
  const H = vpRect.height / scale;
  if (W < 60 || H < 60) return null;

  if (writingMode === 'vertical') {
    const z = getEffectiveZoom(article, zoom);
    const cssW = W / z;
    const cssH = H / z;
    const sections = getIntersectingSections(
      article,
      vpRect.left - 80,
      vpRect.right + 80
    );
    const wrapper = document.createElement('div');
    wrapper.style.position = 'relative';
    wrapper.style.width = `${W}px`;
    wrapper.style.height = `${H}px`;
    wrapper.style.overflow = 'hidden';
    wrapper.style.pointerEvents = 'none';
    wrapper.style.zoom = '1';
    buildSurfaceLayers(wrapper, viewport, article, scale);

    const snap = document.createElement('div');
    // Salin class artikel (jp-writing-vertical, jp-paged-v-article, dst) supaya
    // aturan CSS turunan seperti .jp-paged-v-article img dan divider ikut
    // berlaku identik dengan halaman live — kalau tidak, ukuran gambar beda
    // dan lebar kolom bergeser puluhan px di sepanjang bab.
    snap.className = `jp-novel-reader-content jp-vertical-content jp-chapter-section ${article.className}`;
    snap.style.position = 'absolute';
    snap.style.left = '0';
    snap.style.top = '0';
    snap.style.zIndex = '1';
    snap.style.minWidth = '0';
    snap.style.maxWidth = 'none';
    // Ukuran dalam CSS px sebelum zoom; zoom yang sama dengan artikel live
    // (lihat copyArticleAttrsAndStyle) membuat patahan baris identik.
    snap.style.width = `${cssW}px`;
    snap.style.height = `${cssH}px`;
    snap.style.overflow = 'hidden';
    snap.style.padding = '0';
    snap.style.margin = '0';
    snap.style.pointerEvents = 'none';
    copyArticleAttrsAndStyle(article, snap, zoom);

    const MAX_CLONED_BLOCKS = 48;
    let clonedCount = 0;
    const unit = scale * z;
    const visit = (el: HTMLElement) => {
      if (clonedCount >= MAX_CLONED_BLOCKS) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (r.right < vpRect.left - 32 || r.left > vpRect.right + 32) {
        return;
      }
      if (isBlockContainer(el)) {
        for (const child of Array.from(el.children)) {
          if (child instanceof HTMLElement) visit(child);
          if (clonedCount >= MAX_CLONED_BLOCKS) return;
        }
        return;
      }
      const clone = el.cloneNode(true) as HTMLElement;
      clone.style.position = 'absolute';
      clone.style.left = `${((r.left - vpRect.left) / unit).toFixed(2)}px`;
      clone.style.top = `${((r.top - vpRect.top) / unit).toFixed(2)}px`;
      // Paragraf teks: biarkan lebar auto seperti di live. Memaksa lebar
      // eksplisit mengubah posisi baris di dalam blok (line box rata kanan
      // dihitung dari lebar natural), teks bergeser ~5px. Tinggi tetap
      // dikunci supaya jumlah baris/kolom sama dengan halaman live.
      const hasMedia = el.querySelector('img, svg, canvas') !== null;
      if (TEXT_BLOCK_TAGS.has(el.tagName) && !hasMedia) {
        clone.style.width = 'auto';
      } else {
        // Blok berisi gambar/svg: kunci lebar ke ukuran live. Lebar auto
        // membuat shrink-to-fit menghitung margin gambar sehingga gambar
        // bergeser ~20px dibanding halaman live.
        clone.style.width = `${(r.width / unit).toFixed(2)}px`;
      }
      clone.style.height = `${(r.height / unit).toFixed(2)}px`;
      clone.style.margin = '0';
      clone.style.writingMode = 'vertical-rl';
      clone.style.setProperty('-webkit-writing-mode', 'vertical-rl');
      clone.style.textOrientation = 'mixed';
      freezeMediaBoxes(el, clone, unit, true);
      snap.appendChild(clone);
      clonedCount += 1;
    };
    for (const sec of sections) {
      visit(sec);
      if (clonedCount >= MAX_CLONED_BLOCKS) break;
    }
    if (clonedCount === 0) return null;
    wrapper.appendChild(snap);
    return wrapper;
  }

  // Horizontal CSS multi-column Page mode
  const sections = getIntersectingSections(
    article,
    vpRect.left - 80,
    vpRect.right + 80
  );
  type HBlock = { el: HTMLElement; frag: DOMRect; priorH: number; split: boolean };
  const visibleBlocks: HBlock[] = [];

  // Sama seperti mode vertikal: blok kontainer (section > div > .main >
  // ratusan <p>) tidak boleh dikloning utuh — seluruh section ikut masuk,
  // subset font (maks ~800 glyph unik) terpotong, sisa glyph jatuh ke font
  // sistem dengan metrik berbeda, patahan baris bergeser dan lembaran
  // gulung menampilkan potongan halaman lain (teks terlihat melompat saat
  // gulungan mulai). Turun ke blok daun dan kloning hanya blok yang
  // terlihat, lalu tempatkan tiap blok secara absolut seperti mode vertikal.
  //
  // Kenapa absolut, bukan aliran multicol + spacer: saat dirender di dalam
  // SVG foreignObject (rasterisasi tekstur), Chrome menghitung jarak antar
  // paragraf ~3px lebih renggang daripada DOM live. Selisih itu menumpuk di
  // 12 paragraf → baris bawah bergeser satu baris penuh dan lembaran gulung
  // tampak "melompat" dibanding halaman aslinya. Dengan posisi absolut dari
  // getBoundingClientRect live, tiap blok duduk di koordinat yang sama persis.
  const MAX_H_BLOCKS = 64;
  const visit = (el: HTMLElement) => {
    if (visibleBlocks.length >= MAX_H_BLOCKS) return;
    const all = Array.from(el.getClientRects()).filter(
      (rc) => rc.width > 0 && rc.height > 0
    );
    if (all.length === 0) return;
    const hitIndex = all.findIndex(
      (rc) => rc.right > vpRect.left - 2 && rc.left < vpRect.right + 2
    );
    if (hitIndex < 0) return;
    if (isBlockContainer(el)) {
      for (const child of Array.from(el.children)) {
        if (child instanceof HTMLElement) visit(child);
        if (visibleBlocks.length >= MAX_H_BLOCKS) return;
      }
      return;
    }
    let priorH = 0;
    for (let i = 0; i < hitIndex; i += 1) priorH += all[i].height;
    visibleBlocks.push({
      el,
      frag: all[hitIndex],
      priorH,
      split: all.length > 1,
    });
  };
  for (const sec of sections) {
    visit(sec);
    if (visibleBlocks.length >= MAX_H_BLOCKS) break;
  }

  if (visibleBlocks.length === 0) return null;

  const z = getEffectiveZoom(article, zoom);
  const unit = scale * z;
  const safePageW = Math.max(160, pageW);
  const cssPageW = safePageW / z;
  const cssH = H / z;

  const wrapper = document.createElement('div');
  wrapper.style.position = 'relative';
  wrapper.style.width = `${W}px`;
  wrapper.style.height = `${H}px`;
  wrapper.style.overflow = 'hidden';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.zoom = '1';
  buildSurfaceLayers(wrapper, viewport, article, scale);

  const content = document.createElement('div');
  content.style.position = 'absolute';
  content.style.inset = '0';
  content.style.zIndex = '1';
  content.style.overflow = 'hidden';
  content.style.pointerEvents = 'none';

  const mini = document.createElement('div');
  mini.className = `${article.className} jp-chapter-section`;
  copyArticleAttrsAndStyle(article, mini, zoom);
  mini.style.position = 'absolute';
  mini.style.left = '0';
  mini.style.top = '0';
  mini.style.width = `${cssPageW}px`;
  mini.style.height = `${cssH}px`;
  mini.style.overflow = 'hidden';
  mini.style.padding = '0';
  mini.style.margin = '0';
  mini.style.setProperty('--jp-page-width', `${cssPageW}px`);
  mini.style.setProperty('--jp-page-gap', `${Math.max(0, stride - safePageW) / z}px`);

  for (const { el, frag, priorH, split } of visibleBlocks) {
    const clone = el.cloneNode(true) as HTMLElement;
    clone.style.position = 'absolute';
    clone.style.left = `${((frag.left - vpRect.left) / unit).toFixed(2)}px`;
    clone.style.top = `${((frag.top - vpRect.top - priorH) / unit).toFixed(2)}px`;
    clone.style.margin = '0';
    const hasMedia = el.querySelector('img, svg, canvas') !== null;
    if (TEXT_BLOCK_TAGS.has(el.tagName) && !hasMedia) {
      // Kunci lebar ke lebar kolom live supaya patahan baris identik.
      clone.style.width = `${(frag.width / unit).toFixed(2)}px`;
      if (split) {
        // Paragraf yang terpotong antar-kolom: biarkan tinggi natural, teks
        // baris sebelumnya berada di atas viewport (ter-clip) dan baris
        // lanjutan mendarat tepat di fragmen yang terlihat.
        clone.style.height = 'auto';
        clone.style.overflow = 'visible';
      } else {
        clone.style.height = `${(frag.height / unit).toFixed(2)}px`;
      }
    } else {
      clone.style.width = `${(frag.width / unit).toFixed(2)}px`;
      clone.style.height = `${(frag.height / unit).toFixed(2)}px`;
      clone.style.maxWidth = 'none';
      clone.style.maxHeight = 'none';
    }
    // Furigana (rt) di live menumpang di atas baris sebelumnya (tidak
    // menambah tinggi baris), KECUALI blok pertama di puncak kolom. Clone
    // absolut berdiri sendiri tanpa baris sebelumnya, jadi semua rt ikut
    // mendorong baris turun ~5px. Kunci tiap rt ke koordinat live (absolut
    // terhadap blok) supaya tinggi baris & posisi furigana identik; blok di
    // puncak kolom dibiarkan inline karena di live pun line box-nya melebar.
    const cloneRts = clone.querySelectorAll('rt');
    const atColumnTop = Math.abs(frag.top - vpRect.top) < 0.5 * unit;
    if (cloneRts.length > 0 && !atColumnTop) {
      const liveRts = el.querySelectorAll('rt');
      const nRts = Math.min(cloneRts.length, liveRts.length);
      for (let ri = 0; ri < nRts; ri += 1) {
        const cRt = cloneRts[ri] as HTMLElement;
        const rr = liveRts[ri].getBoundingClientRect();
        const inColumn =
          rr.right > vpRect.left - 4 && rr.left < vpRect.right + 4;
        cRt.style.position = 'absolute';
        cRt.style.margin = '0';
        cRt.style.padding = '0';
        cRt.style.whiteSpace = 'nowrap';
        cRt.style.lineHeight = 'normal';
        if (inColumn) {
          cRt.style.left = `${((rr.left - frag.left) / unit).toFixed(2)}px`;
          cRt.style.top = `${((rr.top - frag.top + priorH) / unit).toFixed(2)}px`;
        } else {
          cRt.style.left = '0';
          cRt.style.top = '0';
          cRt.style.visibility = 'hidden';
        }
      }
    }
    freezeMediaBoxes(el, clone, unit);
    mini.appendChild(clone);
  }
  content.appendChild(mini);
  wrapper.appendChild(content);
  return wrapper;
}

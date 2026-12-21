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

function copyArticleAttrsAndStyle(
  src: HTMLElement,
  dest: HTMLElement,
  zoom: number
): void {
  const s = src.style;
  dest.style.fontFamily = s.fontFamily;
  const baseFontPx = Number.parseFloat(s.fontSize || '');
  const computed = getComputedStyle(src);
  const effectiveZoom =
    zoom > 0 ? zoom : Number.parseFloat(computed.zoom || '1') || 1;
  // Snapshot lives outside the zoomed article; render it at zoom 1 with
  // physical pixel sizes so geometry matches the zoomed live page exactly.
  dest.style.zoom = '1';
  dest.style.fontSize = Number.isFinite(baseFontPx)
    ? `${(baseFontPx * effectiveZoom).toFixed(2)}px`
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

export function captureVisiblePageSnapshot(
  viewport: HTMLElement,
  article: HTMLElement,
  writingMode: 'vertical' | 'horizontal',
  pageW: number,
  stride: number,
  zoom = 1
): HTMLElement | null {
  const vpRect = viewport.getBoundingClientRect();
  const W = vpRect.width;
  const H = vpRect.height;
  if (W < 60 || H < 60) return null;

  if (writingMode === 'vertical') {
    const sections = getIntersectingSections(
      article,
      vpRect.left - 80,
      vpRect.right + 80
    );
    const snap = document.createElement('div');
    snap.className = 'jp-novel-reader-content jp-vertical-content';
    snap.style.position = 'relative';
    snap.style.width = `${W}px`;
    snap.style.height = `${H}px`;
    snap.style.overflow = 'hidden';
    snap.style.padding = '0';
    snap.style.margin = '0';
    snap.style.pointerEvents = 'none';
    copyArticleAttrsAndStyle(article, snap, zoom);
    copySurfaceBackground(article, snap);

    let clonedCount = 0;
    for (const sec of sections) {
      const blocks = sec.children;
      for (let i = 0; i < blocks.length; i += 1) {
        const el = blocks[i];
        if (!(el instanceof HTMLElement)) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.right < vpRect.left - 32 || r.left > vpRect.right + 32) {
          continue;
        }
        const clone = el.cloneNode(true) as HTMLElement;
        clone.style.position = 'absolute';
        clone.style.left = `${(r.left - vpRect.left).toFixed(2)}px`;
        clone.style.top = `${(r.top - vpRect.top).toFixed(2)}px`;
        clone.style.width = `${r.width.toFixed(2)}px`;
        clone.style.height = `${r.height.toFixed(2)}px`;
        clone.style.margin = '0';
        clone.style.writingMode = 'vertical-rl';
        clone.style.setProperty('-webkit-writing-mode', 'vertical-rl');
        clone.style.textOrientation = 'mixed';
        snap.appendChild(clone);
        clonedCount += 1;
        if (clonedCount >= 48) break;
      }
      if (clonedCount >= 48) break;
    }
    return clonedCount > 0 ? snap : null;
  }

  // Horizontal CSS multi-column Page mode
  const sections = getIntersectingSections(
    article,
    vpRect.left - 80,
    vpRect.right + 80
  );
  const visibleBlocks: HTMLElement[] = [];
  let firstBlockStartRect: DOMRect | null = null;

  for (const sec of sections) {
    const blocks = sec.children;
    for (let i = 0; i < blocks.length; i += 1) {
      const el = blocks[i];
      if (!(el instanceof HTMLElement)) continue;
      const rects = el.getClientRects();
      let hit = false;
      for (let j = 0; j < rects.length; j += 1) {
        const rc = rects[j];
        if (rc.width === 0 && rc.height === 0) continue;
        if (rc.right >= vpRect.left - 8 && rc.left <= vpRect.right + 8) {
          hit = true;
          break;
        }
      }
      if (hit) {
        if (!firstBlockStartRect) {
          firstBlockStartRect = rects[0] ?? el.getBoundingClientRect();
        }
        visibleBlocks.push(el);
        if (visibleBlocks.length >= 42) break;
      }
    }
    if (visibleBlocks.length >= 42) break;
  }

  if (visibleBlocks.length === 0 || !firstBlockStartRect) return null;

  const safePageW = Math.max(160, pageW);
  const gap = Math.max(0, stride - safePageW);
  const scrollLeft = Math.max(0, viewport.scrollLeft || 0);
  const pageIdx = Math.max(0, Math.round(scrollLeft / Math.max(1, stride)));
  // Kolom tempat blok pertama yang kelihatan mulai (di koordinat artikel penuh).
  const colStart = Math.max(
    0,
    Math.round(
      (firstBlockStartRect.left + scrollLeft - vpRect.left) /
        Math.max(1, stride)
    )
  );
  const topOffset = Math.max(
    0,
    Math.min(H - 1, Math.round(firstBlockStartRect.top - vpRect.top))
  );

  const wrapper = document.createElement('div');
  wrapper.style.position = 'relative';
  wrapper.style.width = `${W}px`;
  wrapper.style.height = `${H}px`;
  wrapper.style.overflow = 'hidden';
  wrapper.style.pointerEvents = 'none';
  wrapper.style.zoom = '1';
  copySurfaceBackground(article, wrapper);

  const mini = document.createElement('div');
  mini.className = article.className;
  copyArticleAttrsAndStyle(article, mini, zoom);
  mini.style.width = `${safePageW}px`;
  mini.style.height = `${H}px`;
  mini.style.setProperty('--jp-page-width', `${safePageW}px`);
  mini.style.setProperty('--jp-page-gap', `${gap}px`);
  // Geser supaya kolom halaman aktif pas di viewport overlay.
  if (pageIdx > 0) {
    mini.style.transform = `translate3d(${-(pageIdx * stride)}px, 0, 0)`;
  }

  // Spacer multicol: isi kolom sebelum blok pertama + offset vertikal aslinya,
  // jadi patahan baris antar-kolom identik dengan halaman asli.
  const spacerHeight = colStart * H + topOffset;
  if (spacerHeight > 1) {
    const spacer = document.createElement('div');
    spacer.style.display = 'block';
    spacer.style.height = `${spacerHeight.toFixed(1)}px`;
    spacer.style.width = '1px';
    spacer.style.margin = '0';
    spacer.style.padding = '0';
    spacer.style.border = '0';
    spacer.style.fontSize = '0';
    spacer.style.lineHeight = '0';
    spacer.style.breakInside = 'auto';
    spacer.style.pageBreakInside = 'auto';
    mini.appendChild(spacer);
  }
  for (const el of visibleBlocks) {
    mini.appendChild(el.cloneNode(true));
  }
  wrapper.appendChild(mini);
  return wrapper;
}

/**
 * Lightweight, 60fps cylindrical paper-curl page turn engine for Page Mode.
 * Clones ONLY the currently visible block elements (~10-18 nodes) onto a
 * `contain: strict` overlay stage so the full multi-hundred-page book DOM
 * never receives a 3D transform or mid-turn layout thrash.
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
  dest: HTMLElement
): void {
  const s = src.style;
  dest.style.fontFamily = s.fontFamily;
  dest.style.fontSize = s.fontSize;
  dest.style.fontWeight = s.fontWeight;
  dest.style.lineHeight = s.lineHeight;
  dest.style.letterSpacing = s.letterSpacing;
  const computed = getComputedStyle(src);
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
  stride: number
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
    copyArticleAttrsAndStyle(article, snap);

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

  const mini = document.createElement('div');
  mini.className = article.className;
  copyArticleAttrsAndStyle(article, mini);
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

export interface PaperCurlOptions {
  stage: HTMLElement;
  front: HTMLElement;
  underShadow: HTMLElement;
  flap: HTMLElement;
  flapGhost: HTMLElement;
  snapshot: HTMLElement;
  peelDir: 'ltr' | 'rtl';
  width: number;
  durationMs?: number;
  onFinish: () => void;
}

export function startPaperCurlAnimation(opts: PaperCurlOptions): () => void {
  const {
    stage,
    front,
    underShadow,
    flap,
    flapGhost,
    snapshot,
    peelDir,
    width,
    durationMs = 480,
    onFinish,
  } = opts;

  front.replaceChildren(snapshot);
  const ghostClone = snapshot.cloneNode(true) as HTMLElement;
  flapGhost.replaceChildren(ghostClone);

  stage.dataset.curlDir = peelDir;
  stage.dataset.curlActive = 'true';
  stage.style.display = 'block';

  let rafId: number | null = null;
  let done = false;
  const startMs = performance.now();
  const maxFlapW = Math.min(width * 0.34, 360);

  const cleanupDom = () => {
    stage.style.display = 'none';
    delete stage.dataset.curlActive;
    front.style.clipPath = '';
    flap.style.width = '0px';
    flap.style.opacity = '0';
    front.replaceChildren();
    flapGhost.replaceChildren();
  };

  const applyFrame = (p: number) => {
    const sinP = Math.sin(p * Math.PI);
    const flapW = Math.round(Math.pow(Math.max(0, sinP), 0.72) * maxFlapW);
    flapGhost.style.transformOrigin = 'left top';
    flapGhost.style.width = `${width}px`;

    if (peelDir === 'ltr') {
      const creaseX = p * width;
      front.style.clipPath = `inset(0 0 0 ${creaseX.toFixed(1)}px)`;
      underShadow.style.transform = `translate3d(${(creaseX - 54).toFixed(1)}px, 0, 0)`;
      underShadow.style.opacity = (sinP * 0.9).toFixed(3);
      flap.style.width = `${Math.max(0, flapW)}px`;
      flap.style.transform = `translate3d(${creaseX.toFixed(1)}px, 0, 0)`;
      flap.style.opacity = flapW > 2 ? '1' : '0';
      flapGhost.style.transform = `translate3d(${creaseX.toFixed(1)}px, 0, 0) scaleX(-1)`;
    } else {
      const creaseX = (1 - p) * width;
      front.style.clipPath = `inset(0 ${(width - creaseX).toFixed(1)}px 0 0)`;
      underShadow.style.transform = `translate3d(${creaseX.toFixed(1)}px, 0, 0)`;
      underShadow.style.opacity = (sinP * 0.9).toFixed(3);
      flap.style.width = `${Math.max(0, flapW)}px`;
      flap.style.transform = `translate3d(${(creaseX - flapW).toFixed(1)}px, 0, 0)`;
      flap.style.opacity = flapW > 2 ? '1' : '0';
      flapGhost.style.transform = `translate3d(${(flapW + creaseX).toFixed(1)}px, 0, 0) scaleX(-1)`;
    }
  };

  // Paint initial frame immediately so there is zero flash of the new page
  applyFrame(0.02);

  const tick = (now: number) => {
    if (done) return;
    const t = Math.min(1, Math.max(0, (now - startMs) / durationMs));
    const eased =
      t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    applyFrame(eased);
    if (t >= 1) {
      done = true;
      rafId = null;
      cleanupDom();
      onFinish();
      return;
    }
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);

  return () => {
    if (done) return;
    done = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    cleanupDom();
  };
}

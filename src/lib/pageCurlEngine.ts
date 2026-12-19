/**
 * 100% GPU-composited diagonal ("nyerong") corner paper-curl engine for Page Mode.
 * - Clones ONLY visible blocks (~10-18 nodes) so the full book DOM is never transformed.
 * - Fixes horizontal CSS multi-column wrap offset by tracking the block's first rect origin.
 * - Uses frame-locked Web Animations (transform + opacity ONLY) — zero width reflows,
 *   zero clip-path, zero filter blur, zero JS rAF loop during animation.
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

function copyArticleAttrsAndStyle(src: HTMLElement, dest: HTMLElement): void {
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
    snap.className = article.className
      .split(/\s+/)
      .filter((c) => c && c !== 'jp-paged-v-article')
      .join(' ');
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

  // Horizontal CSS multi-column Page mode: preserve exact column-wrap origin!
  const sections = getIntersectingSections(
    article,
    vpRect.left - 80,
    vpRect.right + 80
  );
  const visibleBlocks: HTMLElement[] = [];
  let firstBlockOriginRect: DOMRect | null = null;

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
        if (!firstBlockOriginRect) {
          firstBlockOriginRect = rects[0] ?? el.getBoundingClientRect();
        }
        visibleBlocks.push(el);
        if (visibleBlocks.length >= 42) break;
      }
    }
    if (visibleBlocks.length >= 42) break;
  }

  if (visibleBlocks.length === 0 || !firstBlockOriginRect) return null;

  const safePageW = Math.max(160, pageW);
  const gap = Math.max(0, stride - safePageW);
  const colsBefore =
    firstBlockOriginRect.left < vpRect.left - 6
      ? Math.max(
          1,
          Math.round(
            (vpRect.left - firstBlockOriginRect.left) / Math.max(1, stride)
          )
        )
      : 0;
  // Always apply padTop (both col 0 and wrapped col > 0!) so wrapped lines break identically
  const padTop = Math.max(0, firstBlockOriginRect.top - vpRect.top);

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
  if (colsBefore > 0) {
    mini.style.transform = `translate3d(${-(colsBefore * stride)}px, 0, 0)`;
  }

  if (padTop > 1) {
    const spacer = document.createElement('div');
    spacer.style.height = `${padTop.toFixed(1)}px`;
    spacer.style.width = '1px';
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
  rotator: HTMLElement;
  mask: HTMLElement;
  frontInner: HTMLElement;
  underShadow: HTMLElement;
  flapPos: HTMLElement;
  flapScale: HTMLElement;
  snapshot: HTMLElement;
  peelDir: 'ltr' | 'rtl';
  width: number;
  height: number;
  durationMs?: number;
  onFinish: () => void;
}

export function startPaperCurlAnimation(opts: PaperCurlOptions): () => void {
  const {
    stage,
    rotator,
    mask,
    frontInner,
    underShadow,
    flapPos,
    flapScale,
    snapshot,
    peelDir,
    width,
    height,
    durationMs = 460,
    onFinish,
  } = opts;

  // True diagonal ("nyerong") corner curl angle:
  // - Vertical RTL NEXT ('ltr'): bottom-left → up-right (\ tilt -14deg)
  // - Horizontal LTR NEXT ('rtl'): bottom-right → up-left (/ tilt +14deg)
  const angleDeg = peelDir === 'ltr' ? -14 : 14;
  const rad = (Math.abs(angleDeg) * Math.PI) / 180;
  const diag = Math.ceil(Math.hypot(width, height)) + 24;
  const halfProj = (width / 2) * Math.cos(rad) + (height / 2) * Math.sin(rad);
  const xMin = diag / 2 - halfProj - 16;
  const xMax = diag / 2 + halfProj + 16;
  const flapW = Math.min(Math.round(width * 0.26), 280);

  // Set static layer geometry ONCE (never mutated during animation -> zero reflow)
  rotator.style.width = `${diag}px`;
  rotator.style.height = `${diag}px`;
  rotator.style.left = `${(width - diag) / 2}px`;
  rotator.style.top = `${(height - diag) / 2}px`;
  rotator.style.transform = `rotate(${angleDeg}deg)`;

  mask.style.width = `${diag}px`;
  mask.style.height = `${diag}px`;

  frontInner.style.width = `${width}px`;
  frontInner.style.height = `${height}px`;
  frontInner.style.left = `${(diag - width) / 2}px`;
  frontInner.style.top = `${(diag - height) / 2}px`;
  frontInner.style.transformOrigin = 'center center';
  frontInner.replaceChildren(snapshot);

  flapPos.style.width = `${flapW}px`;
  flapPos.style.height = `${diag}px`;
  flapScale.style.transformOrigin =
    peelDir === 'ltr' ? 'left center' : 'right center';

  stage.dataset.curlDir = peelDir;
  stage.dataset.curlActive = 'true';
  stage.style.display = 'block';

  const sharedEasing = 'cubic-bezier(0.28, 0.08, 0.24, 1)';
  const moveTiming: KeyframeAnimationOptions = {
    duration: durationMs,
    easing: sharedEasing,
    fill: 'forwards',
  };
  const linearTiming: KeyframeAnimationOptions = {
    duration: durationMs,
    easing: 'linear',
    fill: 'forwards',
  };

  let startMaskX: number;
  let endMaskX: number;
  let startShadowX: number;
  let endShadowX: number;
  let startFlapX: number;
  let endFlapX: number;

  if (peelDir === 'ltr') {
    startMaskX = xMin;
    endMaskX = xMax;
    startShadowX = xMin - 58;
    endShadowX = xMax - 58;
    startFlapX = xMin;
    endFlapX = xMax;
  } else {
    startMaskX = xMax - diag;
    endMaskX = xMin - diag;
    startShadowX = xMax;
    endShadowX = xMin;
    startFlapX = xMax - flapW;
    endFlapX = xMin - flapW;
  }

  const anims: Animation[] = [
    mask.animate(
      [
        { transform: `translate3d(${startMaskX.toFixed(1)}px, 0, 0)` },
        { transform: `translate3d(${endMaskX.toFixed(1)}px, 0, 0)` },
      ],
      moveTiming
    ),
    frontInner.animate(
      [
        {
          transform: `translate3d(${(-startMaskX).toFixed(1)}px, 0, 0) rotate(${-angleDeg}deg)`,
        },
        {
          transform: `translate3d(${(-endMaskX).toFixed(1)}px, 0, 0) rotate(${-angleDeg}deg)`,
        },
      ],
      moveTiming
    ),
    underShadow.animate(
      [
        {
          transform: `translate3d(${startShadowX.toFixed(1)}px, 0, 0)`,
          opacity: 0.15,
        },
        {
          transform: `translate3d(${(
            (startShadowX + endShadowX) *
            0.5
          ).toFixed(1)}px, 0, 0)`,
          opacity: 0.9,
          offset: 0.5,
        },
        {
          transform: `translate3d(${endShadowX.toFixed(1)}px, 0, 0)`,
          opacity: 0,
        },
      ],
      moveTiming
    ),
    flapPos.animate(
      [
        { transform: `translate3d(${startFlapX.toFixed(1)}px, 0, 0)` },
        { transform: `translate3d(${endFlapX.toFixed(1)}px, 0, 0)` },
      ],
      moveTiming
    ),
    flapScale.animate(
      [
        { transform: 'scaleX(0.06)', opacity: 0.72 },
        { transform: 'scaleX(0.85)', opacity: 1, offset: 0.2 },
        { transform: 'scaleX(1)', opacity: 1, offset: 0.52 },
        { transform: 'scaleX(0.8)', opacity: 0.95, offset: 0.84 },
        { transform: 'scaleX(0.06)', opacity: 0 },
      ],
      linearTiming
    ),
  ];

  let done = false;
  let fallbackTimer: number | null = null;

  const cleanup = () => {
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    for (const a of anims) {
      try {
        a.cancel();
      } catch {
        // ignore cancel errors
      }
    }
    stage.style.display = 'none';
    delete stage.dataset.curlActive;
    frontInner.replaceChildren();
  };

  const finish = () => {
    if (done) return;
    done = true;
    cleanup();
    onFinish();
  };

  anims[0].onfinish = finish;
  fallbackTimer = window.setTimeout(finish, durationMs + 60);

  return () => {
    if (done) return;
    done = true;
    cleanup();
  };
}

/**
 * Single-spin wheel gesture gate for paginated views (Book Page Mode, Story Slides).
 *
 * Guarantees that 1 physical mouse-wheel roll ("diputer sekali" — even 2–6 rapid
 * detents, Windows smooth-wheel packets, free-spin flywheel coasting, or trackpad
 * momentum) triggers AT MOST 1 page turn without cutting the page-curl animation
 * mid-air, while a deliberate next spin after the animation + brief pause responds.
 */

export interface WheelStepGateOptions {
  /** Minimum normalized pixel delta to start a step (default 18px; 1 mouse notch is ~100px). */
  triggerThresholdPx?: number;
  /** Full page-turn animation lock duration in ms (default 470ms to match 480ms paper curl). */
  minTurnIntervalMs?: number;
  /**
   * Silence duration (ms without any wheel packet) after the lock that marks the
   * spin/inertia as truly finished before another page turn is allowed (default 480ms).
   * High enough to swallow slow momentum/free-spin tail packets, short enough that
   * intentional next spins feel responsive.
   */
  gestureQuietMs?: number;
}

export interface WheelStepInput {
  deltaX: number;
  deltaY: number;
  deltaMode?: number;
  /** True in Japanese vertical-rl where horizontal deltaX < 0 advances forward. */
  invertHorizontal?: boolean;
  nowMs?: number;
}

export interface WheelStepGate {
  consume: (input: WheelStepInput) => -1 | 0 | 1;
  reset: () => void;
}

export function createWheelStepGate(
  options: WheelStepGateOptions = {}
): WheelStepGate {
  const triggerThresholdPx = options.triggerThresholdPx ?? 18;
  const minTurnIntervalMs = options.minTurnIntervalMs ?? 470;
  const gestureQuietMs = options.gestureQuietMs ?? 480;

  let locked = false;
  let lockedDir: -1 | 0 | 1 = 0;
  let lastTurnAt = 0;
  let lastWheelAt = 0;
  let accumPx = 0;

  const reset = () => {
    locked = false;
    lockedDir = 0;
    lastTurnAt = 0;
    lastWheelAt = 0;
    accumPx = 0;
  };

  const consume = (input: WheelStepInput): -1 | 0 | 1 => {
    const mode = input.deltaMode ?? 0;
    const scale = mode === 1 ? 32 : mode === 2 ? 360 : 1;
    const pxY = input.deltaY * scale;
    const pxX = input.deltaX * scale;
    const primaryPx =
      Math.abs(pxY) >= Math.abs(pxX)
        ? pxY
        : input.invertHorizontal
          ? -pxX
          : pxX;
    const absPx = Math.abs(primaryPx);

    // Ignore resting-finger micro-noise so quiet-gap timer isn't kept alive artificially
    if (!Number.isFinite(absPx) || absPx < 3.5) {
      return 0;
    }

    const now =
      input.nowMs ??
      (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const gapMs =
      lastWheelAt > 0 ? Math.max(0, now - lastWheelAt) : Number.POSITIVE_INFINITY;
    const sinceTurnMs =
      lastTurnAt > 0 ? Math.max(0, now - lastTurnAt) : Number.POSITIVE_INFINITY;
    const dir: -1 | 1 = primaryPx > 0 ? 1 : -1;

    if (locked) {
      // 1. Hard-lock during the entire curl animation so multi-notch rolls never
      //    double-turn or chop the curl mid-air.
      if (sinceTurnMs < minTurnIntervalMs) {
        lastWheelAt = now;
        return 0;
      }

      // 2. Still inside the same spin/inertia burst: swallow every tail packet
      //    until there is a long real silence or a deliberate reversal.
      const quietEnded = gapMs >= gestureQuietMs;
      const reversed = dir !== lockedDir && absPx >= 24;
      if (!quietEnded && !reversed) {
        lastWheelAt = now;
        return 0;
      }
      locked = false;
    }

    lastWheelAt = now;

    if (gapMs > gestureQuietMs || (accumPx !== 0 && Math.sign(accumPx) !== dir)) {
      accumPx = 0;
    }
    accumPx += primaryPx;

    if (Math.abs(accumPx) < triggerThresholdPx) {
      return 0;
    }

    locked = true;
    lockedDir = dir;
    lastTurnAt = now;
    accumPx = 0;
    return dir;
  };

  return { consume, reset };
}

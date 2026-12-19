/**
 * Single-spin wheel gesture gate for paginated views (Book Page Mode, Story Slides).
 *
 * Guarantees that 1 physical mouse-wheel roll ("diputer sekali" — even 2–6 rapid
 * detents, Windows smooth-wheel packets, free-spin flywheel coasting, or trackpad
 * momentum) triggers AT MOST 1 page turn without cutting the page-curl animation
 * mid-air, while consecutive intentional spins after a brief finger lift respond
 * immediately.
 */

export interface WheelStepGateOptions {
  /** Minimum normalized pixel delta to start a step (default 18px; 1 mouse notch is ~100px). */
  triggerThresholdPx?: number;
  /** Full page-turn animation lock duration in ms (default 470ms to match 460ms paper curl). */
  minTurnIntervalMs?: number;
  /** Silence duration (ms without wheel packets) marking the end of a wheel spin/inertia (default 220ms). */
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
  const gestureQuietMs = options.gestureQuietMs ?? 220;
  const earlyQuietTurnMs = Math.max(360, minTurnIntervalMs - 90);
  const earlyQuietGapMs = Math.max(260, gestureQuietMs + 40);

  let locked = false;
  let lockedDir: -1 | 0 | 1 = 0;
  let lastTurnAt = 0;
  let lastWheelAt = 0;
  let minAbsSinceTurn = Number.POSITIVE_INFINITY;
  let accumPx = 0;

  const reset = () => {
    locked = false;
    lockedDir = 0;
    lastTurnAt = 0;
    lastWheelAt = 0;
    minAbsSinceTurn = Number.POSITIVE_INFINITY;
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
      // 1. Hard-lock during active curl animation so multi-notch single rolls never double-turn or chop the curl
      if (sinceTurnMs < earlyQuietTurnMs) {
        lastWheelAt = now;
        minAbsSinceTurn = Math.min(minAbsSinceTurn, absPx);
        return 0;
      }

      // 2. Between earlyQuietTurnMs and minTurnIntervalMs, only unlock after a clear full finger lift
      if (sinceTurnMs < minTurnIntervalMs) {
        if (gapMs >= earlyQuietGapMs) {
          locked = false;
        } else {
          lastWheelAt = now;
          minAbsSinceTurn = Math.min(minAbsSinceTurn, absPx);
          return 0;
        }
      } else {
        // 3. Past minTurnIntervalMs: release lock on quiet gap, intentional reversal, or trackpad re-flick spike
        const quietEnded = gapMs >= gestureQuietMs;
        const reversed = dir !== lockedDir && absPx >= 24;
        const trackpadReflick =
          minAbsSinceTurn <= 22 &&
          sinceTurnMs >= minTurnIntervalMs + 90 &&
          absPx >= Math.max(52, minAbsSinceTurn * 2.8) &&
          absPx - minAbsSinceTurn >= 30;

        if (quietEnded || reversed || trackpadReflick) {
          locked = false;
        } else {
          lastWheelAt = now;
          minAbsSinceTurn = Math.min(minAbsSinceTurn, absPx);
          return 0;
        }
      }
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
    minAbsSinceTurn = absPx;
    accumPx = 0;
    return dir;
  };

  return { consume, reset };
}

/**
 * Kontroler audio ambient Zen untuk diorama 3D Philia Tracker.
 * - Prioritas ke `/audio/zen-bgm.mp3` (`public/audio/zen-bgm.mp3`, loop, vol 0.25).
 * - Fallback otomatis ke synth Web Audio API (pad hangat frekuensi rendah + chime pentatonik jarang).
 * - Autoplay-safe: `play()` mengembalikan `true` jika benar-benar berbunyi, `false` jika diblokir browser.
 */

const BGM_URL = '/audio/zen-bgm.mp3';
const TARGET_VOLUME = 0.25;
const PENTATONIC_HZ = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66]; // D5 E5 G5 A5 B5 D6

type AudioWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

export class ZenAmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private padOscs: OscillatorNode[] = [];
  private lfo: OscillatorNode | null = null;
  private chimeInput: AudioNode | null = null;
  private chimeTimer: number | null = null;
  private stopTimer: number | null = null;
  private fadeFrame = 0;

  private audioEl: HTMLAudioElement | null = null;
  private bgmAvailable: boolean | null = null;
  private playing = false;
  private disposed = false;
  private token = 0;

  /**
   * Mencoba memutar musik ambient. Mengembalikan `true` bila playback benar-benar berjalan,
   * atau `false` bila diblokir kebijakan autoplay browser / sudah di-dispose.
   */
  async play(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.playing) return true;

    this.playing = true;
    const runToken = ++this.token;
    this.clearTimers();

    if (this.bgmAvailable === null) {
      this.bgmAvailable = await this.probeBgmFile();
    }
    if (this.disposed || !this.playing || runToken !== this.token) return false;

    const started = this.bgmAvailable
      ? await this.startFileAudio(runToken)
      : await this.startSynthAudio(runToken);

    if (!started && runToken === this.token) {
      this.playing = false;
    }
    return started;
  }

  stop(): void {
    if (!this.playing && !this.audioEl && !this.ctx) return;
    this.playing = false;
    const runToken = ++this.token;
    this.clearChimeTimer();
    this.cancelFade();

    if (this.audioEl && !this.audioEl.paused) {
      const el = this.audioEl;
      this.fadeElementVolume(el, 0, 500, () => {
        if (this.token === runToken && !this.playing) el.pause();
      });
      return;
    }

    if (this.ctx && this.masterGain) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      try {
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now);
        this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      } catch {
        // abaikan error scheduling saat context tertutup
      }
      this.stopTimer = window.setTimeout(() => {
        this.stopTimer = null;
        if (this.token !== runToken || this.playing) return;
        this.stopPadNodes();
        if (ctx.state === 'running') {
          void ctx.suspend().catch(() => {});
        }
      }, 540);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.playing = false;
    this.token += 1;
    this.clearTimers();
    this.stopPadNodes();

    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch {
        // abaikan
      }
      this.audioEl = null;
    }

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.masterGain = null;
      this.chimeInput = null;
      void ctx.close().catch(() => {});
    }
  }

  private async probeBgmFile(): Promise<boolean> {
    try {
      const res = await fetch(BGM_URL, { method: 'HEAD' });
      if (!res.ok) return false;
      const type = (res.headers.get('content-type') || '').toLowerCase();
      return type.startsWith('audio/');
    } catch {
      return false;
    }
  }

  private async startFileAudio(runToken: number): Promise<boolean> {
    if (!this.audioEl) {
      const el = new Audio(BGM_URL);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      this.audioEl = el;
    }
    const el = this.audioEl;
    try {
      await el.play();
      if (this.disposed || !this.playing || runToken !== this.token) {
        el.pause();
        return false;
      }
      this.fadeElementVolume(el, TARGET_VOLUME, 800);
      return true;
    } catch (err) {
      // Autoplay diblokir: kembalikan false tanpa fallback agar nanti bisa retry saat user klik.
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return false;
      }
      // File rusak/gagal dimuat: jatuh kembali ke Web Audio synth.
      this.bgmAvailable = false;
      if (this.playing && runToken === this.token) {
        return this.startSynthAudio(runToken);
      }
      return false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.connect(ctx.destination);

      // Delay feedback lembut khusus untuk chime pentatonik.
      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = 0.38;
      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 1400;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.24;

      const chimeBus = ctx.createGain();
      chimeBus.gain.value = 0.9;
      chimeBus.connect(master);
      chimeBus.connect(delay);
      delay.connect(delayFilter);
      delayFilter.connect(feedback);
      feedback.connect(delay);
      delayFilter.connect(master);

      this.ctx = ctx;
      this.masterGain = master;
      this.chimeInput = chimeBus;
      return ctx;
    } catch {
      return null;
    }
  }

  private async startSynthAudio(runToken: number): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return false;

    if (ctx.state === 'suspended') {
      try {
        await Promise.race([
          ctx.resume(),
          new Promise((resolve) => window.setTimeout(resolve, 250)),
        ]);
      } catch {
        return false;
      }
    }
    if (this.disposed || !this.playing || runToken !== this.token) return false;
    if (ctx.state !== 'running') {
      // Autoplay diblokir browser — tunggu interaksi pertama pengunjung.
      return false;
    }

    this.stopPadNodes();

    // Warm low-frequency pad (D3, A3, D4) melalui lowpass filter yang bernapas pelan.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.7;
    filter.connect(this.masterGain);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    this.lfo = lfo;

    const voices: Array<[number, OscillatorType, number, number]> = [
      [146.83, 'sine', 0.18, -3],
      [220.0, 'triangle', 0.12, 2],
      [293.66, 'sine', 0.06, -1.5],
    ];
    this.padOscs = voices.map(([freq, type, gainVal, detune]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      gain.gain.value = gainVal;
      osc.connect(gain);
      gain.connect(filter);
      osc.start();
      return osc;
    });

    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(this.masterGain.gain.value, 0.0001), now);
    this.masterGain.gain.exponentialRampToValueAtTime(TARGET_VOLUME, now + 1.2);

    this.scheduleNextChime(1400);
    return true;
  }

  private scheduleNextChime(delayMs?: number): void {
    this.clearChimeTimer();
    if (!this.playing || this.disposed) return;
    const wait = delayMs ?? 2600 + Math.random() * 2600;
    this.chimeTimer = window.setTimeout(() => {
      this.chimeTimer = null;
      if (!this.playing || this.disposed) return;
      this.playChimeNote();
      this.scheduleNextChime();
    }, wait);
  }

  private playChimeNote(): void {
    const ctx = this.ctx;
    const dest = this.chimeInput;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const freq = PENTATONIC_HZ[Math.floor(Math.random() * PENTATONIC_HZ.length)];
    const now = ctx.currentTime;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.18, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 2.84);

    let outNode: AudioNode = env;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.random() * 0.8 - 0.4;
      env.connect(panner);
      outNode = panner;
    }
    outNode.connect(dest);

    const fund = ctx.createOscillator();
    fund.type = 'sine';
    fund.frequency.value = freq;
    fund.connect(env);

    const overtone = ctx.createOscillator();
    const overtoneGain = ctx.createGain();
    overtone.type = 'sine';
    overtone.frequency.value = freq * 2;
    overtoneGain.gain.value = 0.16;
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);

    fund.onended = () => {
      try {
        fund.disconnect();
        overtone.disconnect();
        overtoneGain.disconnect();
        env.disconnect();
        outNode.disconnect();
      } catch {
        // sudah terputus
      }
    };

    fund.start(now);
    overtone.start(now);
    fund.stop(now + 2.9);
    overtone.stop(now + 2.9);
  }

  private stopPadNodes(): void {
    for (const osc of this.padOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // abaikan
      }
    }
    this.padOscs = [];
    if (this.lfo) {
      try {
        this.lfo.stop();
        this.lfo.disconnect();
      } catch {
        // abaikan
      }
      this.lfo = null;
    }
  }

  private fadeElementVolume(
    el: HTMLAudioElement,
    target: number,
    durationMs: number,
    onDone?: () => void
  ): void {
    this.cancelFade();
    const startVol = el.volume;
    const startAt = performance.now();
    const tick = (now: number) => {
      this.fadeFrame = 0;
      const t = Math.min((now - startAt) / durationMs, 1);
      el.volume = Math.min(Math.max(startVol + (target - startVol) * t, 0), 1);
      if (t < 1) {
        this.fadeFrame = requestAnimationFrame(tick);
      } else {
        onDone?.();
      }
    };
    this.fadeFrame = requestAnimationFrame(tick);
  }

  private clearChimeTimer(): void {
    if (this.chimeTimer !== null) {
      window.clearTimeout(this.chimeTimer);
      this.chimeTimer = null;
    }
  }

  private cancelFade(): void {
    if (this.fadeFrame) {
      cancelAnimationFrame(this.fadeFrame);
      this.fadeFrame = 0;
    }
  }

  private clearTimers(): void {
    this.clearChimeTimer();
    this.cancelFade();
    if (this.stopTimer !== null) {
      window.clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
  }
}

/**
 * Pure Web Audio synthesized sound engine for SideHoldem V6.
 * Zero external assets, zero network requests, MV3 CSP-compliant,
 * and safe no-op in headless/SSR/non-AudioContext environments.
 */

type AudioContextConstructor = typeof AudioContext;

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let soundEnabled = true;

function getAudioContextCtor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function ensureContext(): AudioContext | null {
  if (!soundEnabled) return null;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;

  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }

  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {
      // Ignore autoplay-policy errors before user gesture
    });
  }

  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.2));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
}

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function _resetAudioForTests(): void {
  audioCtx = null;
  noiseBuffer = null;
  soundEnabled = true;
}

export function unlockAudio(): void {
  ensureContext();
}

/** Soft bandpass-filtered white noise card-slide swoosh (~90ms). */
export function playDeal(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1600, now);
  filter.frequency.exponentialRampToValueAtTime(2400, now + 0.085);
  filter.Q.value = 1.6;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.08, now + 0.018);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.start(now);
  src.stop(now + 0.095);
}

/** Crisp double wooden knock (tap-tap, ~160ms total). */
export function playCheck(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const taps = [0, 0.075];

  for (const offset of taps) {
    const start = now + offset;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(230, start);
    osc.frequency.exponentialRampToValueAtTime(115, start + 0.048);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.14, start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.06);
  }
}

/** Bright ceramic/clay chip clink (two short high-Q resonant pings, ~110ms). */
export function playChips(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const clinks = [
    { offset: 0, freqs: [2450, 3680], dur: 0.065 },
    { offset: 0.036, freqs: [2920, 4180], dur: 0.072 },
  ];

  for (const clink of clinks) {
    const start = now + clink.offset;
    for (const freq of clink.freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.055, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + clink.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + clink.dur + 0.005);
    }
  }
}

/** Quiet soft downward swoosh (~80ms). */
export function playFold(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1400, now);
  filter.frequency.exponentialRampToValueAtTime(420, now + 0.08);
  filter.Q.value = 1.2;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.06, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.082);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.start(now);
  src.stop(now + 0.088);
}

/** Deep resonant sub-thump + warm shimmer chord (~280ms). */
export function playAllIn(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // Sub-thump
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(112, now);
  sub.frequency.exponentialRampToValueAtTime(46, now + 0.22);

  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.0001, now);
  subGain.gain.linearRampToValueAtTime(0.18, now + 0.012);
  subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

  sub.connect(subGain);
  subGain.connect(ctx.destination);
  sub.start(now);
  sub.stop(now + 0.25);

  // Warm shimmer chord
  const chordFreqs = [261.63, 329.63, 392.0, 523.25];
  for (const freq of chordFreqs) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.032, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.29);
  }
}

/** Gentle pleasant two-note Apple-like chime (~180ms) for Hero's turn. */
export function playYourTurn(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [
    { offset: 0, freq: 1046.5, dur: 0.095 },
    { offset: 0.072, freq: 1318.51, dur: 0.115 },
  ];

  for (const note of notes) {
    const start = now + note.offset;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(note.freq, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.065, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + note.dur + 0.005);
  }
}

/**
 * Subtle wood/felt dealer double-knock ("knock-knock") before the Flop:
 * two low-frequency damped impulses spaced ~135ms apart.
 */
export function playDealerKnock(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const knocks = [
    { offset: 0, peakGain: 0.14, startFreq: 165, endFreq: 72 },
    { offset: 0.135, peakGain: 0.125, startFreq: 155, endFreq: 68 },
  ];

  for (const knock of knocks) {
    const start = now + knock.offset;

    // Warm damped wood/felt body impulse
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(knock.startFreq, start);
    osc.frequency.exponentialRampToValueAtTime(knock.endFreq, start + 0.055);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, start);
    oscGain.gain.linearRampToValueAtTime(knock.peakGain, start + 0.004);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.065);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.07);

    // Subtle felt surface tap transient
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, start);
    filter.Q.value = 1.1;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, start);
    noiseGain.gain.linearRampToValueAtTime(0.045, start + 0.003);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.032);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(start);
    noise.stop(start + 0.038);
  }
}

/** Crisp tactile card-flip flick (~65ms). */
export function playCardFlip(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2200, now);
  filter.frequency.exponentialRampToValueAtTime(3400, now + 0.055);
  filter.Q.value = 2.0;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.075, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.062);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  src.start(now);
  src.stop(now + 0.068);
}

/** Slightly deeper card flip + grounded felt settle for the River card (~120ms). */
export function playRiverSettle(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // Crisp card snap
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1950, now);
  filter.frequency.exponentialRampToValueAtTime(2900, now + 0.06);
  filter.Q.value = 1.8;

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, now);
  noiseGain.gain.linearRampToValueAtTime(0.075, now + 0.01);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

  src.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  src.start(now);
  src.stop(now + 0.08);

  // Subtle deeper felt settle thud
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(138, now + 0.012);
  osc.frequency.exponentialRampToValueAtTime(64, now + 0.11);

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(0.0001, now + 0.012);
  oscGain.gain.linearRampToValueAtTime(0.09, now + 0.02);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(now + 0.012);
  osc.stop(now + 0.125);
}

/** Crisp, low-frequency damped "stamp thud" for player elimination (~185ms). */
export function playElimination(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // Deep damped bass punch
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(125, now);
  osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);

  const oscGain = ctx.createGain();
  oscGain.gain.setValueAtTime(0.0001, now);
  oscGain.gain.linearRampToValueAtTime(0.2, now + 0.006);
  oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.19);

  // Brief crisp muted stamp snap
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1150, now);
  filter.frequency.exponentialRampToValueAtTime(480, now + 0.045);
  filter.Q.value = 1.4;

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.0001, now);
  noiseGain.gain.linearRampToValueAtTime(0.09, now + 0.004);
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noise.start(now);
  noise.stop(now + 0.06);
}

/** Cascading 4-clink ceramic chip-collect SFX when pot awards to winner(s) (~260ms). */
export function playPotAward(): void {
  const ctx = ensureContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const clinks = [
    { offset: 0, freqs: [2280, 3420], dur: 0.065, gain: 0.05 },
    { offset: 0.045, freqs: [2560, 3840], dur: 0.07, gain: 0.055 },
    { offset: 0.095, freqs: [2880, 4220], dur: 0.075, gain: 0.06 },
    { offset: 0.15, freqs: [3180, 4680], dur: 0.088, gain: 0.065 },
  ];

  for (const clink of clinks) {
    const start = now + clink.offset;
    for (const freq of clink.freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(clink.gain, start + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + clink.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + clink.dur + 0.005);
    }
  }
}

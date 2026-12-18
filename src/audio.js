// ============ Audio procédural (WebAudio) : ambiance, musique, effets ============

const CHORDS = [
  [220.0, 261.63, 329.63],   // Am
  [174.61, 220.0, 261.63],   // F
  [146.83, 220.0, 293.66],   // Dm
  [164.81, 207.65, 246.94],  // E
];
const MELODY_SCALE = [440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 987.77];

export function createAudio() {
  let ctx = null;
  let master = null;
  let musicGain = null;
  let sfxGain = null;
  let ambienceGain = null;
  let started = false;
  let muted = false;
  let chordTimer = null;
  let nextChordTime = 0;
  let chordIndex = 0;
  let nextMelodyTime = 0;

  function init() {
    if (started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    started = true;

    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.16;
    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = 1400;
    musicGain.connect(musicFilter).connect(master);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.9;
    sfxGain.connect(master);

    ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0.05;
    ambienceGain.connect(master);

    startAmbience();
  }

  function resume() {
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  // ---------- Vent / ambiance ----------
  function startAmbience() {
    const dur = 3;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.97 + white * 0.03; // bruit brun doux
      data[i] = last * 3;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 480;
    bp.Q.value = 0.7;
    // respiration du vent
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(bp.frequency);
    lfo.start();
    src.connect(bp).connect(ambienceGain);
    src.start();
  }

  // ---------- Musique (pad + arpège) ----------
  function startMusic() {
    if (!ctx || chordTimer) return;
    nextChordTime = ctx.currentTime + 0.2;
    nextMelodyTime = nextChordTime + 1;
    chordIndex = 0;
    chordTimer = setInterval(schedule, 400);
  }

  function stopMusic() {
    if (chordTimer) { clearInterval(chordTimer); chordTimer = null; }
  }

  function schedule() {
    if (!ctx) return;
    const now = ctx.currentTime;
    while (nextChordTime < now + 1.6) {
      playChord(CHORDS[chordIndex % CHORDS.length], nextChordTime, 4.2);
      // quelques notes de mélodie par mesure
      const beats = 3 + ((Math.random() * 3) | 0);
      for (let b = 0; b < beats; b++) {
        const t = nextChordTime + 0.25 + b * (3.6 / beats) + Math.random() * 0.18;
        if (t > nextMelodyTime) {
          const note = MELODY_SCALE[(Math.random() * MELODY_SCALE.length) | 0];
          pluck(note, t, 0.05 + Math.random() * 0.035);
          nextMelodyTime = t + 0.4;
        }
      }
      chordIndex++;
      nextChordTime += 4.2;
    }
  }

  function playChord(freqs, t, dur) {
    for (const f of freqs) {
      for (const det of [-5, 4]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        o.detune.value = det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.14, t + 1.4);
        g.gain.setValueAtTime(0.14, t + dur - 1.6);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(musicGain);
        o.start(t);
        o.stop(t + dur + 0.1);
      }
    }
  }

  function pluck(freq, t, vol) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = freq * 2.01;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    const g2 = ctx.createGain();
    g2.gain.value = 0.3;
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(musicGain);
    o.start(t); o.stop(t + 1.5);
    o2.start(t); o2.stop(t + 1.5);
  }

  // ---------- Utilitaires SFX ----------
  function now() { return ctx ? ctx.currentTime : 0; }

  function noiseBurst(dur, freqStart, freqEnd, vol, type = 'bandpass', q = 1) {
    if (!ctx) return;
    const t = now();
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freqStart, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function tone(type, f0, f1, dur, vol, tOff = 0) {
    if (!ctx) return;
    const t = now() + tOff;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(sfxGain);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // ---------- API ----------
  return {
    init,
    resume,
    startMusic,
    stopMusic,

    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      if (master) {
        master.gain.setTargetAtTime(muted ? 0 : 0.55, now(), 0.05);
      }
      return muted;
    },

    swing() { noiseBurst(0.17, 2600, 500, 0.32, 'bandpass', 1.4); },
    hit() {
      tone('sine', 190, 60, 0.13, 0.5);
      noiseBurst(0.09, 1800, 300, 0.3);
    },
    crit() {
      tone('square', 320, 90, 0.16, 0.28);
      noiseBurst(0.12, 3000, 400, 0.34);
      tone('sine', 880, 440, 0.18, 0.2, 0.02);
    },
    enemyDie() {
      tone('triangle', 420, 70, 0.32, 0.34);
      noiseBurst(0.26, 1400, 180, 0.3);
    },
    playerHurt() {
      tone('sawtooth', 220, 90, 0.24, 0.3);
      noiseBurst(0.16, 900, 200, 0.3);
    },
    roll() { noiseBurst(0.24, 700, 2400, 0.2, 'bandpass', 2); },
    dash() { noiseBurst(0.12, 1200, 3200, 0.16, 'highpass', 1); },
    bossRoar() {
      tone('sawtooth', 92, 46, 1.1, 0.4);
      tone('sawtooth', 70, 38, 1.3, 0.34, 0.05);
      noiseBurst(0.9, 500, 90, 0.3, 'lowpass', 1);
    },
    shock() {
      tone('sine', 130, 40, 0.5, 0.5);
      noiseBurst(0.4, 900, 120, 0.34, 'lowpass', 1);
    },
    summon() {
      tone('sine', 300, 900, 0.4, 0.24);
      noiseBurst(0.35, 400, 2600, 0.22, 'bandpass', 3);
    },
    death() {
      stopMusic();
      tone('sine', 110, 42, 2.6, 0.5);
      tone('sine', 55, 30, 3.0, 0.4, 0.15);
      noiseBurst(2.2, 3000, 90, 0.3, 'bandpass', 0.6);
      tone('triangle', 660, 1320, 1.6, 0.1, 0.4);
    },
    wave() {
      tone('triangle', 392, 392, 0.3, 0.3);
      tone('triangle', 523, 523, 0.3, 0.3, 0.16);
      tone('triangle', 659, 659, 0.5, 0.34, 0.32);
    },
    heal() {
      tone('sine', 784, 784, 0.22, 0.2);
      tone('sine', 1046, 1046, 0.4, 0.18, 0.12);
    },
    click() { tone('sine', 720, 540, 0.09, 0.22); },
    block() { noiseBurst(0.1, 2400, 800, 0.2); },
  };
}

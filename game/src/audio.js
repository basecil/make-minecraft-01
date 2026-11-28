// DWINDLE's own sound: every cue is synthesised with WebAudio oscillators and
// a procedurally generated noise buffer. There are no sample files, no network
// requests and no dependency on the renderer.
//
// The AudioContext is created lazily on the first user gesture (Play, Resume,
// the mute button or a canvas press), because browsers refuse to start audio
// before one. `cueLog` is kept for the verification harness; the live game only
// needs lastCue.

const STATE = { closed: 'uninitialized' };

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let unlocked = false;
  let noise = null;
  const cueLog = [];

  function ensure() {
    if (ctx) return ctx;
    const AudioContext = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContext) return null;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.42;
    master.connect(ctx.destination);
    return ctx;
  }

  /** Build one second of deterministic white noise for percussive cues. */
  function noiseBuffer() {
    if (noise) return noise;
    const c = ensure();
    if (!c) return null;
    const length = Math.floor(c.sampleRate * 1.2);
    noise = c.createBuffer(1, length, c.sampleRate);
    const data = noise.getChannelData(0);
    let seed = 0x51ed270b;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    return noise;
  }

  function envelope(node, at, attack, hold, release, peak) {
    const g = node.gain;
    g.setValueAtTime(0.0001, at);
    g.exponentialRampToValueAtTime(peak, at + attack);
    g.setValueAtTime(peak, at + attack + hold);
    g.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
  }

  function tone({ freq, to = null, type = 'sine', dur = 0.16, gain = 0.2, delay = 0 }) {
    const c = ensure();
    if (!c) return;
    const at = c.currentTime + delay;
    const osc = c.createOscillator();
    const amp = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + dur);
    envelope(amp, at, 0.008, dur * 0.35, dur * 0.65, gain);
    osc.connect(amp).connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  function hiss({ dur = 0.2, gain = 0.2, cutoff = 1200, q = 0.8, type = 'bandpass', delay = 0 }) {
    const c = ensure();
    const buffer = noiseBuffer();
    if (!c || !buffer) return;
    const at = c.currentTime + delay;
    const src = c.createBufferSource();
    const filter = c.createBiquadFilter();
    const amp = c.createGain();
    src.buffer = buffer;
    filter.type = type;
    filter.frequency.value = cutoff;
    filter.Q.value = q;
    envelope(amp, at, 0.004, dur * 0.3, dur * 0.7, gain);
    src.connect(filter).connect(amp).connect(master);
    src.start(at);
    src.stop(at + dur + 0.05);
  }

  function play(name) {
    // Audio is only allowed after a gesture, and mute silences the cue.
    if (!unlocked || muted) return false;
    cueLog.push(name);
    if (cueLog.length > 64) cueLog.shift();
    switch (name) {
      case 'mine':
        hiss({ dur: 0.13, gain: 0.22, cutoff: 1500, q: 0.9 });
        tone({ freq: 168, to: 92, type: 'square', dur: 0.11, gain: 0.12 });
        break;
      case 'place':
        tone({ freq: 330, to: 250, type: 'triangle', dur: 0.09, gain: 0.16 });
        hiss({ dur: 0.05, gain: 0.07, cutoff: 2400, q: 0.6 });
        break;
      case 'collapse':
        hiss({ dur: 0.85, gain: 0.3, cutoff: 260, q: 0.5, type: 'lowpass' });
        tone({ freq: 56, to: 34, type: 'sawtooth', dur: 0.8, gain: 0.18 });
        tone({ freq: 92, to: 58, type: 'sine', dur: 0.65, gain: 0.1, delay: 0.05 });
        break;
      case 'gem':
        tone({ freq: 880, type: 'sine', dur: 0.22, gain: 0.15 });
        tone({ freq: 1320, type: 'sine', dur: 0.26, gain: 0.12, delay: 0.06 });
        tone({ freq: 1760, type: 'sine', dur: 0.35, gain: 0.1, delay: 0.13 });
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((freq, i) => tone({
          freq, type: 'triangle', dur: 0.4, gain: 0.15, delay: i * 0.09,
        }));
        break;
      case 'fail':
        tone({ freq: 240, to: 96, type: 'sawtooth', dur: 0.7, gain: 0.16 });
        tone({ freq: 120, to: 54, type: 'sine', dur: 0.9, gain: 0.12, delay: 0.08 });
        break;
      default:
        break;
    }
    return true;
  }

  return {
    cueLog,
    state: STATE,
    get unlocked() { return unlocked; },
    get muted() { return muted; },
    get contextState() { return ctx ? ctx.state : 'uninitialized'; },
    get lastCue() { return cueLog[cueLog.length - 1] ?? null; },
    /** Create/resume the context from inside a real user gesture. */
    unlock() {
      const c = ensure();
      if (!c) return false;
      if (c.state === 'suspended') c.resume();
      unlocked = true;
      return true;
    },
    toggle() {
      muted = !muted;
      if (ctx && !muted && ctx.state === 'suspended') ctx.resume();
      return muted;
    },
    mine() { return play('mine'); },
    place() { return play('place'); },
    collapse() { return play('collapse'); },
    gem() { return play('gem'); },
    win() { return play('win'); },
    fail() { return play('fail'); },
    play,
  };
}

// Every sound in the lab, made here from oscillators and noise: there are no recordings. mix.js says how loud each should be.
import { FEEL } from '../feel.js';
import { mixAt } from '../mix.js';

const feel = FEEL.sound, LOOP = 5; // seconds of noise before it repeats
const any = (a, b) => a + Math.random() * (b - a);

// The whole desk, on a live audio context or an offline one. Returns { update, volume }.
export function createDesk(ctx) {
  const rate = ctx.sampleRate;
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const osc = (type, f, to) => { const o = ctx.createOscillator(); if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type); o.frequency.value = f; o.connect(to); o.start(); return o; };
  const pan = (v, to) => { const p = ctx.createStereoPanner(); p.pan.value = v; p.connect(to); return p; };
  const ease = (param, v, t = 0.06) => param.setTargetAtTime(v, ctx.currentTime, t);
  // A loop filled by fn(samples). Its ends are blended so that it does not click.
  const tape = fn => {
    const b = ctx.createBuffer(1, LOOP * rate, rate), d = b.getChannelData(0), over = Math.floor(rate * 0.05), raw = new Float32Array(d.length + over); fn(raw);
    for (let i = 0; i < d.length; i++) d[i] = i < over ? raw[i] * Math.sqrt(i / over) + raw[d.length + i] * Math.sqrt(1 - i / over) : raw[i];
    return b;
  };
  const play = (buffer, to, speed = 1) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.playbackRate.value = speed; s.connect(to); s.start(0, Math.random() * LOOP); return s; };

  const limiter = ctx.createDynamicsCompressor(); limiter.threshold.value = -14; limiter.ratio.value = 5; limiter.connect(ctx.destination);
  const master = gain(0, limiter), park = gain(0), rumble = filter('highpass', 130, 0.5, master), air = filter('lowpass', 800, 0.3, master), work = gain(0, air);

  park.connect(rumble); // wind without its boom
  const white = tape(d => { for (let i = 0; i < d.length; i++) d[i] = any(-1, 1); });
  const pink = tape(d => { let a = 0, b = 0, c = 0; for (let i = 0; i < d.length; i++) { const w = any(-1, 1); a = 0.997 * a + 0.03 * w; b = 0.96 * b + 0.06 * w; c = 0.7 * c + 0.1 * w; d[i] = (a + b + c) * 1.3; } });
  const grains = tape(d => { for (let n = 0; n < LOOP * 900; n++) { const at = Math.floor(Math.random() * (d.length - 200)), v = Math.random() ** 3, l = any(12, 120); for (let i = 0; i < l; i++) d[at + i] += any(-1, 1) * v * (1 - i / l); } });
  const bubbles = tape(d => { for (let n = 0; n < LOOP * 34; n++) { const l = Math.floor(rate * any(0.015, 0.07)), at = Math.floor(Math.random() * (d.length - l)), f = any(350, 1500), up = any(1.1, 1.8), v = Math.random() ** 2 * 0.5; let p = 0; for (let i = 0; i < l; i++) { const t = i / l; p += f * (1 + (up - 1) * t) / rate * 6.2832; d[at + i] += Math.sin(p) * v * Math.sin(Math.PI * t) * (1 - t); } } });

  // ---------- the park
  const sway = (param, f, depth) => osc('sine', f, gain(depth, param)); // slow rise and fall
  const breeze = gain(feel.breeze * 0.5, park); sway(breeze.gain, 0.07, feel.breeze * 0.22); sway(breeze.gain, 0.19, feel.breeze * 0.1); play(pink, filter('lowpass', 520, 0.3, breeze));
  const leaves = gain(feel.breeze * 0.05, park); sway(leaves.gain, 0.11, feel.breeze * 0.04); play(white, filter('bandpass', 3800, 0.5, leaves), 0.9);
  const insects = gain(feel.insects * 0.3, pan(-0.5, park)), buzz = gain(0.5, insects); sway(insects.gain, 0.045, feel.insects * 0.28); osc('sine', 38, gain(0.5, buzz.gain)); play(white, filter('bandpass', 5200, 14, buzz));
  const mower = gain(feel.mower * 0.3, pan(0.6, park)); sway(mower.gain, 0.031, feel.mower * 0.25); const deck = filter('lowpass', 380, 0.5, mower); osc('sawtooth', 61, gain(0.5, deck)); osc('sawtooth', 91.8, gain(0.2, deck));

  // One whistled note: a list of [seconds from the start, hertz], and how loud.
  function note(to, at, line, loud, wobble = 0) {
    const end = line[line.length - 1][0], g = gain(0, to), o = ctx.createOscillator(); o.connect(g);
    line.forEach(([t, f], i) => i ? o.frequency.exponentialRampToValueAtTime(f, at + t) : o.frequency.setValueAtTime(f, at));
    if (wobble) { const v = ctx.createOscillator(), d = gain(wobble, o.frequency); v.frequency.value = 28; v.connect(d); v.start(at); v.stop(at + end); }
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + Math.min(0.03, end * 0.3)); g.gain.setValueAtTime(loud, at + end * 0.6); g.gain.linearRampToValueAtTime(0, at + end);
    o.start(at); o.stop(at + end + 0.01); o.onended = () => g.disconnect();
  }
  const songs = [
    (to, t) => { note(to, t, [[0, 3900], [0.36, 3820]], 0.5); note(to, t + 0.44, [[0, 3340], [0.4, 3300]], 0.42); },                                      // two clear notes, falling
    (to, t) => { const f = any(3800, 4700), n = Math.round(any(7, 13)); for (let i = 0; i < n; i++) note(to, t + i * 0.075, [[0, f * 1.16], [0.05, f * 0.9]], 0.36); }, // a trill
    (to, t) => { for (let i = 0, at = t; i < 5; i++) { const f = any(2000, 2900), l = any(0.12, 0.24); note(to, at, [[0, f], [l * 0.5, f * any(1.1, 1.35)], [l, f * any(0.85, 1.05)]], 0.34, 60); at += l + any(0.04, 0.14); } }, // a warble
    (to, t) => { note(to, t, [[0, 480], [0.16, 610], [0.5, 500]], 0.55); for (const at of [0.75, 1.4, 2.05]) note(to, t + at, [[0, 500], [0.45, 485]], 0.42); }, // a dove, far off
  ];
  const birds = gain(feel.birds * 0.55, park); let next = ctx.currentTime + 0.6;
  function sing() {
    if (next > ctx.currentTime + 0.3) return;
    const i = Math.random() < 0.18 ? 3 : Math.floor(Math.random() * 3);
    songs[i](gain(any(0.25, 1), pan(any(-0.9, 0.9), birds)), Math.max(next, ctx.currentTime + 0.02)); next = Math.max(next, ctx.currentTime) + any(1.2, 5);
  }

  // ---------- a machine: engine, hydraulics and tracks
  // One turn of a four-cylinder engine. The cylinders are not quite equal, which gives the lumpy idle.
  const turn = (() => { const n = 130, re = new Float32Array(n), im = new Float32Array(n); for (let k = 1; k < n; k++) { const a = (k % 4 ? 0.2 : 1) / k ** 0.75, p = k * 2.4 + Math.sin(k * 7.3); re[k] = a * Math.cos(p); im[k] = a * Math.sin(p); } return ctx.createPeriodicWave(re, im); })();
  const click = ctx.createWaveShaper(); click.curve = Float32Array.from({ length: 257 }, (_, i) => Math.max(0, i / 128 - 1) ** 2); // leaves only the peaks
  // clank: how much its tracks are heard. Tyres only crunch.
  function machine({ idle, full, tone, clank = 1 }) {
    const place = pan(0, work), all = gain(0, place);
    const muffler = filter('lowpass', tone, 0.8, all), body = gain(0, muffler), engine = osc(turn, idle / 4, body);
    const clatter = gain(0, all), beat = osc(turn, idle / 4, gain(0, clatter.gain)); beat.disconnect(); const knock = gain(0, clatter.gain); beat.connect(knock); play(white, filter('bandpass', 1900, 0.8, clatter));
    const pump = gain(0, all), whine = osc('sawtooth', 300, filter('bandpass', 700, 1.5, pump)), second = osc('sawtooth', 452, filter('bandpass', 950, 2, gain(0.5, pump))); play(white, filter('highpass', 3500, 0.5, gain(0.1, pump)), 1.1);
    const links = gain(0, all), each = gain(0, links), shaped = ctx.createWaveShaper(); shaped.curve = click.curve; shaped.connect(each.gain); const step = osc('triangle', 1, shaped);
    play(white, filter('bandpass', 1150, 2.5, each), 0.95); play(white, filter('bandpass', 3100, 5, each), 1.05);
    return ({ effort, rams, roll, speed }, loud, side) => {
      const f = idle + (full - idle) * effort;
      for (const o of [engine, beat]) ease(o.frequency, f / 4, 0.18);
      ease(all.gain, loud, 0.1); ease(place.pan, side, 0.1);
      ease(body.gain, feel.engine * (0.85 + 1.35 * effort)); ease(muffler.frequency, tone * (0.6 + 1.9 * effort), 0.12); ease(knock.gain, feel.engine * (0.18 + 0.4 * effort));
      ease(pump.gain, feel.rams * rams); ease(whine.frequency, 250 + 190 * rams + 50 * effort, 0.1); ease(second.frequency, 378 + 285 * rams, 0.1);
      ease(links.gain, feel.tracks * roll * 2.6 * clank); ease(step.frequency, Math.max(1.5, Math.abs(speed) / 0.135 * 0.5 + roll * 2), 0.08);
    };
  }
  const voices = { dozer: machine({ idle: 29, full: 58, tone: 640 }), excavator: machine({ idle: 36, full: 62, tone: 760 }), truck: machine({ idle: 25, full: 70, tone: 560, clank: 0.15 }) };

  // ---------- soil, water and belts
  const sand = gain(0, work), rush = filter('bandpass', 2300, 0.45, sand); play(white, rush, 0.85); play(grains, filter('highpass', 1500, 0.4, gain(1.6, sand))); play(pink, filter('lowpass', 240, 0.5, gain(0.7, sand)));
  const stream = gain(0, work), ripple = filter('bandpass', 620, 0.8, gain(0.5, stream)); play(pink, ripple); sway(ripple.frequency, 0.7, 160); play(bubbles, stream); play(white, filter('bandpass', 2600, 0.6, gain(0.06, stream)));
  const belt = gain(0, work); osc('triangle', 97, belt); osc('sawtooth', 48.5, filter('lowpass', 300, 0.5, gain(0.5, belt))); play(grains, filter('bandpass', 900, 1, gain(0.6, belt)), 0.6);

  // heard: from Ears. dist: the zoom. place: for each machine { loud, side }, and belt: 0 to 1 for how near a running one is.
  function update(heard, dist, place) {
    const m = mixAt(dist);
    ease(park.gain, m.park, 0.12); ease(work.gain, m.work, 0.12); ease(air.frequency, 650 * 24 ** m.clear, 0.12);
    for (const id in voices) voices[id](heard[id], place[id].loud, place[id].side);
    ease(sand.gain, feel.soil * 0.5 * heard.soil); ease(rush.frequency, 1500 + 1700 * heard.soil, 0.1);
    ease(stream.gain, feel.water * 1.5 * heard.water, 0.15); ease(belt.gain, feel.belt * place.belt, 0.2);
    sing();
  }
  return { update, volume: (v, seconds = 0.25) => ease(master.gain, v, seconds) };
}

// The desk, once the player has touched the page: browsers allow no sound before that.
export class Sound {
  settings = { volume: feel.volume };
  constructor() {
    try { this.on = localStorage.getItem('dirtlab-sound') !== 'off'; } catch { this.on = true; }
    const begin = () => { if (this.on) this.wake(); };
    for (const e of ['pointerup', 'keydown', 'touchend']) addEventListener(e, begin);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.ctx?.suspend(); else if (this.on) this.ctx?.resume(); });
  }
  wake() {
    if (!this.ctx) { const Kind = window.AudioContext; if (!Kind) return; this.ctx = new Kind(); this.desk = createDesk(this.ctx); }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
  }
  toggle() {
    this.on = !this.on; if (this.on) this.wake();
    try { localStorage.setItem('dirtlab-sound', this.on ? 'on' : 'off'); } catch { /* it lasts until the page closes */ }
    return this.on;
  }
  update(heard, dist, place) {
    if (this.ctx?.state !== 'running') return;
    this.desk.volume(this.on ? this.settings.volume : 0); this.desk.update(heard, dist, place);
  }
}

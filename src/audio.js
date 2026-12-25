// All sound is made on the fly, so there are no audio files.
export function createAudio() {
  let ac;
  let master;
  let crowdGain;
  let muted = false;

  function noiseBuffer(sec) {
    const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  // On an iPad, 'playback' is heard even in silent mode, but may also carry on in the background.
  // So only ask for it while the game is being played.
  function session(type) {
    if (navigator.audioSession) navigator.audioSession.type = type;
  }
  function start() {
    session('playback');
    if (ac) {
      if (ac.state !== 'running') ac.resume();
      return;
    }
    ac = new AudioContext();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.7;
    master.connect(ac.destination);
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer(4);
    src.loop = true;
    const lp = ac.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 650;
    lp.Q.value = 0.5;
    crowdGain = ac.createGain();
    crowdGain.gain.value = 0.05;
    src.connect(lp).connect(crowdGain).connect(master);
    src.start();
  }
  function burst(freq, dur, vol, type = 'lowpass') {
    const s = ac.createBufferSource();
    s.buffer = noiseBuffer(dur);
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    s.connect(f).connect(g).connect(master);
    s.start();
  }
  function tone(freq, at, dur, vol, type = 'square') {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t = ac.currentTime + at;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  function whistle() {
    for (let i = 0; i < 10; i++) tone(i % 2 ? 2350 : 2150, i * 0.04, 0.045, 0.06, 'sine');
  }
  const sounds = {
    snap: () => { burst(500, 0.12, 0.6); tone(170, 0, 0.12, 0.12, 'sawtooth'); },
    handoff: () => burst(420, 0.1, 0.5),
    throw: () => burst(1600, 0.3, 0.25, 'bandpass'),
    leap: () => burst(900, 0.12, 0.2, 'bandpass'),
    juke: () => burst(2200, 0.12, 0.2, 'bandpass'),
    catch: () => { burst(350, 0.14, 1); tone(660, 0, 0.1, 0.06); tone(880, 0.09, 0.16, 0.06); },
    broke: () => { tone(520, 0, 0.08, 0.06); tone(780, 0.07, 0.12, 0.06); },
    tackle: () => { burst(220, 0.25, 1.2); whistle(); },
    'catch-out': whistle,
    incomplete: whistle,
    breakup: () => { burst(350, 0.15, 0.9); whistle(); },
    dive: () => burst(700, 0.16, 0.3, 'bandpass'),
    steal: () => { burst(350, 0.14, 1); [523, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.12, 0.08)); },
    return: () => { burst(220, 0.25, 1.2); whistle(); },
    allowed: () => { tone(220, 0, 0.25, 0.1, 'sawtooth'); tone(165, 0.22, 0.45, 0.1, 'sawtooth'); },
    interception: () => { tone(220, 0, 0.25, 0.1, 'sawtooth'); tone(165, 0.22, 0.45, 0.1, 'sawtooth'); },
    touchdown: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.13, i === 5 ? 0.5 : 0.12, 0.09)),
  };
  return {
    start,
    // Sound runs apart from the page, so it carries on in the background unless it's stopped.
    sleep() {
      if (ac) ac.suspend();
      session('ambient');
    },
    wake() { if (ac) start(); },
    play(name) { if (ac && sounds[name]) sounds[name](); },
    crowd(level) { if (ac) crowdGain.gain.setTargetAtTime(0.04 + level * 0.4, ac.currentTime, 0.25); },
    toggle() {
      muted = !muted;
      if (ac) master.gain.value = muted ? 0 : 0.7;
      return muted;
    },
  };
}

/**
 * audio.js — Tổng hợp âm thanh trường quay bằng Web Audio API (KHÔNG file .mp3 nặng, KHÔNG bản quyền)
 * - 3 kênh âm lượng độc lập: Tổng (master) / Nhạc nền (music) / SFX
 * - Công tắc tích-tắc 5 giây cuối & rung phản hồi Haptics trên điện thoại
 */
(function (global) {
  "use strict";

  var ctx = null;
  var masterGain = null;
  var musicGain = null;
  var sfxGain = null;
  var bgmTimer = null;
  var currentBgm = null;
  var prefs = {
    master: 0.75,
    music: 0.32,
    sfx: 0.8,
    tick5s: true,
    haptics: true
  };

  function ensureContext() {
    if (!ctx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      masterGain = ctx.createGain();
      musicGain = ctx.createGain();
      sfxGain = ctx.createGain();
      musicGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(ctx.destination);
      applyGains();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(function () {});
    }
    return ctx;
  }

  function applyGains() {
    if (!masterGain || !ctx) return;
    var now = ctx.currentTime;
    masterGain.gain.setTargetAtTime(prefs.master, now, 0.02);
    musicGain.gain.setTargetAtTime(prefs.music, now, 0.02);
    sfxGain.gain.setTargetAtTime(prefs.sfx, now, 0.02);
  }

  function setPrefs(next) {
    if (!next) return;
    Object.keys(next).forEach(function (k) {
      if (k in prefs) prefs[k] = next[k];
    });
    applyGains();
  }

  function tone(freq, dur, opts) {
    var c = ensureContext();
    if (!c) return;
    var o = opts || {};
    var start = c.currentTime + (o.delay || 0);
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = o.type || "triangle";
    osc.frequency.setValueAtTime(freq, start);
    if (o.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(o.endFreq, start + dur);
    }
    var vol = o.vol !== undefined ? o.vol : 0.25;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(o.bus === "music" ? musicGain : sfxGain);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  }

  function haptic(pattern) {
    if (!prefs.haptics) return;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (_) { /* ignore */ }
  }

  function playIntro() {
    ensureContext();
    var notes = [261.63, 329.63, 392.0, 523.25, 659.25, 783.99];
    notes.forEach(function (n, idx) {
      tone(n, 0.42, { delay: idx * 0.09, type: "sawtooth", vol: 0.14 });
      tone(n / 2, 0.55, { delay: idx * 0.09, type: "triangle", vol: 0.18 });
    });
  }

  function playBuzz() {
    tone(740, 0.12, { type: "square", vol: 0.28, endFreq: 980 });
    tone(1480, 0.18, { delay: 0.04, type: "triangle", vol: 0.22 });
    haptic([25, 15, 35]);
  }

  function playCorrect() {
    tone(523.25, 0.18, { type: "triangle", vol: 0.28 });
    tone(659.25, 0.18, { delay: 0.09, type: "triangle", vol: 0.28 });
    tone(783.99, 0.36, { delay: 0.18, type: "triangle", vol: 0.32 });
    haptic(35);
  }

  function playWrong() {
    tone(220, 0.25, { type: "sawtooth", vol: 0.22, endFreq: 165 });
    tone(155.56, 0.38, { delay: 0.16, type: "sawtooth", vol: 0.22, endFreq: 120 });
    haptic([60, 40, 60]);
  }

  function playLock() {
    tone(320, 0.14, { type: "square", vol: 0.18, endFreq: 180 });
  }

  function playTick() {
    if (!prefs.tick5s) return;
    tone(1120, 0.055, { type: "sine", vol: 0.2 });
    haptic(10);
  }

  function playFlip() {
    tone(420, 0.14, { type: "sine", vol: 0.18, endFreq: 860 });
    tone(640, 0.12, { delay: 0.08, type: "triangle", vol: 0.12 });
  }

  function playStar() {
    var arp = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568];
    arp.forEach(function (f, i) {
      tone(f, 0.35, { delay: i * 0.06, type: "sine", vol: 0.18 });
    });
    haptic([20, 20, 45]);
  }

  function playVideoOpen() {
    tone(330, 0.22, { type: "triangle", vol: 0.18, endFreq: 660 });
    tone(495, 0.24, { delay: 0.08, type: "sine", vol: 0.14 });
  }

  function playFanfare() {
    var seq = [
      [392.0, 0, 0.22], [392.0, 0.22, 0.22], [523.25, 0.44, 0.45],
      [659.25, 0.88, 0.28], [783.99, 1.14, 0.65], [1046.5, 1.32, 0.9]
    ];
    seq.forEach(function (it) {
      tone(it[0], it[2], { delay: it[1], type: "triangle", vol: 0.26 });
      tone(it[0] / 2, it[2], { delay: it[1], type: "sawtooth", vol: 0.09 });
    });
    haptic([40, 30, 40, 30, 90]);
  }

  function startBgm(mode) {
    if (currentBgm === mode && bgmTimer) return;
    stopBgm();
    currentBgm = mode;
    if (!mode || document.hidden) return;
    var patterns = {
      lobby: [261.6, 329.6, 392.0, 329.6],
      r1: [293.7, 349.2, 440.0, 349.2],
      r2: [220.0, 261.6, 329.6, 246.9],
      r3: [392.0, 493.9, 587.3, 493.9],
      r4: [246.9, 293.7, 369.9, 440.0]
    };
    var tempos = { lobby: 620, r1: 380, r2: 520, r3: 280, r4: 460 };
    var notes = patterns[mode] || patterns.lobby;
    var step = 0;
    bgmTimer = setInterval(function () {
      if (document.hidden || prefs.music <= 0.01 || prefs.master <= 0.01) return;
      if (!ctx || ctx.state !== "running") return;
      var f = notes[step % notes.length];
      tone(f, 0.24, { bus: "music", type: "sine", vol: 0.09 });
      if (step % 2 === 0) {
        tone(f / 2, 0.34, { bus: "music", type: "triangle", vol: 0.07 });
      }
      step++;
    }, tempos[mode] || 500);
  }

  function stopBgm() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
    currentBgm = null;
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      if (bgmTimer) {
        clearInterval(bgmTimer);
        bgmTimer = null;
      }
    } else if (currentBgm) {
      var m = currentBgm;
      currentBgm = null;
      startBgm(m);
    }
  });

  global.SoundFX = {
    unlock: ensureContext,
    setPrefs: setPrefs,
    getPrefs: function () { return Object.assign({}, prefs); },
    haptic: haptic,
    playIntro: playIntro,
    playBuzz: playBuzz,
    playCorrect: playCorrect,
    playWrong: playWrong,
    playLock: playLock,
    playTick: playTick,
    playFlip: playFlip,
    playStar: playStar,
    playVideoOpen: playVideoOpen,
    playFanfare: playFanfare,
    startBgm: startBgm,
    stopBgm: stopBgm,
    testAudio: function () {
      ensureContext();
      playCorrect();
      setTimeout(playStar, 260);
    }
  };
})(window);

/* ============================================================================
 * 흥루 (Heung-Clue) — Web Audio API 미스터리 재즈 BGM & 타격감 SFX 매니저
 * - 외부 오디오 파일 없이 100% 브라우저 Web Audio API로 합성
 * - 볼륨 슬라이더(0~100%) + 음소거 토글 + 결정적 순간(지목/카드 공개) 음악 변화
 * ============================================================================ */
(function (root) {
  'use strict';

  const STORAGE_VOL = 'heunglue_vol_v1';
  const STORAGE_MUTE = 'heunglue_mute_v1';

  let ctx = null;
  let masterGain = null;
  let bgmGain = null;
  let sfxGain = null;
  let noiseBuf = null;

  let volume = 0.65;
  let muted = false;
  let bgmTimer = null;
  let bgmStep = 0;
  let bgmActive = false;
  let dramaticMode = false;

  try {
    const sv = localStorage.getItem(STORAGE_VOL);
    if (sv !== null && !Number.isNaN(Number(sv))) {
      volume = Math.max(0, Math.min(1, Number(sv)));
    }
    muted = localStorage.getItem(STORAGE_MUTE) === '1';
  } catch (_) {}

  function ensureContext() {
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      masterGain = ctx.createGain();
      bgmGain = ctx.createGain();
      sfxGain = ctx.createGain();

      bgmGain.gain.value = 0.32;
      sfxGain.gain.value = 0.92;
      masterGain.gain.value = muted ? 0 : volume;

      bgmGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      // 노이즈 버퍼 (브러시드 스네어 / 카드 스냅 공용)
      const len = Math.floor(ctx.sampleRate * 0.25);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = Math.random() * 2 - 1;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function applyGain() {
    if (!masterGain || !ctx) return;
    const now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(muted ? 0 : volume, now, 0.03);
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    if (volume > 0 && muted) muted = false;
    try {
      localStorage.setItem(STORAGE_VOL, String(volume));
      localStorage.setItem(STORAGE_MUTE, muted ? '1' : '0');
    } catch (_) {}
    applyGain();
  }

  function getVolume() {
    return volume;
  }

  function setMuted(flag) {
    muted = !!flag;
    try { localStorage.setItem(STORAGE_MUTE, muted ? '1' : '0'); } catch (_) {}
    applyGain();
  }

  function isMuted() {
    return muted;
  }

  function toggleMute() {
    setMuted(!muted);
    if (!muted) ensureContext();
    return muted;
  }

  /* ================= 미스터리 재즈 BGM 시퀀서 (D minor noir) ================= */
  // 16스텝 (4마디 × 4박) 워킹 베이스 라인 (Hz)
  const WALKING_BASS = [
    73.42, 87.31, 110.00, 103.83,  // Dm: D2 F2 A2 Ab2
    98.00, 116.54, 146.83, 138.59, // Gm: G2 Bb2 D3 C#3
    73.42, 82.41, 87.31, 98.00,    // Dm: D2 E2 F2 G2
    110.00, 98.00, 87.31, 77.78    // A7alt -> Eb2 -> D2
  ];

  const CHORD_VOICINGS = {
    0: [293.66, 349.23, 440.00, 523.25],   // Dm7
    4: [293.66, 349.23, 392.00, 466.16],   // Gm7
    8: [293.66, 349.23, 440.00, 493.88],   // Dm6
    12: [277.18, 329.63, 392.00, 466.16]   // A7b9 (tension!)
  };

  function playBassNote(freq, dur, accent) {
    if (!ctx || !bgmGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(accent ? 420 : 300, t);
    flt.frequency.exponentialRampToValueAtTime(140, t + dur);

    const peak = dramaticMode ? 0.36 : 0.28;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(accent ? peak : peak * 0.8, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(flt);
    flt.connect(g);
    g.connect(bgmGain);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  function playBrushTick(vol, dur) {
    if (!ctx || !bgmGain || !noiseBuf) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5200;

    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(hp);
    hp.connect(g);
    g.connect(bgmGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function playNoirChord(freqs, dur) {
    if (!ctx || !bgmGain) return;
    const t = ctx.currentTime;
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, t);

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.045, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(g);
      g.connect(bgmGain);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    });
  }

  function tickBGM() {
    if (!bgmActive || !ctx || ctx.state !== 'running') return;
    const step = bgmStep % 16;
    const bassFreq = dramaticMode ? (step % 2 === 0 ? 73.42 : 77.78) : WALKING_BASS[step];
    playBassNote(bassFreq, dramaticMode ? 0.24 : 0.42, step % 4 === 0);

    // 브러시드 라이드 펄스
    playBrushTick(step % 2 === 1 ? 0.055 : 0.028, step % 2 === 1 ? 0.09 : 0.04);

    if (!dramaticMode && CHORD_VOICINGS[step]) {
      playNoirChord(CHORD_VOICINGS[step], 1.15);
    } else if (dramaticMode && step % 4 === 0) {
      playNoirChord([293.66, 349.23, 415.30, 554.37], 0.55); // 긴장감 있는 디미니시/마이너메이저
    }

    bgmStep++;
    const nextMs = dramaticMode ? 310 : (step % 2 === 0 ? 590 : 540);
    bgmTimer = setTimeout(tickBGM, nextMs);
  }

  function startBGM() {
    ensureContext();
    if (bgmActive) return;
    bgmActive = true;
    bgmStep = 0;
    tickBGM();
  }

  function stopBGM() {
    bgmActive = false;
    if (bgmTimer) {
      clearTimeout(bgmTimer);
      bgmTimer = null;
    }
  }

  function setDramatic(flag) {
    dramaticMode = !!flag;
  }

  /* ================= 묵직한 타격감 효과음 (SFX) ================= */
  // 1. 버튼 클릭 / 말 배치: 짧고 묵직한 나무/도장 타격음
  function sfxClick() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;

    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.exponentialRampToValueAtTime(68, t + 0.065);
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.08);

    // 짧은 어택 클릭
    if (noiseBuf) {
      const n = c.createBufferSource();
      n.buffer = noiseBuf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.14, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(sfxGain);
      n.start(t);
      n.stop(t + 0.025);
    }
  }

  // 2. 수첩 체크 토글 (펜 체크 톡 소리)
  function sfxNoteTick() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(260, t + 0.04);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  // 3. 카드 뒤집기 & 미스터리 빛 공개 효과음
  function sfxCardFlip() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;

    // 묵직한 카드 펼침 스냅
    if (noiseBuf) {
      const n = c.createBufferSource();
      n.buffer = noiseBuf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1800, t);
      bp.frequency.exponentialRampToValueAtTime(650, t + 0.09);
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.28, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      n.connect(bp);
      bp.connect(ng);
      ng.connect(sfxGain);
      n.start(t);
      n.stop(t + 0.11);
    }

    // 저음 임팩트 + 신비로운 미스터리 코드(Dm(maj9))
    const impact = c.createOscillator();
    const ig = c.createGain();
    impact.type = 'sine';
    impact.frequency.setValueAtTime(140, t);
    impact.frequency.exponentialRampToValueAtTime(55, t + 0.14);
    ig.gain.setValueAtTime(0.32, t);
    ig.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    impact.connect(ig);
    ig.connect(sfxGain);
    impact.start(t);
    impact.stop(t + 0.17);

    const shimmer = [293.66, 349.23, 440.00, 554.37, 659.25];
    shimmer.forEach((f, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      const st = t + 0.05 + i * 0.045;
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.11, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.52);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(st);
      osc.stop(st + 0.56);
    });
  }

  // 4. 주사위 굴림
  function sfxDice() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;
    [0, 0.07, 0.15].forEach((offset, idx) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      const st = t + offset;
      osc.frequency.setValueAtTime(280 + idx * 75, st);
      osc.frequency.exponentialRampToValueAtTime(110, st + 0.055);
      g.gain.setValueAtTime(0.24, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.06);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(st);
      osc.stop(st + 0.065);
    });
  }

  // 5. 포탈 워프 (판타지 쉬머)
  function sfxPortal() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;
    [330, 495, 660, 990].forEach((f, idx) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      const st = t + idx * 0.035;
      osc.frequency.setValueAtTime(f * 0.85, st);
      osc.frequency.exponentialRampToValueAtTime(f * 1.25, st + 0.28);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.12, st + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.34);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(st);
      osc.stop(st + 0.36);
    });
  }

  // 6. 추리 제시 효과음
  function sfxSuggest() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;
    [220, 261.63, 329.63].forEach((f, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      const st = t + i * 0.03;
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.14, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.25);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(st);
      osc.stop(st + 0.28);
    });
  }

  // 7. 제한 시간 임박 심장 박동 ("쿵-쿵")
  function sfxHeartbeat() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;
    [0, 0.17].forEach((off, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      const st = t + off;
      osc.frequency.setValueAtTime(i === 0 ? 78 : 64, st);
      osc.frequency.exponentialRampToValueAtTime(36, st + 0.13);
      g.gain.setValueAtTime(i === 0 ? 0.34 : 0.24, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.14);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(st);
      osc.stop(st + 0.15);
    });
  }

  // 8. 결정적 순간 — 최종 지목 드라마틱 스팅
  function sfxAccuseDramatic() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;
    const notes = [73.42, 146.83, 293.66, 349.23, 415.30, 554.37];
    notes.forEach((f, i) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      const flt = c.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(1600, t);
      flt.frequency.exponentialRampToValueAtTime(320, t + 0.85);

      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(i < 2 ? 0.15 : 0.1, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);

      osc.connect(flt);
      flt.connect(g);
      g.connect(sfxGain);
      osc.start(t);
      osc.stop(t + 0.95);
    });
  }

  // 9. 사건 해결(승리) 팡파르
  function sfxWin() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;
    const seq = [
      [293.66, 0.00, 0.25],
      [369.99, 0.11, 0.25],
      [440.00, 0.22, 0.25],
      [587.33, 0.34, 0.65],
      [739.99, 0.38, 0.65]
    ];
    seq.forEach(([f, off, dur]) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'triangle';
      const st = t + off;
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.18, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, st + dur);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(st);
      osc.stop(st + dur + 0.05);
    });
  }

  // 10. 지목 실패(탈락)
  function sfxElim() {
    const c = ensureContext();
    if (!c || muted) return;
    const t = c.currentTime;
    [261.63, 233.08, 196.00, 146.83].forEach((f, idx) => {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sawtooth';
      const flt = c.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 600;
      const st = t + idx * 0.14;
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.14, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
      osc.connect(flt);
      flt.connect(g);
      g.connect(sfxGain);
      osc.start(st);
      osc.stop(st + 0.25);
    });
  }

  root.HeunglueAudio = {
    unlock: ensureContext,
    setVolume,
    getVolume,
    setMuted,
    isMuted,
    toggleMute,
    startBGM,
    stopBGM,
    setDramatic,
    sfxClick,
    sfxNoteTick,
    sfxCardFlip,
    sfxDice,
    sfxPortal,
    sfxSuggest,
    sfxHeartbeat,
    sfxAccuseDramatic,
    sfxWin,
    sfxElim
  };
}(typeof window !== 'undefined' ? window : this));

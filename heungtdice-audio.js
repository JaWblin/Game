/* ==========================================================================
   흥트 다이스 (Heungt Dice) v2 - 리마스터 Web Audio API 사운드 & 햅틱 엔진
   - 선명하고 경쾌한 스위치 라운지풍 보사노바/재즈 BGM (일렉트릭 피아노 멜로디 + 코드 + 베이스 + 브러시)
   - 사인파 배제! 다중 밴드패스 아크릴/아이보리 임펄스 + 두꺼운 가죽 통 저음 공명 기반 리얼 컵 달그락음
   - 주사위 컵 주워담기(톡·톡·톡), 꺼내기, HOLD 홈 안착음, 실시간 충돌음(주사위/벨벳/벽)
   - 5종 캐릭터 이모티콘 효과음 + 요트(50점) 초화려 드럼롤·브라스·폭죽 팡파레
   ========================================================================== */
(function (global) {
  'use strict';

  class HeungtdiceAudioManager {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.bgmGain = null;
      this.noiseBuffer = null;

      this.muted = false;
      this.bgmEnabled = true;
      this.hapticEnabled = true;
      this.bgmTimer = null;
      this.bgmStep = 0;
      this.unlocked = false;

      this._lastRattle = 0;
      this._lastDiceHit = 0;
      this._lastFeltHit = 0;
      this._lastWallHit = 0;
      this._lastVibe = 0;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return true;
      }
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return false;
      try {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.92;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 1.05;
        this.sfxGain.connect(this.masterGain);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.bgmEnabled ? 0.42 : 0;
        this.bgmGain.connect(this.masterGain);

        this._buildNoiseBuffer();
        this.unlocked = true;
        if (this.bgmEnabled && !this.muted) this.startBgm();
        return true;
      } catch (_) {
        return false;
      }
    }

    unlock() {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    _buildNoiseBuffer() {
      if (!this.ctx) return;
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 1.6);
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    vibrate(pattern, minGapMs) {
      if (!this.hapticEnabled) return;
      if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
      const now = performance.now();
      const gap = typeof minGapMs === 'number' ? minGapMs : 28;
      if (gap > 0 && now - this._lastVibe < gap) return;
      this._lastVibe = now;
      try {
        navigator.vibrate(pattern);
      } catch (_) {}
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.92, this.ctx.currentTime, 0.03);
      }
      if (this.muted) this.stopBgm();
      else if (this.bgmEnabled && this.ctx) this.startBgm();
      return this.muted;
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    setBgmEnabled(on) {
      this.bgmEnabled = !!on;
      if (this.bgmGain && this.ctx) {
        this.bgmGain.gain.setTargetAtTime(this.bgmEnabled ? 0.42 : 0, this.ctx.currentTime, 0.08);
      }
      if (this.bgmEnabled && !this.muted && this.ctx) this.startBgm();
      else this.stopBgm();
      return this.bgmEnabled;
    }

    toggleBgm() {
      return this.setBgmEnabled(!this.bgmEnabled);
    }

    // =========================================================================
    // 스위치 라운지풍 보사노바/재즈 BGM (8마디 = 32스텝, 선명하고 기분 좋은 리듬!)
    // =========================================================================
    _playRhodesNote(freq, startTime, dur, gainPeak) {
      if (!this.ctx || this.muted) return;
      // 따뜻한 일렉트릭 피아노 = 기본 사인 + 부드러운 2배음 타인(Tine) 어택
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      const g1 = this.ctx.createGain();
      const g2 = this.ctx.createGain();
      o1.type = 'sine';
      o2.type = 'triangle';
      o1.frequency.setValueAtTime(freq, startTime);
      o2.frequency.setValueAtTime(freq * 2, startTime);

      g1.gain.setValueAtTime(0.0008, startTime);
      g1.gain.linearRampToValueAtTime(gainPeak, startTime + 0.015);
      g1.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

      g2.gain.setValueAtTime(0.0008, startTime);
      g2.gain.linearRampToValueAtTime(gainPeak * 0.28, startTime + 0.008);
      g2.gain.exponentialRampToValueAtTime(0.0008, startTime + Math.min(0.14, dur * 0.4));

      o1.connect(g1); g1.connect(this.bgmGain);
      o2.connect(g2); g2.connect(this.bgmGain);
      o1.start(startTime); o1.stop(startTime + dur + 0.03);
      o2.start(startTime); o2.stop(startTime + Math.min(0.18, dur * 0.5) + 0.03);
    }

    startBgm() {
      if (this.bgmTimer || !this.ctx || this.muted || !this.bgmEnabled) return;

      // 8마디(32 8분음표 스텝): Fmaj7 - Em7 - Dm9 - G13 - Cmaj9 - A7 - Dm9 - G9
      const bassPattern = {
        0: 174.61, 3: 130.81, 4: 164.81, 7: 123.47,
        8: 146.83, 11: 110.00, 12: 196.00, 15: 146.83,
        16: 130.81, 19: 196.00, 20: 110.00, 23: 164.81,
        24: 146.83, 27: 174.61, 28: 196.00, 31: 146.83
      };
      const chordPattern = {
        0:  [349.23, 440.00, 523.25, 659.25], // Fmaj7
        4:  [329.63, 392.00, 493.88, 587.33], // Em7
        8:  [293.66, 349.23, 440.00, 523.25], // Dm7
        12: [246.94, 329.63, 349.23, 440.00], // G13
        16: [261.63, 329.63, 392.00, 493.88], // Cmaj7
        20: [277.18, 329.63, 392.00, 440.00], // A7
        24: [293.66, 349.23, 440.00, 523.25], // Dm7
        28: [246.94, 293.66, 349.23, 440.00]  // G9
      };
      // 경쾌하고 포근한 스위치 보드게임 라운지 멜로디
      const melodyPattern = {
        0:  [659.25, 0.36], 2:  [698.46, 0.28], 3:  [783.99, 0.42],
        5:  [659.25, 0.30], 7:  [587.33, 0.44],
        8:  [523.25, 0.35], 10: [587.33, 0.28], 11: [659.25, 0.40],
        13: [587.33, 0.32], 14: [523.25, 0.32],
        16: [659.25, 0.44], 18: [783.99, 0.30], 19: [880.00, 0.42],
        21: [783.99, 0.28], 22: [659.25, 0.34],
        24: [587.33, 0.36], 26: [659.25, 0.28], 27: [698.46, 0.36],
        29: [659.25, 0.28], 30: [587.33, 0.44]
      };
      // 보사노바 림클릭 클라베 패턴 (0, 3, 6, 10, 12)
      const claveSteps = new Set([0, 3, 6, 10, 12, 16, 19, 22, 26, 28]);

      const tick = () => {
        if (!this.ctx || this.muted || !this.bgmEnabled) {
          this.stopBgm();
          return;
        }
        if (this.ctx.state !== 'running') return;
        const now = this.ctx.currentTime;
        const step = this.bgmStep % 32;
        this.bgmStep++;

        // 1) 어쿠스틱 우드 베이스
        if (bassPattern[step]) {
          const osc = this.ctx.createOscillator();
          const lp = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(bassPattern[step], now);
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(480, now);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.28, now + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
          osc.connect(lp); lp.connect(g); g.connect(this.bgmGain);
          osc.start(now); osc.stop(now + 0.48);
        }

        // 2) 일렉트릭 피아노 보사노바 코드 컴핑
        const chordIdx = step % 4 === 0 ? step : (step % 4 === 2 ? step - 2 : -1);
        if (chordIdx >= 0 && chordPattern[chordIdx]) {
          const amp = step % 4 === 0 ? 0.085 : 0.055;
          const dur = step % 4 === 0 ? 0.65 : 0.32;
          chordPattern[chordIdx].forEach((cf, idx) => {
            this._playRhodesNote(cf, now + idx * 0.012, dur, amp);
          });
        }

        // 3) 메인 라운지 멜로디 (따뜻하고 선명하게!)
        if (melodyPattern[step]) {
          const [mf, mdur] = melodyPattern[step];
          this._playRhodesNote(mf, now, mdur, 0.16);
        }

        // 4) 부드러운 셰이커 하이햇 + 보사노바 림클릭
        if (this.noiseBuffer) {
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 6800;
          const hg = this.ctx.createGain();
          const hAmp = step % 2 === 0 ? 0.048 : 0.024;
          hg.gain.setValueAtTime(hAmp, now);
          hg.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
          src.connect(hp); hp.connect(hg); hg.connect(this.bgmGain);
          src.start(now); src.stop(now + 0.07);

          if (claveSteps.has(step)) {
            const cSrc = this.ctx.createBufferSource();
            cSrc.buffer = this.noiseBuffer;
            const bp = this.ctx.createBiquadFilter();
            bp.type = 'bandpass';
            bp.frequency.value = 1750;
            bp.Q.value = 6.5;
            const cg = this.ctx.createGain();
            cg.gain.setValueAtTime(0.065, now);
            cg.gain.exponentialRampToValueAtTime(0.0008, now + 0.028);
            cSrc.connect(bp); bp.connect(cg); cg.connect(this.bgmGain);
            cSrc.start(now); cSrc.stop(now + 0.032);
          }
        }
      };

      this.bgmTimer = setInterval(tick, 240);
    }

    stopBgm() {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }

    // =========================================================================
    // 기본 음향 프리미티브 + 리얼 아이보리/레진 임펄스 생성기
    // =========================================================================
    _playTone(freq, type, startTime, duration, peakGain, endFreq, dest) {
      if (!this.ctx || this.muted) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, startTime);
      if (endFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
      }
      g.gain.setValueAtTime(0.0008, startTime);
      g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.01, duration * 0.22));
      g.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);
      osc.connect(g);
      g.connect(dest || this.sfxGain);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    }

    _playNoise(startTime, duration, filterType, filterFreq, q, peakGain, endFreq) {
      if (!this.ctx || this.muted || !this.noiseBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const flt = this.ctx.createBiquadFilter();
      flt.type = filterType || 'bandpass';
      flt.frequency.setValueAtTime(filterFreq, startTime);
      if (endFreq) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), startTime + duration);
      }
      flt.Q.value = q || 1.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0008, startTime);
      g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.003, duration * 0.18));
      g.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.sfxGain);
      src.start(startTime);
      src.stop(startTime + duration + 0.015);
    }

    /** 실제 아크릴/아이보리 주사위가 딱딱하게 부딪히는 리얼 클릭 임펄스 (사인파 배제!) */
    _playIvoryClack(startTime, gain, muffledInCup) {
      if (!this.ctx || this.muted || !this.noiseBuffer) return;
      const jitter = 0.88 + Math.random() * 0.24;
      if (muffledInCup) {
        // 가죽 통 안에서 울리는 약간 묵직하고 포근한 달그락 클릭
        this._playNoise(startTime, 0.015, 'bandpass', 920 * jitter, 4.2, gain * 0.95);
        this._playNoise(startTime, 0.011, 'bandpass', 1880 * jitter, 5.2, gain * 0.72);
        this._playNoise(startTime, 0.024, 'bandpass', 270 * jitter, 2.4, gain * 0.65);
      } else {
        // 트레이 위에서 직접 부딪히는 맑고 경쾌한 아이보리 딸깍!
        this._playNoise(startTime, 0.012, 'bandpass', 1350 * jitter, 4.8, gain * 0.95);
        this._playNoise(startTime, 0.009, 'bandpass', 2780 * jitter, 5.8, gain * 0.85);
        this._playNoise(startTime, 0.007, 'highpass', 4200, 1.5, gain * 0.45);
      }
    }

    /** 리얼 가죽 컵 흔들기 (다중 불규칙 주사위 굴림 클러스터 + 가죽 통 내부 공명 + 진동) */
    sfxCupRattle(intensity, diceCount) {
      const nowMs = performance.now();
      if (nowMs - this._lastRattle < 68) return;
      this._lastRattle = nowMs;

      const power = Math.max(0.22, Math.min(1.0, intensity || 0.55));
      const nDice = Math.max(1, Math.min(5, diceCount || 5));
      this.vibrate(Math.round(9 + power * 12), 64);

      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;

      // 1) 두꺼운 가죽 통 내부 묵직한 벽면 마찰/공명음
      this._playNoise(t, 0.055, 'bandpass', 220 + Math.random() * 90, 2.2, 0.34 * power, 145);

      // 2) 주사위 개수에 비례한 불규칙 텀블링 달그락 클러스터 (2~5회 미세 시간차)
      const hits = Math.min(5, Math.max(2, Math.round(1 + nDice * (0.55 + power * 0.35))));
      let cursor = 0;
      for (let i = 0; i < hits; i++) {
        cursor += (i === 0 ? 0 : (0.011 + Math.random() * 0.022));
        const hGain = (0.28 + Math.random() * 0.22) * power;
        this._playIvoryClack(t + cursor, hGain, true);
      }
    }

    /** 트레이의 주사위가 컵 입구로 톡·톡·톡 주워담겨 떨어지는 소리 */
    sfxCupGather(stepIdx) {
      this.vibrate(11, 25);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const pitchShift = 1 + (stepIdx || 0) * 0.07;
      // 가죽 컵 바닥에 톡! 떨어져 담기는 묵직한 착지 + 아이보리 클릭
      this._playNoise(t, 0.036, 'bandpass', 240 * pitchShift, 2.8, 0.38, 160);
      this._playIvoryClack(t + 0.005, 0.42, true);
      this._playTone(320 * pitchShift, 'triangle', t, 0.045, 0.12, 180 * pitchShift);
    }

    /** 컵에서 주사위를 다시 트레이로 꺼내 놓을 때 (HOLD 수정용) */
    sfxCupUnload() {
      this.vibrate([12, 22, 12], 0);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      this._playNoise(t, 0.09, 'bandpass', 480, 1.5, 0.22, 260);
      for (let i = 0; i < 3; i++) {
        this._playNoise(t + 0.04 + i * 0.045, 0.035, 'lowpass', 580, 1.0, 0.24);
        this._playIvoryClack(t + 0.045 + i * 0.045, 0.22, false);
      }
    }

    /** 컵에서 주사위를 던질 때의 묵직한 투척음 + 강한 햅틱 진동 */
    sfxCupThrow(power) {
      const p = Math.max(0.35, Math.min(1.0, power || 0.75));
      this.vibrate([26, 16, Math.round(32 + p * 26)], 0);

      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      // 1) 가죽 컵 휙! 스냅 바람 + 묵직한 가죽 바디음
      this._playNoise(t, 0.14, 'bandpass', 380 + p * 320, 1.3, 0.32 * p, 1200);
      this._playNoise(t + 0.01, 0.08, 'lowpass', 320, 1.2, 0.34 * p);
      // 2) 주사위들이 컵 입구를 쏟아져 나오며 스치는 연속 리얼 클릭
      for (let i = 0; i < 4; i++) {
        const dt = 0.018 + i * 0.02 + Math.random() * 0.012;
        this._playIvoryClack(t + dt, 0.3 * p, true);
      }
    }

    /** 주사위 ↔ 주사위 충돌음 (리얼 아이보리 딸깍!) */
    sfxDiceHitDice(speed) {
      const nowMs = performance.now();
      if (nowMs - this._lastDiceHit < 24) return;
      const norm = Math.max(0, Math.min(1, (speed - 0.45) / 8.5));
      if (norm < 0.05) return;
      this._lastDiceHit = nowMs;

      if (norm > 0.22) {
        this.vibrate(Math.max(8, Math.round(norm * 20)), 32);
      }
      if (!this.ctx || this.muted) return;
      this._playIvoryClack(this.ctx.currentTime, 0.56 * norm, false);
    }

    /** 주사위 ↔ 와인 레드 벨벳 바닥 충돌음 (고급 펠트 쿠션 툭!) */
    sfxDiceHitFelt(speed) {
      const nowMs = performance.now();
      if (nowMs - this._lastFeltHit < 28) return;
      const norm = Math.max(0, Math.min(1, (speed - 0.4) / 9.5));
      if (norm < 0.05) return;
      this._lastFeltHit = nowMs;

      if (norm > 0.2) {
        this.vibrate(Math.max(6, Math.round(norm * 15)), 36);
      }
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const baseF = 140 + Math.random() * 38;
      this._playTone(baseF, 'triangle', t, 0.055, 0.32 * norm, 58);
      this._playNoise(t, 0.036, 'lowpass', 580 + norm * 320, 0.9, 0.34 * norm);
      this._playNoise(t, 0.012, 'bandpass', 1450, 3.2, 0.14 * norm);
    }

    /** 주사위 ↔ 깊은 가죽 트레이 벽 충돌음 (묵직한 가죽+우드 톡!) */
    sfxDiceHitWall(speed) {
      const nowMs = performance.now();
      if (nowMs - this._lastWallHit < 28) return;
      const norm = Math.max(0, Math.min(1, (speed - 0.45) / 8.8));
      if (norm < 0.05) return;
      this._lastWallHit = nowMs;

      if (norm > 0.2) {
        this.vibrate(Math.max(9, Math.round(norm * 22)), 34);
      }
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const wallF = 340 + Math.random() * 80;
      this._playNoise(t, 0.032, 'bandpass', wallF, 2.8, 0.44 * norm, wallF * 0.65);
      this._playIvoryClack(t, 0.32 * norm, true);
    }

    /** 약한 던지기(고민 중/미투척) 부드러운 컵 착지음 */
    sfxWeakThrow() {
      this.vibrate(14, 0);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      this._playNoise(t, 0.055, 'lowpass', 360, 1.2, 0.26);
      this._playIvoryClack(t + 0.015, 0.22, true);
    }

    /** 주사위 3D HOLD 홈에 팍! 꽂히는 소리 / 내려놓는 소리 */
    sfxHold(isHolding) {
      this.vibrate(12, 18);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      if (isHolding) {
        this._playIvoryClack(t + 0.02, 0.34, false);
        this._playTone(587.33, 'sine', t, 0.08, 0.16, 880);
        this._playTone(1046.5, 'triangle', t + 0.035, 0.075, 0.12);
      } else {
        this._playNoise(t + 0.02, 0.032, 'lowpass', 540, 1.0, 0.24);
        this._playTone(620, 'sine', t, 0.065, 0.13, 380);
      }
    }

    /** 종이 점수표 연필 기입음 */
    sfxPencilWrite(score) {
      this.vibrate(score > 0 ? [15, 20, 22] : 16, 0);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      this._playNoise(t, 0.055, 'bandpass', 2400, 2.5, 0.15, 3400);
      this._playNoise(t + 0.065, 0.075, 'bandpass', 2700, 2.2, 0.17, 2100);
      if (score > 0) {
        this._playTone(523.25, 'triangle', t + 0.11, 0.14, 0.2);
        this._playTone(659.25, 'triangle', t + 0.17, 0.18, 0.22);
      } else {
        this._playTone(310, 'triangle', t + 0.11, 0.14, 0.14, 240);
      }
    }

    /** 턴 전환 알림음 */
    sfxTurnChange(isMine) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      if (isMine) {
        this._playTone(587.33, 'sine', t, 0.11, 0.18);
        this._playTone(880.00, 'sine', t + 0.08, 0.22, 0.22);
      } else {
        this._playTone(440.00, 'sine', t, 0.1, 0.11);
        this._playTone(349.23, 'sine', t + 0.08, 0.14, 0.11);
      }
    }

    /** 10초 미만 긴박 타이머 경고음 */
    sfxTickUrgent(secLeft) {
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const f = secLeft <= 3 ? 1120 : 880;
      this._playTone(f, 'square', t, 0.045, 0.12);
      if (secLeft <= 3) this.vibrate(14, 200);
    }

    /** 5종 캐릭터/이모티콘 리액션 사운드 */
    sfxEmote(emoteId) {
      this.vibrate(15, 40);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      switch (emoteId) {
        case 'taunt':
          this._playTone(392, 'triangle', t, 0.09, 0.22, 466);
          this._playTone(523, 'triangle', t + 0.09, 0.11, 0.24, 349);
          this._playTone(440, 'sine', t + 0.2, 0.14, 0.2, 587);
          break;
        case 'sweat':
          this._playTone(620, 'sine', t, 0.1, 0.18, 520);
          this._playTone(540, 'sine', t + 0.1, 0.1, 0.18, 430);
          this._playTone(460, 'sine', t + 0.2, 0.16, 0.16, 330);
          break;
        case 'clap':
          for (let i = 0; i < 3; i++) {
            this._playNoise(t + i * 0.11, 0.055, 'bandpass', 1550 + i * 160, 1.5, 0.32);
          }
          break;
        case 'gasp':
          this._playTone(740, 'sawtooth', t, 0.12, 0.15, 290);
          this._playTone(523, 'sawtooth', t + 0.05, 0.18, 0.14, 185);
          break;
        case 'cheer':
          [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
            this._playTone(freq, 'triangle', t + i * 0.065, 0.18, 0.22);
          });
          break;
        default:
          this._playTone(660, 'sine', t, 0.1, 0.16);
      }
    }

    /** 상단 63점 보너스 달성음 */
    sfxBonus() {
      this.vibrate([30, 30, 50, 30, 80], 0);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        this._playTone(f, 'triangle', t + i * 0.07, 0.28, 0.24);
      });
    }

    /** 특수 족보(포카드/풀하우스/스트레이트) 달성 이펙트 사운드 */
    sfxCombo(comboId) {
      if (comboId === 'yacht') {
        this.sfxYachtGrand();
        return;
      }
      this.vibrate([25, 25, 45, 25, 65], 0);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const scales = {
        fourKind:      [440, 554.37, 659.25, 880],
        fullHouse:     [392, 493.88, 587.33, 783.99, 987.77],
        sStraight:     [523.25, 587.33, 659.25, 783.99],
        lStraight:     [523.25, 587.33, 659.25, 698.46, 783.99, 1046.5],
        smallStraight: [523.25, 587.33, 659.25, 783.99],
        largeStraight: [523.25, 587.33, 659.25, 698.46, 783.99, 1046.5]
      };
      const notes = scales[comboId] || [523.25, 659.25, 783.99];
      notes.forEach((f, idx) => {
        this._playTone(f, 'triangle', t + idx * 0.065, 0.26, 0.24);
        this._playTone(f * 2, 'sine', t + idx * 0.065, 0.16, 0.09);
      });
    }

    /** 🎉 YACHT(50점) 초화려 요란법적 대형 팡파레 + 드럼롤 + 심벌 + 폭죽! */
    sfxYachtGrand() {
      this.vibrate([60, 35, 80, 35, 110, 45, 150, 50, 220, 60, 260], 0);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;

      // 1) 스네어 드럼 롤 크레센도
      for (let i = 0; i < 12; i++) {
        const dt = i * 0.036;
        const amp = 0.08 + (i / 12) * 0.28;
        this._playNoise(t + dt, 0.032, 'bandpass', 1800 + i * 90, 1.3, amp);
        this._playTone(170 + i * 5, 'triangle', t + dt, 0.03, amp * 0.45, 110);
      }

      // 2) 초대형 심벌 크래시
      this._playNoise(t + 0.44, 1.25, 'highpass', 3800, 0.7, 0.42);

      // 3) 장엄한 브라스 팡파레
      const fanfare = [
        { dt: 0.44, dur: 0.16, notes: [523.25, 659.25, 783.99] },
        { dt: 0.60, dur: 0.16, notes: [523.25, 659.25, 783.99] },
        { dt: 0.76, dur: 0.16, notes: [523.25, 659.25, 783.99] },
        { dt: 0.94, dur: 0.44, notes: [659.25, 783.99, 1046.50] },
        { dt: 1.40, dur: 0.20, notes: [587.33, 783.99, 987.77] },
        { dt: 1.62, dur: 0.92, notes: [523.25, 659.25, 783.99, 1046.50, 1318.51] }
      ];
      fanfare.forEach(chord => {
        chord.notes.forEach(freq => {
          [-4, 4].forEach(detune => {
            const osc = this.ctx.createOscillator();
            const lp = this.ctx.createBiquadFilter();
            const g = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, t + chord.dt);
            osc.detune.value = detune;
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(900, t + chord.dt);
            lp.frequency.exponentialRampToValueAtTime(3600, t + chord.dt + 0.08);
            lp.frequency.exponentialRampToValueAtTime(1650, t + chord.dt + chord.dur);
            g.gain.setValueAtTime(0.001, t + chord.dt);
            g.gain.linearRampToValueAtTime(0.12, t + chord.dt + 0.025);
            g.gain.setValueAtTime(0.10, t + chord.dt + chord.dur * 0.75);
            g.gain.exponentialRampToValueAtTime(0.001, t + chord.dt + chord.dur);
            osc.connect(lp); lp.connect(g); g.connect(this.sfxGain);
            osc.start(t + chord.dt); osc.stop(t + chord.dt + chord.dur + 0.03);
          });
        });
      });

      // 4) 폭죽 5연발 붐 + 파직파직 크래클
      [0.52, 0.96, 1.38, 1.72, 2.08].forEach((dt, idx) => {
        this._playTone(135 - idx * 8, 'sine', t + dt, 0.24, 0.36, 42);
        this._playNoise(t + dt, 0.22, 'lowpass', 950, 0.8, 0.36);
        for (let k = 0; k < 6; k++) {
          const ct = t + dt + 0.05 + k * 0.035 + Math.random() * 0.03;
          this._playNoise(ct, 0.025, 'highpass', 3200 + Math.random() * 2200, 1.8, 0.2);
        }
      });

      // 5) 반짝이는 글로켄슈필 글리산도
      [1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093].forEach((f, i) => {
        this._playTone(f, 'sine', t + 1.65 + i * 0.075, 0.45, 0.17);
      });
    }

    /** 게임 종료 승/패/무 사운드 */
    sfxGameEnd(result) {
      if (result === 'win') {
        this.vibrate([40, 30, 60, 30, 120], 0);
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this._playTone(f, 'triangle', t + i * 0.1, 0.36, 0.24);
          this._playTone(f * 1.5, 'sine', t + i * 0.1, 0.22, 0.1);
        });
      } else if (result === 'lose') {
        this.vibrate([80, 60, 120], 0);
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        [392, 369.99, 349.23, 311.13].forEach((f, i) => {
          this._playTone(f, 'triangle', t + i * 0.16, 0.28, 0.18);
        });
      } else {
        this.vibrate(40, 0);
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        [440, 523.25, 440].forEach((f, i) => {
          this._playTone(f, 'sine', t + i * 0.12, 0.24, 0.16);
        });
      }
    }
  }

  global.HeungtdiceAudio = new HeungtdiceAudioManager();
})(typeof window !== 'undefined' ? window : globalThis);

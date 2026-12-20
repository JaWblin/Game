/* ==========================================================================
   흥트 다이스 (Heungt Dice) - Web Audio API 사운드 & 모바일 햅틱 엔진
   - 라운지 재즈풍 BGM (볼륨/음소거 지원)
   - 컵 흔들기(달그락) + 투척 + 주사위↔주사위/펠트/테두리 실시간 충돌음
   - 이모티콘 5종 캐릭터 리액션 사운드, 턴 알림, 연필 기입음, 10초 경고음
   - 족보 팡파레 + 요트(YACHT 50점) 초화려 브라스·드럼롤·폭죽 사운드 + 진동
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

      // 충돌·흔들기 사운드 과밀 방지 쓰로틀 타임스탬프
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
        this.masterGain.gain.value = this.muted ? 0 : 0.85;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 1.0;
        this.sfxGain.connect(this.masterGain);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.bgmEnabled ? 0.22 : 0;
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
      const len = Math.floor(sr * 1.5);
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
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.03);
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
        this.bgmGain.gain.setTargetAtTime(this.bgmEnabled ? 0.22 : 0, this.ctx.currentTime, 0.08);
      }
      if (this.bgmEnabled && !this.muted && this.ctx) this.startBgm();
      else this.stopBgm();
      return this.bgmEnabled;
    }

    toggleBgm() {
      return this.setBgmEnabled(!this.bgmEnabled);
    }

    // =========================================================================
    // 라운지 재즈풍 배경음 (BGM) — 부드러운 워킹 베이스 + 로즈 코드 + 브러시
    // =========================================================================
    startBgm() {
      if (this.bgmTimer || !this.ctx || this.muted || !this.bgmEnabled) return;
      // 4마디(16스텝) 스윙 재즈 루프 (Dm9 - G13 - Cmaj9 - A7b9)
      const bassNotes = [
        146.83, 174.61, 220.00, 196.00,
        196.00, 246.94, 293.66, 220.00,
        130.81, 164.81, 196.00, 246.94,
        220.00, 196.00, 164.81, 155.56
      ];
      const chords = {
        0: [293.66, 349.23, 440.00, 523.25],
        4: [246.94, 329.63, 349.23, 440.00],
        8: [261.63, 329.63, 392.00, 493.88],
        12: [220.00, 277.18, 329.63, 392.00]
      };

      const tick = () => {
        if (!this.ctx || this.muted || !this.bgmEnabled) {
          this.stopBgm();
          return;
        }
        if (this.ctx.state !== 'running') return;
        const now = this.ctx.currentTime;
        const step = this.bgmStep % 16;
        this.bgmStep++;

        // 1) 워킹 베이스 (어쿠스틱 우드베이스 느낌)
        const f = bassNotes[step];
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        const lp = this.ctx.createBiquadFilter();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(420, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.24, now + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
        osc.connect(lp);
        lp.connect(g);
        g.connect(this.bgmGain);
        osc.start(now);
        osc.stop(now + 0.46);

        // 2) 부드러운 로즈 일렉트릭 피아노 코드 (4박마다)
        if (chords[step]) {
          chords[step].forEach((cf, idx) => {
            const cOsc = this.ctx.createOscillator();
            const cGain = this.ctx.createGain();
            cOsc.type = 'sine';
            cOsc.frequency.setValueAtTime(cf, now + idx * 0.015);
            cGain.gain.setValueAtTime(0.001, now + idx * 0.015);
            cGain.gain.linearRampToValueAtTime(0.075, now + idx * 0.015 + 0.04);
            cGain.gain.exponentialRampToValueAtTime(0.001, now + 1.55);
            cOsc.connect(cGain);
            cGain.connect(this.bgmGain);
            cOsc.start(now + idx * 0.015);
            cOsc.stop(now + 1.6);
          });
        }

        // 3) 브러시 하이햇 (스윙 느낌)
        if (this.noiseBuffer && (step % 2 === 0 || step % 4 === 3)) {
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 6500;
          const hg = this.ctx.createGain();
          const amp = step % 2 === 0 ? 0.045 : 0.025;
          hg.gain.setValueAtTime(amp, now);
          hg.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
          src.connect(hp);
          hp.connect(hg);
          hg.connect(this.bgmGain);
          src.start(now);
          src.stop(now + 0.1);
        }
      };

      this.bgmTimer = setInterval(tick, 480);
    }

    stopBgm() {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }

    // =========================================================================
    // 핵심 물리/손맛 사운드 + 햅틱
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
      g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, duration * 0.25));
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
      g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.008, duration * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.sfxGain);
      src.start(startTime);
      src.stop(startTime + duration + 0.02);
    }

    /** 가죽 컵 안에서 주사위가 달그락거리는 소리 + 약한 햅틱 진동 */
    sfxCupRattle(intensity) {
      const nowMs = performance.now();
      if (nowMs - this._lastRattle < 62) return;
      this._lastRattle = nowMs;

      const power = Math.max(0.18, Math.min(1.0, intensity || 0.5));
      this.vibrate(Math.round(8 + power * 11), 60);

      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const count = power > 0.65 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const dt = i * (0.018 + Math.random() * 0.022);
        // 가죽 컵 내부 공명음
        const leatherF = 240 + Math.random() * 140;
        this._playTone(leatherF, 'triangle', t + dt, 0.048, 0.14 * power, leatherF * 0.62);
        // 컵 안쪽 아이보리 주사위 달그락 클릭
        const clackF = 1650 + Math.random() * 950;
        this._playTone(clackF, 'sine', t + dt + 0.003, 0.024, 0.11 * power, clackF * 0.78);
        this._playNoise(t + dt, 0.028, 'bandpass', 1200 + Math.random() * 700, 2.2, 0.12 * power);
      }
    }

    /** 컵에서 주사위를 던질 때의 묵직한 투척음 + 강한 햅틱 진동 */
    sfxCupThrow(power) {
      const p = Math.max(0.3, Math.min(1.0, power || 0.7));
      this.vibrate([24, 18, Math.round(30 + p * 26)], 0);

      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      // 1) 손목 스냅 바람 가르는 스우시
      this._playNoise(t, 0.16, 'bandpass', 420 + p * 380, 1.4, 0.28 * p, 1450);
      // 2) 가죽 컵 묵직한 튕김음
      this._playTone(175 + p * 45, 'triangle', t + 0.01, 0.11, 0.26 * p, 72);
      // 3) 주사위들이 컵 입구를 빠져나가며 스치는 연속 클릭
      for (let i = 0; i < 4; i++) {
        const dt = 0.025 + i * 0.024 + Math.random() * 0.01;
        this._playTone(1900 + Math.random() * 1100, 'sine', t + dt, 0.022, 0.09 * p, 1200);
      }
    }

    /** 주사위 ↔ 주사위 충돌음 (아이보리 특유의 경쾌한 딸깍!) */
    sfxDiceHitDice(speed) {
      const nowMs = performance.now();
      if (nowMs - this._lastDiceHit < 26) return;
      const norm = Math.max(0, Math.min(1, (speed - 0.5) / 9.5));
      if (norm < 0.05) return;
      this._lastDiceHit = nowMs;

      if (norm > 0.25) {
        this.vibrate(Math.max(8, Math.round(norm * 20)), 34);
      }
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const f1 = 2150 + Math.random() * 480;
      const f2 = 3650 + Math.random() * 750;
      this._playTone(f1, 'sine', t, 0.032, 0.26 * norm, f1 * 0.85);
      this._playTone(f2, 'triangle', t, 0.02, 0.18 * norm, f2 * 0.72);
      this._playNoise(t, 0.014, 'highpass', 2400, 1.8, 0.15 * norm);
    }

    /** 주사위 ↔ 레드 벨벳 펠트 바닥 충돌음 (부드럽고 고급스러운 툭) */
    sfxDiceHitFelt(speed) {
      const nowMs = performance.now();
      if (nowMs - this._lastFeltHit < 30) return;
      const norm = Math.max(0, Math.min(1, (speed - 0.45) / 10.5));
      if (norm < 0.05) return;
      this._lastFeltHit = nowMs;

      if (norm > 0.22) {
        this.vibrate(Math.max(6, Math.round(norm * 16)), 38);
      }
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const baseF = 165 + Math.random() * 45;
      this._playTone(baseF, 'triangle', t, 0.065, 0.28 * norm, 68);
      this._playNoise(t, 0.042, 'lowpass', 720 + norm * 450, 0.9, 0.22 * norm);
    }

    /** 주사위 ↔ 트레이 벽(골드 프레임 + 쿠션) 충돌음 */
    sfxDiceHitWall(speed) {
      const nowMs = performance.now();
      if (nowMs - this._lastWallHit < 30) return;
      const norm = Math.max(0, Math.min(1, (speed - 0.5) / 9.5));
      if (norm < 0.05) return;
      this._lastWallHit = nowMs;

      if (norm > 0.2) {
        this.vibrate(Math.max(9, Math.round(norm * 22)), 36);
      }
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const wallF = 440 + Math.random() * 110;
      this._playTone(wallF, 'triangle', t, 0.058, 0.25 * norm, 180);
      this._playTone(wallF * 2.1, 'sine', t, 0.025, 0.09 * norm, wallF * 1.4);
      this._playNoise(t, 0.026, 'bandpass', 950, 1.5, 0.16 * norm);
    }

    /** 약한 던지기(꼼수 방지) 되돌림음 */
    sfxWeakThrow() {
      this.vibrate([18, 25, 18], 0);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      this._playTone(230, 'triangle', t, 0.11, 0.2, 140);
      this._playTone(170, 'triangle', t + 0.09, 0.12, 0.16, 115);
    }

    /** 주사위 HOLD 올리기/내리기 */
    sfxHold(isHolding) {
      this.vibrate(10, 20);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      if (isHolding) {
        this._playTone(540, 'sine', t, 0.07, 0.18, 860);
        this._playTone(880, 'triangle', t + 0.03, 0.06, 0.12, 1080);
      } else {
        this._playTone(680, 'sine', t, 0.065, 0.15, 420);
      }
    }

    /** 종이 점수표 연필 기입음 */
    sfxPencilWrite(score) {
      this.vibrate(score > 0 ? [15, 20, 22] : 16, 0);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      // 사각사각 연필 소리 2획
      this._playNoise(t, 0.055, 'bandpass', 2400, 2.5, 0.14, 3400);
      this._playNoise(t + 0.065, 0.075, 'bandpass', 2700, 2.2, 0.16, 2100);
      if (score > 0) {
        this._playTone(523.25, 'triangle', t + 0.11, 0.14, 0.18);
        this._playTone(659.25, 'triangle', t + 0.17, 0.18, 0.20);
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
      if (secLeft <= 3) {
        this.vibrate(14, 200);
      }
    }

    /** 5종 캐릭터/이모티콘 리액션 사운드 */
    sfxEmote(emoteId) {
      this.vibrate(15, 40);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      switch (emoteId) {
        case 'taunt': // 😏 약올리기 능청 슬라이드
          this._playTone(392, 'triangle', t, 0.09, 0.22, 466);
          this._playTone(523, 'triangle', t + 0.09, 0.11, 0.24, 349);
          this._playTone(440, 'sine', t + 0.2, 0.14, 0.2, 587);
          break;
        case 'sweat': // 😅 당황 땀 삐질
          this._playTone(620, 'sine', t, 0.1, 0.18, 520);
          this._playTone(540, 'sine', t + 0.1, 0.1, 0.18, 430);
          this._playTone(460, 'sine', t + 0.2, 0.16, 0.16, 330);
          break;
        case 'clap': // 👏 박수 3연타
          for (let i = 0; i < 3; i++) {
            this._playNoise(t + i * 0.11, 0.055, 'bandpass', 1550 + i * 160, 1.5, 0.3);
          }
          break;
        case 'gasp': // 😱 헉! 쇼크
          this._playTone(740, 'sawtooth', t, 0.12, 0.15, 290);
          this._playTone(523, 'sawtooth', t + 0.05, 0.18, 0.14, 185);
          break;
        case 'cheer': // 🥳 환호 파티 나팔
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
      // 길고 화려한 축하 햅틱 패턴
      this.vibrate([60, 35, 80, 35, 110, 45, 150, 50, 220, 60, 260], 0);
      if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;

      // 1) 0.0s ~ 0.45s: 스네어 드럼 롤 크레센도!
      for (let i = 0; i < 12; i++) {
        const dt = i * 0.036;
        const amp = 0.08 + (i / 12) * 0.26;
        this._playNoise(t + dt, 0.032, 'bandpass', 1800 + i * 90, 1.3, amp);
        this._playTone(170 + i * 5, 'triangle', t + dt, 0.03, amp * 0.45, 110);
      }

      // 2) 0.44s: 초대형 심벌 크래시!
      this._playNoise(t + 0.44, 1.25, 'highpass', 3800, 0.7, 0.38);

      // 3) 0.44s ~ 2.1s: 장엄하고 요란한 브라스 팡파레 (다성부 금관)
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
          // 디튠 듀얼 톱니파 브라스 + 로우패스 스윕
          [-4, 4].forEach(detune => {
            const osc = this.ctx.createOscillator();
            const lp = this.ctx.createBiquadFilter();
            const g = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, t + chord.dt);
            osc.detune.value = detune;
            lp.type = 'lowpass';
            lp.frequency.setValueAtTime(900, t + chord.dt);
            lp.frequency.exponentialRampToValueAtTime(3400, t + chord.dt + 0.08);
            lp.frequency.exponentialRampToValueAtTime(1600, t + chord.dt + chord.dur);
            g.gain.setValueAtTime(0.001, t + chord.dt);
            g.gain.linearRampToValueAtTime(0.11, t + chord.dt + 0.025);
            g.gain.setValueAtTime(0.095, t + chord.dt + chord.dur * 0.75);
            g.gain.exponentialRampToValueAtTime(0.001, t + chord.dt + chord.dur);
            osc.connect(lp);
            lp.connect(g);
            g.connect(this.sfxGain);
            osc.start(t + chord.dt);
            osc.stop(t + chord.dt + chord.dur + 0.03);
          });
        });
      });

      // 4) 0.55s ~ 2.5s: 팡! 팡! 폭죽 터지는 소리 + 파직파직 불꽃놀이 5연발
      [0.52, 0.96, 1.38, 1.72, 2.08].forEach((dt, idx) => {
        // 폭죽 발사 훅~ 붐!
        this._playTone(135 - idx * 8, 'sine', t + dt, 0.24, 0.34, 42);
        this._playNoise(t + dt, 0.22, 'lowpass', 950, 0.8, 0.34);
        // 불꽃 파직파직 크래클
        for (let k = 0; k < 6; k++) {
          const ct = t + dt + 0.05 + k * 0.035 + Math.random() * 0.03;
          this._playNoise(ct, 0.025, 'highpass', 3200 + Math.random() * 2200, 1.8, 0.18);
        }
      });

      // 5) 1.65s ~ 2.5s: 반짝반짝 글로켄슈필/벨 글리산도
      [1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093].forEach((f, i) => {
        this._playTone(f, 'sine', t + 1.65 + i * 0.075, 0.45, 0.16);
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

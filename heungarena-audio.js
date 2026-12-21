/* ==========================================================================
   흥 아레나 (HEUNG ARENA) - SoundManager (Web Audio API 판타지 합성 + 햅틱)
   - 외부 파일 없이 즉시 재생되는 판타지 효과음 & 은은한 루프 BGM
   - registerAudioFile(name, url)로 추후 .mp3 / .wav 손쉽게 교체 가능
   - BGM/SFX 개별 볼륨·음소거 & 모바일 진동 ON/OFF 지원
   ========================================================================== */
(function (global) {
  'use strict';

  class SoundManager {
    constructor() {
      this.ctx = null;
      this.bgmMuted = false;
      this.sfxMuted = false;
      this.bgmVolume = 0.28;
      this.sfxVolume = 0.72;
      this.vibrateEnabled = true;
      this.bgmTimer = null;
      this.bgmStep = 0;
      this.customFiles = {}; // 추후 mp3/wav 교체 등록 맵
      this._loadPrefs();
    }

    _loadPrefs() {
      try {
        const raw = localStorage.getItem('heungarena_sound_prefs');
        if (!raw) return;
        const p = JSON.parse(raw);
        if (typeof p.bgmMuted === 'boolean') this.bgmMuted = p.bgmMuted;
        if (typeof p.sfxMuted === 'boolean') this.sfxMuted = p.sfxMuted;
        if (typeof p.bgmVolume === 'number') this.bgmVolume = p.bgmVolume;
        if (typeof p.sfxVolume === 'number') this.sfxVolume = p.sfxVolume;
        if (typeof p.vibrateEnabled === 'boolean') this.vibrateEnabled = p.vibrateEnabled;
      } catch (_) {}
    }

    _savePrefs() {
      try {
        localStorage.setItem('heungarena_sound_prefs', JSON.stringify({
          bgmMuted: this.bgmMuted,
          sfxMuted: this.sfxMuted,
          bgmVolume: this.bgmVolume,
          sfxVolume: this.sfxVolume,
          vibrateEnabled: this.vibrateEnabled
        }));
      } catch (_) {}
    }

    registerAudioFile(name, url) {
      this.customFiles[name] = url;
    }

    unlock() {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.bgmMuted && !this.bgmTimer) {
        this.startBgm();
      }
    }

    vibrate(pattern) {
      if (!this.vibrateEnabled) return;
      if (navigator && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(pattern); } catch (_) {}
      }
    }

    _playTone(freq, dur, type, gainVal, delaySec, slideTo) {
      if (!this.ctx || this.sfxMuted) return;
      const now = this.ctx.currentTime + (delaySec || 0);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);

      const peak = Math.max(0.001, (gainVal || 0.16) * this.sfxVolume);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    }

    _tryCustom(name) {
      if (!this.customFiles[name] || this.sfxMuted) return false;
      try {
        const a = new Audio(this.customFiles[name]);
        a.volume = this.sfxVolume;
        a.play().catch(() => {});
        return true;
      } catch (_) {
        return false;
      }
    }

    // ---- 판타지 효과음 ----
    playCorePick(stepIdx) {
      if (this._tryCustom('core')) return;
      const notes = [659.25, 783.99, 987.77, 1174.66];
      const f = notes[(stepIdx || 0) % notes.length];
      this._playTone(f, 0.18, 'sine', 0.22, 0);
      this._playTone(f * 2, 0.12, 'triangle', 0.09, 0.02);
      this.vibrate(14);
    }

    playCardCraft() {
      if (this._tryCustom('craft')) return;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this._playTone(f, 0.24, 'triangle', 0.20, i * 0.055);
      });
      this.vibrate([22, 30, 35]);
    }

    playReserve() {
      if (this._tryCustom('reserve')) return;
      this._playTone(440, 0.16, 'sine', 0.18, 0, 587.33);
      this._playTone(880, 0.14, 'triangle', 0.11, 0.06);
      this.vibrate(18);
    }

    playPrivilege() {
      if (this._tryCustom('privilege')) return;
      this._playTone(740, 0.18, 'sine', 0.18, 0);
      this._playTone(987.77, 0.28, 'sine', 0.18, 0.08);
      this.vibrate([15, 25, 15]);
    }

    playRefill() {
      if (this._tryCustom('refill')) return;
      [392, 440, 523.25, 587.33, 659.25, 783.99].forEach((f, i) => {
        this._playTone(f, 0.14, 'sine', 0.14, i * 0.04);
      });
      this.vibrate([12, 18, 12, 18, 22]);
    }

    playGuardian() {
      if (this._tryCustom('guardian')) return;
      [523.25, 659.25, 783.99, 987.77, 1318.5].forEach((f, i) => {
        this._playTone(f, 0.38, 'triangle', 0.24, i * 0.075);
      });
      this.vibrate([30, 35, 50]);
    }

    playTurnStart() {
      if (this._tryCustom('turn')) return;
      this._playTone(587.33, 0.16, 'sine', 0.14, 0);
      this._playTone(880, 0.22, 'sine', 0.16, 0.07);
      this.vibrate(20);
    }

    playEmote() {
      if (this._tryCustom('emote')) return;
      this._playTone(520, 0.11, 'sine', 0.18, 0, 860);
    }

    playTimerUrgent() {
      if (this._tryCustom('urgent')) return;
      this._playTone(940, 0.09, 'square', 0.09, 0);
    }

    playVictory() {
      if (this._tryCustom('victory')) return;
      const fanfare = [
        [523.25, 0.00, 0.18],
        [659.25, 0.13, 0.18],
        [783.99, 0.26, 0.18],
        [1046.5, 0.40, 0.42],
        [783.99, 0.62, 0.18],
        [1046.5, 0.78, 0.65]
      ];
      fanfare.forEach(([f, d, dur]) => {
        this._playTone(f, dur, 'triangle', 0.26, d);
        this._playTone(f * 0.5, dur, 'sine', 0.16, d);
      });
      this.vibrate([40, 40, 40, 40, 90]);
    }

    // ---- 은은한 공중 결투장 판타지 루프 BGM ----
    startBgm() {
      if (this.bgmTimer || this.bgmMuted) return;
      // 몽환적인 D-도리안/F-리디안 판타지 하프 아르페지오 패턴
      const pattern = [
        293.66, 349.23, 440.00, 523.25, 440.00, 349.23,
        261.63, 329.63, 392.00, 493.88, 392.00, 329.63,
        220.00, 261.63, 329.63, 440.00, 329.63, 261.63,
        246.94, 293.66, 392.00, 440.00, 392.00, 293.66
      ];
      this.bgmTimer = setInterval(() => {
        if (!this.ctx || this.ctx.state !== 'running' || this.bgmMuted || this.bgmVolume <= 0.005) return;
        const freq = pattern[this.bgmStep % pattern.length];
        const isRoot = this.bgmStep % 6 === 0;
        this.bgmStep += 1;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        const vol = (isRoot ? 0.11 : 0.065) * this.bgmVolume;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(vol, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.76);

        if (isRoot) {
          const pad = this.ctx.createOscillator();
          const pg = this.ctx.createGain();
          pad.type = 'triangle';
          pad.frequency.setValueAtTime(freq * 0.5, now);
          pg.gain.setValueAtTime(0.0001, now);
          pg.gain.linearRampToValueAtTime(0.065 * this.bgmVolume, now + 0.25);
          pg.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);
          pad.connect(pg);
          pg.connect(this.ctx.destination);
          pad.start(now);
          pad.stop(now + 1.85);
        }
      }, 420);
    }

    stopBgm() {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }

    setBgmMuted(muted) {
      this.bgmMuted = !!muted;
      if (this.bgmMuted) this.stopBgm();
      else this.startBgm();
      this._savePrefs();
    }

    setSfxMuted(muted) {
      this.sfxMuted = !!muted;
      this._savePrefs();
    }

    setBgmVolume(v) {
      this.bgmVolume = Math.max(0, Math.min(1, Number(v) || 0));
      this._savePrefs();
    }

    setSfxVolume(v) {
      this.sfxVolume = Math.max(0, Math.min(1, Number(v) || 0));
      this._savePrefs();
    }

    setVibrate(on) {
      this.vibrateEnabled = !!on;
      this._savePrefs();
    }
  }

  global.HeungArenaAudio = new SoundManager();
})(window);

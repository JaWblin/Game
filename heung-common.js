/*!
 * heung-common.js — 흥수학 놀이터 & 교실 전 게임 공용 기반 모듈
 * - 공용 닉네임 동기화 (heung_global_nick, 예시: zl존흥진)
 * - 모바일 햅틱 진동 (ON/OFF 영구 저장 + 6종 프리셋)
 * - 전체화면 토글 & 모바일 뷰포트(--app-h) 안정화
 * - 공용 스포트라이트 체험형 튜토리얼 엔진 (SpotlightTutorial)
 */
(function (global) {
  'use strict';

  const NICK_KEY = 'heung_global_nick';
  const VIB_KEY = 'heung_global_vib';
  const LEGACY_NICK_KEYS = [
    'heungstack_nick', 'heungcell_nick', 'heungmok_nick', 'heungbox_nick',
    'heungcode_nick', 'heunglue_nick', 'heungtdice_nick', 'heungarena_nick',
    'heungdoku_nick', 'renzoku_nick', 'apple_nick', 'heungt_nick',
    'factor_nick', 'heungryu_nick', 'heungnogram_nick'
  ];

  const VIB_PATTERNS = {
    tap: 12,
    pop: 18,
    combo: [16, 28, 24],
    warn: [34, 28, 34],
    win: [28, 38, 28, 38, 68],
    ko: [55, 38, 85]
  };

  function cleanNick(raw) {
    return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 12);
  }

  function getNick(fallback) {
    try {
      const saved = cleanNick(localStorage.getItem(NICK_KEY));
      if (saved) return saved;
      // 기존 게임별 저장 닉네임 자동 마이그레이션
      for (let i = 0; i < LEGACY_NICK_KEYS.length; i++) {
        const v = cleanNick(localStorage.getItem(LEGACY_NICK_KEYS[i]));
        if (v) {
          localStorage.setItem(NICK_KEY, v);
          return v;
        }
      }
      // 흥킬러 prefs JSON 마이그레이션
      const kp = localStorage.getItem('heungkiller_prefs_v1');
      if (kp) {
        const parsed = JSON.parse(kp);
        const kn = cleanNick(parsed && parsed.nick);
        if (kn) {
          localStorage.setItem(NICK_KEY, kn);
          return kn;
        }
      }
    } catch (_) {}
    return cleanNick(fallback || '');
  }

  const nickListeners = [];

  function setNick(raw) {
    const nick = cleanNick(raw);
    try {
      if (nick) localStorage.setItem(NICK_KEY, nick);
      else localStorage.removeItem(NICK_KEY);
    } catch (_) {}
    nickListeners.forEach(fn => { try { fn(nick); } catch (_) {} });
    return nick;
  }

  function onNickChange(fn) {
    if (typeof fn === 'function') nickListeners.push(fn);
  }

  function bindNickInput(inputEl, onChange) {
    if (!inputEl) return;
    if (!inputEl.placeholder || /지민/.test(inputEl.placeholder)) {
      inputEl.placeholder = '예) zl존흥진';
    }
    const existing = getNick('');
    if (existing && !cleanNick(inputEl.value)) {
      inputEl.value = existing;
    }
    const handle = () => {
      const v = setNick(inputEl.value);
      if (typeof onChange === 'function') onChange(v);
    };
    inputEl.addEventListener('change', handle);
    inputEl.addEventListener('blur', handle);
    onNickChange((v) => {
      if (document.activeElement !== inputEl && inputEl.value !== v) {
        inputEl.value = v;
      }
    });
  }

  global.addEventListener('storage', (e) => {
    if (e.key === NICK_KEY) {
      const v = cleanNick(e.newValue);
      nickListeners.forEach(fn => { try { fn(v); } catch (_) {} });
    }
  });

  // ===== 모바일 햅틱 진동 =====
  function isVibOn() {
    try {
      const v = localStorage.getItem(VIB_KEY);
      return v === null ? true : v === '1';
    } catch (_) {
      return true;
    }
  }

  function setVibOn(on) {
    try { localStorage.setItem(VIB_KEY, on ? '1' : '0'); } catch (_) {}
    return !!on;
  }

  function toggleVib() {
    const next = !isVibOn();
    setVibOn(next);
    if (next) vibrate('tap');
    return next;
  }

  function vibrate(presetOrMs) {
    if (!isVibOn()) return;
    if (!navigator || typeof navigator.vibrate !== 'function') return;
    const pat = typeof presetOrMs === 'string' ? (VIB_PATTERNS[presetOrMs] || 14) : (presetOrMs || 14);
    try { navigator.vibrate(pat); } catch (_) {}
  }

  // ===== 전체화면 토글 =====
  function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        const el = document.documentElement;
        if (el.requestFullscreen) return el.requestFullscreen().catch(() => {});
      } else if (document.exitFullscreen) {
        return document.exitFullscreen().catch(() => {});
      }
    } catch (_) {}
  }

  // ===== 모바일 뷰포트 높이(--app-h) 동기화 =====
  function initViewport() {
    function sync() {
      const ih = window.innerHeight || 0;
      const dh = (document.documentElement && document.documentElement.clientHeight) || ih;
      const vh = window.visualViewport ? Math.round(window.visualViewport.height) : ih;
      const h = Math.min(ih || dh, dh || ih, vh || ih);
      if (h > 200) document.documentElement.style.setProperty('--app-h', h + 'px');
    }
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', () => setTimeout(sync, 120));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', sync);
  }

  // ===== 공용 스포트라이트 튜토리얼 엔진 =====
  let spotStyleInjected = false;
  function ensureSpotlightStyles() {
    if (spotStyleInjected || !document.head) return;
    spotStyleInjected = true;
    const st = document.createElement('style');
    st.id = 'heung-spotlight-styles';
    st.textContent = [
      '.hc-spot-root{position:fixed;inset:0;z-index:9800;pointer-events:none;font-family:inherit;}',
      '.hc-spot-backdrop{position:fixed;inset:0;background:rgba(4,9,22,0.72);pointer-events:auto;transition:opacity .2s ease;}',
      '.hc-spot-hole{position:fixed;border-radius:14px;box-shadow:0 0 0 9999px rgba(4,9,22,0.74),0 0 0 3px #38bdf8,0 0 24px rgba(56,189,248,0.65);pointer-events:none;transition:all .22s cubic-bezier(.22,1,.36,1);z-index:9802;}',
      '.hc-spot-card{position:fixed;z-index:9805;width:min(340px,calc(100vw - 24px));background:linear-gradient(160deg,#13213c,#0b1326);border:2px solid #38bdf8;border-radius:16px;padding:14px 16px;color:#f1f5f9;box-shadow:0 18px 42px rgba(0,0,0,0.55);pointer-events:auto;}',
      '.hc-spot-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;}',
      '.hc-spot-badge{font-size:0.72rem;font-weight:900;background:rgba(56,189,248,0.2);color:#7dd3fc;border:1px solid rgba(56,189,248,0.45);padding:2px 9px;border-radius:999px;}',
      '.hc-spot-skip{border:none;background:transparent;color:#94a3b8;font-size:0.76rem;font-weight:800;cursor:pointer;padding:2px 6px;font-family:inherit;}',
      '.hc-spot-skip:hover{color:#f8fafc;}',
      '.hc-spot-title{margin:0 0 5px;font-size:1rem;font-weight:900;color:#ffffff;}',
      '.hc-spot-body{margin:0 0 12px;font-size:0.83rem;line-height:1.5;color:#cbd5e1;word-break:keep-all;}',
      '.hc-spot-actions{display:flex;justify-content:flex-end;gap:8px;}',
      '.hc-spot-btn{border:none;border-radius:10px;padding:8px 14px;font-size:0.82rem;font-weight:900;cursor:pointer;font-family:inherit;}',
      '.hc-spot-btn.primary{background:linear-gradient(135deg,#0284c7,#2563eb);color:#ffffff;}',
      '.hc-spot-btn.sub{background:#1e293b;color:#cbd5e1;border:1px solid #334155;}'
    ].join('');
    document.head.appendChild(st);
  }

  function createSpotlight(steps, opts) {
    ensureSpotlightStyles();
    const options = opts || {};
    let idx = 0;
    let root = null;
    let hole = null;
    let backdrop = null;
    let card = null;
    let active = false;

    function resolveTarget(t) {
      if (!t) return null;
      if (typeof t === 'function') return t();
      if (typeof t === 'string') return document.querySelector(t);
      return t;
    }

    function position() {
      if (!active || !steps[idx]) return;
      const step = steps[idx];
      const target = resolveTarget(step.target);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (target) {
        const r = target.getBoundingClientRect();
        const pad = step.pad != null ? step.pad : 6;
        backdrop.style.display = 'none';
        hole.style.display = 'block';
        hole.style.left = Math.max(2, r.left - pad) + 'px';
        hole.style.top = Math.max(2, r.top - pad) + 'px';
        hole.style.width = Math.max(24, r.width + pad * 2) + 'px';
        hole.style.height = Math.max(24, r.height + pad * 2) + 'px';
        // 카드 위치: 대상 아래 또는 위 자동 선택
        const cardH = card.offsetHeight || 165;
        const cardW = card.offsetWidth || 320;
        let top = r.bottom + pad + 12;
        if (top + cardH > vh - 12) top = Math.max(12, r.top - pad - cardH - 12);
        let left = Math.min(vw - cardW - 12, Math.max(12, r.left + r.width / 2 - cardW / 2));
        card.style.left = left + 'px';
        card.style.top = top + 'px';
      } else {
        hole.style.display = 'none';
        backdrop.style.display = 'block';
        const cardH = card.offsetHeight || 165;
        const cardW = card.offsetWidth || 320;
        card.style.left = Math.max(12, (vw - cardW) / 2) + 'px';
        card.style.top = Math.max(12, (vh - cardH) / 2) + 'px';
      }
    }

    function renderStep() {
      const step = steps[idx];
      if (!step) { close(true); return; }
      if (typeof step.onEnter === 'function') step.onEnter();
      const isLast = idx === steps.length - 1;
      card.innerHTML =
        '<div class="hc-spot-top">' +
          '<span class="hc-spot-badge">튜토리얼 ' + (idx + 1) + ' / ' + steps.length + '</span>' +
          '<button type="button" class="hc-spot-skip">건너뛰기 ✕</button>' +
        '</div>' +
        '<h3 class="hc-spot-title">' + (step.title || '') + '</h3>' +
        '<p class="hc-spot-body">' + (step.body || '') + '</p>' +
        '<div class="hc-spot-actions">' +
          (idx > 0 ? '<button type="button" class="hc-spot-btn sub" data-act="prev">이전</button>' : '') +
          (step.waitForAction
            ? '<span style="font-size:0.76rem;color:#7dd3fc;font-weight:800;align-self:center;">👆 강조된 곳을 직접 눌러보세요!</span>'
            : '<button type="button" class="hc-spot-btn primary" data-act="next">' + (isLast ? '완료!' : '다음 →') + '</button>') +
        '</div>';

      card.querySelector('.hc-spot-skip').onclick = () => close(false);
      const prevBtn = card.querySelector('[data-act="prev"]');
      if (prevBtn) prevBtn.onclick = () => { idx = Math.max(0, idx - 1); renderStep(); };
      const nextBtn = card.querySelector('[data-act="next"]');
      if (nextBtn) nextBtn.onclick = () => next();

      // waitForAction인 경우 backdrop 클릭을 막지 않고 대상만 조작 가능하게
      root.style.pointerEvents = step.waitForAction ? 'none' : 'auto';
      requestAnimationFrame(position);
    }

    function next() {
      if (!active) return;
      if (idx + 1 >= steps.length) { close(true); return; }
      idx++;
      renderStep();
    }

    function close(completed) {
      if (!active) return;
      active = false;
      window.removeEventListener('resize', position);
      if (root && root.parentNode) root.parentNode.removeChild(root);
      root = null;
      if (typeof options.onClose === 'function') options.onClose(!!completed);
    }

    function start(startIdx) {
      if (active) close(false);
      active = true;
      idx = startIdx || 0;
      root = document.createElement('div');
      root.className = 'hc-spot-root';
      backdrop = document.createElement('div');
      backdrop.className = 'hc-spot-backdrop';
      hole = document.createElement('div');
      hole.className = 'hc-spot-hole';
      card = document.createElement('div');
      card.className = 'hc-spot-card';
      root.appendChild(backdrop);
      root.appendChild(hole);
      root.appendChild(card);
      document.body.appendChild(root);
      window.addEventListener('resize', position);
      renderStep();
    }

    return { start, next, close, isActive: () => active, getIndex: () => idx };
  }

  global.HeungCommon = {
    NICK_KEY,
    VIB_KEY,
    getNick,
    setNick,
    onNickChange,
    bindNickInput,
    isVibOn,
    setVibOn,
    toggleVib,
    vibrate,
    toggleFullscreen,
    initViewport,
    createSpotlight
  };
})(window);

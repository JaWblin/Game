/*!
 * heung-emotes.js — 흥수학 놀이터 전 대전 게임 공용 9종 스티커 감정표현 모듈
 * - heungarena-art-emotes.js의 투명 누끼 9종 스티커를 자동 지연 로드해 재사용 (중복 용량 0KB)
 * - 3×3 피커 팝업 + 5초 도배 방지 쿨타임 + 말풍선 팝업 애니메이션 + AI 봇 리액션 헬퍼
 */
(function (global) {
  'use strict';

  const EMOTE_META = [
    { idx: 0, label: '안녕!',   fallback: '👋' },
    { idx: 1, label: '최고!',   fallback: '👍' },
    { idx: 2, label: '엉엉ㅠㅠ', fallback: '😭' },
    { idx: 3, label: '?',      fallback: '❓' },
    { idx: 4, label: '쒸익!',   fallback: '😤' },
    { idx: 5, label: '포항항!', fallback: '😆' },
    { idx: 6, label: 'ㅋ',     fallback: '😏' },
    { idx: 7, label: '하트♡',  fallback: '💖' },
    { idx: 8, label: '신나!',   fallback: '🎉' }
  ];

  const MOOD_POOLS = {
    greet: [0, 7],
    good:  [1, 7, 8],
    taunt: [5, 6],
    bad:   [2, 3, 4],
    any:   [0, 1, 2, 3, 4, 5, 6, 7, 8]
  };

  let artPromise = null;
  let stylesInjected = false;

  function ensureStyles() {
    if (stylesInjected || !document.head) return;
    stylesInjected = true;
    const st = document.createElement('style');
    st.id = 'heung-emotes-styles';
    st.textContent = [
      '.he-picker{position:fixed;z-index:9600;background:rgba(11,19,38,0.96);border:2px solid #38bdf8;border-radius:16px;padding:8px;box-shadow:0 16px 38px rgba(0,0,0,0.6);backdrop-filter:blur(8px);display:grid;grid-template-columns:repeat(3,64px);gap:6px;animation:hePopIn .16s cubic-bezier(.22,1,.36,1);}',
      '.he-picker.hidden{display:none !important;}',
      '.he-item{border:1.5px solid rgba(148,163,184,0.25);background:rgba(30,41,59,0.75);border-radius:12px;padding:4px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;transition:transform .12s ease,border-color .12s ease,background .12s ease;}',
      '.he-item:hover{transform:scale(1.07);border-color:#fde047;background:rgba(56,189,248,0.18);}',
      '.he-item:active{transform:scale(0.95);}',
      '.he-item img{width:48px;height:48px;object-fit:contain;display:block;pointer-events:none;}',
      '.he-item .he-fb{font-size:1.65rem;line-height:48px;}',
      '.he-item span{font-size:0.62rem;font-weight:900;color:#e2e8f0;line-height:1;}',
      '.he-cd-bar{grid-column:1/-1;text-align:center;font-size:0.72rem;font-weight:900;color:#fde047;padding:2px 0;}',
      '.he-bubble{position:fixed;z-index:9550;pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:2px;background:rgba(15,23,42,0.92);border:2px solid #fde047;border-radius:18px;padding:6px 10px 7px;box-shadow:0 12px 30px rgba(0,0,0,0.52);animation:heBubblePop .24s cubic-bezier(.18,1.25,.32,1);transition:opacity .28s ease,transform .28s ease;}',
      '.he-bubble.fade-out{opacity:0;transform:translateY(-10px) scale(0.9);}',
      '.he-bubble img{width:76px;height:76px;object-fit:contain;display:block;}',
      '.he-bubble .he-bfb{font-size:2.6rem;line-height:72px;}',
      '.he-bubble .he-sender{font-size:0.7rem;font-weight:900;color:#fde047;white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis;}',
      '@keyframes hePopIn{from{opacity:0;transform:scale(0.86);}to{opacity:1;transform:scale(1);}}',
      '@keyframes heBubblePop{0%{opacity:0;transform:scale(0.45) translateY(14px);}70%{opacity:1;transform:scale(1.06) translateY(-2px);}100%{opacity:1;transform:scale(1) translateY(0);}}'
    ].join('');
    document.head.appendChild(st);
  }

  function getArtList() {
    return (global.HEUNGARENA_ART && Array.isArray(global.HEUNGARENA_ART.emotes))
      ? global.HEUNGARENA_ART.emotes
      : null;
  }

  function ensureArt(srcPath) {
    if (getArtList()) return Promise.resolve(getArtList());
    if (artPromise) return artPromise;
    artPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = srcPath || './heungarena-art-emotes.js';
      s.async = true;
      s.onload = () => resolve(getArtList());
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    return artPromise;
  }

  function showBubble(opts) {
    ensureStyles();
    const o = opts || {};
    const idx = Math.max(0, Math.min(EMOTE_META.length - 1, Number(o.emoteIdx) || 0));
    const meta = EMOTE_META[idx];
    const dur = o.durationMs || 2600;

    ensureArt(o.artSrc).then((arts) => {
      const box = document.createElement('div');
      box.className = 'he-bubble';
      const imgHtml = (arts && arts[idx])
        ? '<img src="' + arts[idx] + '" alt="' + meta.label + '" />'
        : '<div class="he-bfb">' + meta.fallback + '</div>';
      const nameHtml = o.senderName ? '<div class="he-sender">' + String(o.senderName).replace(/</g, '&lt;') + '</div>' : '';
      box.innerHTML = nameHtml + imgHtml;
      document.body.appendChild(box);

      // 위치 계산
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const bw = box.offsetWidth || 104;
      const bh = box.offsetHeight || 110;
      let left = (vw - bw) / 2;
      let top = Math.max(58, vh * 0.16);
      if (o.anchorEl && typeof o.anchorEl.getBoundingClientRect === 'function') {
        const r = o.anchorEl.getBoundingClientRect();
        if (r.width > 0 || r.height > 0) {
          left = r.left + r.width / 2 - bw / 2;
          top = r.top - bh - 10;
          if (top < 12) top = r.bottom + 10;
        }
      }
      box.style.left = Math.min(vw - bw - 10, Math.max(10, Math.round(left))) + 'px';
      box.style.top = Math.min(vh - bh - 10, Math.max(10, Math.round(top))) + 'px';

      if (global.HeungCommon) global.HeungCommon.vibrate('pop');

      setTimeout(() => box.classList.add('fade-out'), Math.max(500, dur - 300));
      setTimeout(() => { if (box.parentNode) box.parentNode.removeChild(box); }, dur);
    });
  }

  function attachPicker(opts) {
    ensureStyles();
    const o = opts || {};
    const triggerEl = o.triggerEl;
    if (!triggerEl) return null;
    const cooldownMs = o.cooldownMs != null ? o.cooldownMs : 5000;
    let lastSentAt = 0;
    let cdTimer = null;

    const picker = document.createElement('div');
    picker.className = 'he-picker hidden';
    document.body.appendChild(picker);

    function renderGrid(arts) {
      picker.innerHTML = EMOTE_META.map(m => {
        const media = (arts && arts[m.idx])
          ? '<img src="' + arts[m.idx] + '" alt="' + m.label + '" />'
          : '<div class="he-fb">' + m.fallback + '</div>';
        return '<button type="button" class="he-item" data-eidx="' + m.idx + '">' + media + '<span>' + m.label + '</span></button>';
      }).join('') + '<div class="he-cd-bar hidden"></div>';
    }

    renderGrid(getArtList());
    ensureArt(o.artSrc).then(arts => { if (arts) renderGrid(arts); });

    function updateCooldownUI() {
      const cdEl = picker.querySelector('.he-cd-bar');
      if (!cdEl) return;
      const rem = lastSentAt + cooldownMs - Date.now();
      if (rem > 0) {
        cdEl.textContent = '⏳ ' + Math.ceil(rem / 1000) + '초 후 다시 보낼 수 있어요';
        cdEl.classList.remove('hidden');
      } else {
        cdEl.classList.add('hidden');
        if (cdTimer) { clearInterval(cdTimer); cdTimer = null; }
      }
    }

    function positionPicker() {
      const r = triggerEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const pw = picker.offsetWidth || 220;
      const ph = picker.offsetHeight || 240;
      let left = r.left + r.width / 2 - pw / 2;
      let top = (o.placement === 'bottom') ? (r.bottom + 8) : (r.top - ph - 8);
      if (top < 10) top = r.bottom + 8;
      if (top + ph > vh - 10) top = Math.max(10, vh - ph - 10);
      left = Math.min(vw - pw - 10, Math.max(10, left));
      picker.style.left = Math.round(left) + 'px';
      picker.style.top = Math.round(top) + 'px';
    }

    function close() {
      picker.classList.add('hidden');
    }

    function toggle(e) {
      if (e) e.stopPropagation();
      const willOpen = picker.classList.contains('hidden');
      if (!willOpen) { close(); return; }
      picker.classList.remove('hidden');
      updateCooldownUI();
      positionPicker();
      ensureArt(o.artSrc).then(arts => {
        if (arts && !picker.querySelector('img')) {
          renderGrid(arts);
          updateCooldownUI();
        }
      });
    }

    picker.addEventListener('click', (e) => {
      e.stopPropagation();
      const btn = e.target.closest('[data-eidx]');
      if (!btn) return;
      const rem = lastSentAt + cooldownMs - Date.now();
      if (rem > 0) {
        updateCooldownUI();
        return;
      }
      const idx = Number(btn.dataset.eidx);
      lastSentAt = Date.now();
      updateCooldownUI();
      if (!cdTimer) cdTimer = setInterval(updateCooldownUI, 250);
      close();
      if (typeof o.onSend === 'function') o.onSend(idx, EMOTE_META[idx]);
    });

    triggerEl.addEventListener('click', toggle);
    document.addEventListener('click', (e) => {
      if (!picker.classList.contains('hidden') && !picker.contains(e.target) && !triggerEl.contains(e.target)) {
        close();
      }
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

    return {
      close,
      destroy() {
        if (cdTimer) clearInterval(cdTimer);
        if (picker.parentNode) picker.parentNode.removeChild(picker);
      }
    };
  }

  function pickBotEmote(mood) {
    const pool = MOOD_POOLS[mood] || MOOD_POOLS.any;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  global.HeungEmotes = {
    META: EMOTE_META,
    ensureArt,
    showBubble,
    attachPicker,
    pickBotEmote
  };
})(window);

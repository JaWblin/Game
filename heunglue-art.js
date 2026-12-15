/* ============================================================================
 * 흥루 (Heung-Clue) — 따뜻한 누아르 동화풍 전용 일러스트 SVG 라이브러리
 * - 탐정단 10종 (원탁 착석 초상화) + 용의자 6종 + 도구 6종 + 장소 9종
 * - 크림 종이 질감 + 진한 잉크 윤곽선(#261a14) 통일 화풍
 * - 큰 카드 / 원탁 초상화 / 추리 수첩 24px 미니 썸네일 모두 초선명 대응
 * ============================================================================ */
(function (root) {
  'use strict';

  const INK = '#261a14';

  function wrapSvg(body, bg, viewBox) {
    const vb = viewBox || '0 0 80 80';
    return `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">` +
      `<rect width="80" height="80" rx="10" fill="${bg || '#f6ecd6'}"/>` +
      body +
      `</svg>`;
  }

  /* ================= 1. 동물 탐정단 10종 (원탁 캐릭터) ================= */
  const DETECTIVE_ART = {
    // 🦉 부엉 경감 (경찰모 + 둥근 금테 안경)
    det_owl: wrapSvg(`
      <path d="M16 78 C18 58 62 58 64 78 Z" fill="#2b3d5b" stroke="${INK}" stroke-width="2.5"/>
      <path d="M35 60 L40 72 L45 60 Z" fill="#f5e6c8" stroke="${INK}" stroke-width="1.8"/>
      <ellipse cx="40" cy="43" rx="22" ry="20" fill="#8b6240" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="40" cy="48" rx="14" ry="12" fill="#e6cfa9"/>
      <circle cx="32" cy="41" r="8" fill="#fef3c7" stroke="${INK}" stroke-width="2.2"/>
      <circle cx="48" cy="41" r="8" fill="#fef3c7" stroke="${INK}" stroke-width="2.2"/>
      <circle cx="32" cy="41" r="3.2" fill="${INK}"/><circle cx="48" cy="41" r="3.2" fill="${INK}"/>
      <circle cx="33" cy="39.8" r="1.1" fill="#fff"/><circle cx="49" cy="39.8" r="1.1" fill="#fff"/>
      <line x1="39.5" y1="41" x2="40.5" y2="41" stroke="#d97706" stroke-width="2.2"/>
      <polygon points="40,45 36,51 44,51" fill="#e59c2d" stroke="${INK}" stroke-width="2"/>
      <path d="M18 28 C22 14 58 14 62 28 Z" fill="#233452" stroke="${INK}" stroke-width="2.5"/>
      <rect x="16" y="25" width="48" height="6" rx="3" fill="#182338" stroke="${INK}" stroke-width="2.2"/>
      <polygon points="40,17 42.5,22 37.5,22" fill="#fbbf24" stroke="${INK}" stroke-width="1.3"/>
    `, '#efe2c3'),

    // 🐕 셰퍼 반장 (경찰 제복 + 뾰족 귀)
    det_shepherd: wrapSvg(`
      <path d="M14 78 C17 57 63 57 66 78 Z" fill="#273e63" stroke="${INK}" stroke-width="2.5"/>
      <rect x="27" y="65" width="7" height="5" rx="1.5" fill="#fbbf24" stroke="${INK}" stroke-width="1.4"/>
      <polygon points="20,34 15,10 31,23" fill="#6b4423" stroke="${INK}" stroke-width="2.4"/>
      <polygon points="60,34 65,10 49,23" fill="#6b4423" stroke="${INK}" stroke-width="2.4"/>
      <ellipse cx="40" cy="43" rx="20" ry="19" fill="#b87d43" stroke="${INK}" stroke-width="2.5"/>
      <path d="M27 36 Q40 28 53 36 L50 56 Q40 61 30 56 Z" fill="#473020" stroke="${INK}" stroke-width="2"/>
      <circle cx="32" cy="39" r="3" fill="${INK}"/><circle cx="48" cy="39" r="3" fill="${INK}"/>
      <ellipse cx="40" cy="48" rx="6" ry="4.2" fill="#1f1510"/>
      <path d="M35 55 Q40 58 45 55" fill="none" stroke="#e6cfa9" stroke-width="2" stroke-linecap="round"/>
      <path d="M24 24 C28 14 52 14 56 24 Z" fill="#1e3150" stroke="${INK}" stroke-width="2.3"/>
      <rect x="22" y="22" width="36" height="5" rx="2.5" fill="#131f33" stroke="${INK}" stroke-width="2"/>
      <circle cx="40" cy="19" r="2.6" fill="#fbbf24"/>
    `, '#f0e1c4'),

    // 🦊 폭스 형사 (홈즈 사냥모 + 트렌치코트)
    det_fox: wrapSvg(`
      <path d="M14 78 C17 56 63 56 66 78 Z" fill="#9c7a4e" stroke="${INK}" stroke-width="2.5"/>
      <path d="M32 58 L40 70 L48 58 Z" fill="#6e4e2e" stroke="${INK}" stroke-width="2"/>
      <polygon points="18,36 16,13 32,25" fill="#d96b27" stroke="${INK}" stroke-width="2.4"/>
      <polygon points="62,36 64,13 48,25" fill="#d96b27" stroke="${INK}" stroke-width="2.4"/>
      <path d="M19 42 Q40 22 61 42 Q56 60 40 62 Q24 60 19 42 Z" fill="#e07428" stroke="${INK}" stroke-width="2.5"/>
      <path d="M21 46 Q32 45 40 56 Q48 45 59 46 Q52 60 40 62 Q28 60 21 46 Z" fill="#f8efe0"/>
      <circle cx="32" cy="41" r="2.9" fill="${INK}"/><circle cx="48" cy="41" r="2.9" fill="${INK}"/>
      <polygon points="40,54 36,49 44,49" fill="${INK}"/>
      <path d="M22 25 C28 14 52 14 58 25 Z" fill="#7c5d3a" stroke="${INK}" stroke-width="2.4"/>
      <path d="M18 25 Q40 21 62 25 Q40 30 18 25 Z" fill="#63482b" stroke="${INK}" stroke-width="2.1"/>
    `, '#f4e3c1'),

    // 🐈 누아르 탐정 (검은 고양이 + 페도라 중절모)
    det_cat: wrapSvg(`
      <path d="M15 78 C18 57 62 57 65 78 Z" fill="#2d333d" stroke="${INK}" stroke-width="2.5"/>
      <polygon points="37,60 43,60 42,74 38,74" fill="#991b1b" stroke="${INK}" stroke-width="1.6"/>
      <polygon points="22,35 19,17 33,26" fill="#222730" stroke="${INK}" stroke-width="2.3"/>
      <polygon points="58,35 61,17 47,26" fill="#222730" stroke="${INK}" stroke-width="2.3"/>
      <ellipse cx="40" cy="44" rx="19" ry="17" fill="#242933" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="32" cy="43" rx="4.5" ry="3.2" fill="#facc15" stroke="${INK}" stroke-width="1.6"/>
      <ellipse cx="48" cy="43" rx="4.5" ry="3.2" fill="#facc15" stroke="${INK}" stroke-width="1.6"/>
      <rect x="31.2" y="40.5" width="1.8" height="5" rx="0.9" fill="${INK}"/>
      <rect x="47.2" y="40.5" width="1.8" height="5" rx="0.9" fill="${INK}"/>
      <polygon points="40,49 37.5,46.5 42.5,46.5" fill="#f472b6"/>
      <path d="M14 27 Q40 22 66 27 Q40 32 14 27 Z" fill="#1b1f27" stroke="${INK}" stroke-width="2.3"/>
      <path d="M23 26 L27 13 Q40 16 53 13 L57 26 Z" fill="#2b313d" stroke="${INK}" stroke-width="2.3"/>
      <line x1="24" y1="23" x2="56" y2="23" stroke="#b45309" stroke-width="3"/>
    `, '#e4dfd3'),

    // 🐧 턱시도 수사관 (펭귄 + 나비넥타이 + 모노클)
    det_penguin: wrapSvg(`
      <path d="M16 78 C19 56 61 56 64 78 Z" fill="#1e293b" stroke="${INK}" stroke-width="2.5"/>
      <path d="M31 58 L40 76 L49 58 Z" fill="#ffffff" stroke="${INK}" stroke-width="2"/>
      <polygon points="34,60 40,64 34,68" fill="#b91c1c" stroke="${INK}" stroke-width="1.4"/>
      <polygon points="46,60 40,64 46,68" fill="#b91c1c" stroke="${INK}" stroke-width="1.4"/>
      <ellipse cx="40" cy="41" rx="19" ry="19" fill="#1e293b" stroke="${INK}" stroke-width="2.5"/>
      <path d="M25 44 C25 32 35 32 40 39 C45 32 55 32 55 44 C55 55 47 59 40 59 C33 59 25 55 25 44 Z" fill="#ffffff"/>
      <circle cx="33" cy="40" r="2.8" fill="${INK}"/><circle cx="47" cy="40" r="2.8" fill="${INK}"/>
      <circle cx="47" cy="40" r="6" fill="none" stroke="#d97706" stroke-width="2"/>
      <polygon points="40,43 34,49 46,49" fill="#f59e0b" stroke="${INK}" stroke-width="2"/>
      <rect x="27" y="13" width="26" height="12" rx="3" fill="#0f172a" stroke="${INK}" stroke-width="2.2"/>
      <line x1="21" y1="25" x2="59" y2="25" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    `, '#e5edf2'),

    // 🐻‍❄️ 프로스트 경위 (북극곰 + 코트 + 머플러)
    det_polarbear: wrapSvg(`
      <path d="M13 78 C16 56 64 56 67 78 Z" fill="#3b5e70" stroke="${INK}" stroke-width="2.5"/>
      <rect x="24" y="55" width="32" height="9" rx="4" fill="#991b1b" stroke="${INK}" stroke-width="2"/>
      <circle cx="23" cy="25" r="7" fill="#f1f5f9" stroke="${INK}" stroke-width="2.4"/>
      <circle cx="57" cy="25" r="7" fill="#f1f5f9" stroke="${INK}" stroke-width="2.4"/>
      <ellipse cx="40" cy="41" rx="21" ry="19" fill="#f8fafc" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="40" cy="48" rx="9" ry="7" fill="#e2e8f0" stroke="${INK}" stroke-width="1.8"/>
      <circle cx="31" cy="38" r="2.8" fill="${INK}"/><circle cx="49" cy="38" r="2.8" fill="${INK}"/>
      <ellipse cx="40" cy="46" rx="4.5" ry="3.2" fill="${INK}"/>
      <path d="M36 52 Q40 55 44 52" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    `, '#e2eff2'),

    // 🦝 라쿤 감식반 (고글 + 눈 마스크)
    det_raccoon: wrapSvg(`
      <path d="M15 78 C18 57 62 57 65 78 Z" fill="#7a6c58" stroke="${INK}" stroke-width="2.5"/>
      <polygon points="21,34 19,16 33,24" fill="#6b7280" stroke="${INK}" stroke-width="2.3"/>
      <polygon points="59,34 61,16 47,24" fill="#6b7280" stroke="${INK}" stroke-width="2.3"/>
      <ellipse cx="40" cy="44" rx="20" ry="17" fill="#9ca3af" stroke="${INK}" stroke-width="2.5"/>
      <path d="M22 41 Q31 35 40 42 Q49 35 58 41 Q54 49 40 48 Q26 49 22 41 Z" fill="#2d3138"/>
      <circle cx="31" cy="42" r="2.7" fill="#fff"/><circle cx="31" cy="42" r="1.4" fill="${INK}"/>
      <circle cx="49" cy="42" r="2.7" fill="#fff"/><circle cx="49" cy="42" r="1.4" fill="${INK}"/>
      <ellipse cx="40" cy="52" rx="7" ry="5" fill="#f3f4f6"/>
      <ellipse cx="40" cy="50" rx="3.4" ry="2.4" fill="${INK}"/>
      <rect x="23" y="23" width="15" height="9" rx="4" fill="#facc15" stroke="${INK}" stroke-width="2.2"/>
      <rect x="42" y="23" width="15" height="9" rx="4" fill="#facc15" stroke="${INK}" stroke-width="2.2"/>
      <line x1="38" y1="27" x2="42" y2="27" stroke="${INK}" stroke-width="2.5"/>
    `, '#e8e3d5'),

    // 🐺 루핀 경사 (회색 늑대 + 세운 깃 코트)
    det_wolf: wrapSvg(`
      <path d="M14 78 C17 56 63 56 66 78 Z" fill="#374151" stroke="${INK}" stroke-width="2.5"/>
      <polygon points="21,36 16,11 33,25" fill="#64748b" stroke="${INK}" stroke-width="2.4"/>
      <polygon points="59,36 64,11 47,25" fill="#64748b" stroke="${INK}" stroke-width="2.4"/>
      <path d="M20 40 Q40 22 60 40 L55 58 Q40 64 25 58 Z" fill="#7c8798" stroke="${INK}" stroke-width="2.5"/>
      <path d="M25 48 Q40 43 55 48 L52 58 Q40 63 28 58 Z" fill="#e5e7eb"/>
      <path d="M27 37 L36 40" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M53 37 L44 40" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="32" cy="42" r="2.6" fill="#f59e0b" stroke="${INK}" stroke-width="1.2"/>
      <circle cx="48" cy="42" r="2.6" fill="#f59e0b" stroke="${INK}" stroke-width="1.2"/>
      <polygon points="40,54 36,49 44,49" fill="${INK}"/>
    `, '#e4e8ee'),

    // 🦆 덕스 서기 (오리 + 베레모 + 뿔테 안경)
    det_duck: wrapSvg(`
      <path d="M16 78 C19 57 61 57 64 78 Z" fill="#4d6b53" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="40" cy="42" rx="19" ry="18" fill="#fef3c7" stroke="${INK}" stroke-width="2.5"/>
      <rect x="24" y="34" width="13" height="9" rx="3" fill="#fff" stroke="${INK}" stroke-width="2.2"/>
      <rect x="43" y="34" width="13" height="9" rx="3" fill="#fff" stroke="${INK}" stroke-width="2.2"/>
      <line x1="37" y1="38" x2="43" y2="38" stroke="${INK}" stroke-width="2"/>
      <circle cx="31" cy="38.5" r="2.3" fill="${INK}"/><circle cx="49" cy="38.5" r="2.3" fill="${INK}"/>
      <ellipse cx="40" cy="51" rx="11" ry="5.5" fill="#f59e0b" stroke="${INK}" stroke-width="2.3"/>
      <path d="M22 25 C28 13 55 13 59 24 Q40 28 22 25 Z" fill="#8b3a2b" stroke="${INK}" stroke-width="2.3"/>
    `, '#f5ead2'),

    // 🦌 스태그 교수 (사슴 뿔 + 트위드 자켓 + 안경)
    det_deer: wrapSvg(`
      <path d="M14 78 C18 57 62 57 66 78 Z" fill="#7c5d3a" stroke="${INK}" stroke-width="2.5"/>
      <path d="M34 58 L40 72 L46 58 Z" fill="#f5e8cf" stroke="${INK}" stroke-width="1.8"/>
      <path d="M27 25 L20 11 M23 17 L15 16 M25 19 L28 12" stroke="#5c4028" stroke-width="3" stroke-linecap="round"/>
      <path d="M53 25 L60 11 M57 17 L65 16 M55 19 L52 12" stroke="#5c4028" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="40" cy="43" rx="18" ry="19" fill="#c49464" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="32" cy="40" r="5.5" fill="#fffbeb" stroke="${INK}" stroke-width="2"/>
      <circle cx="48" cy="40" r="5.5" fill="#fffbeb" stroke="${INK}" stroke-width="2"/>
      <line x1="37.5" y1="40" x2="42.5" y2="40" stroke="${INK}" stroke-width="2"/>
      <circle cx="32" cy="40" r="2.2" fill="${INK}"/><circle cx="48" cy="40" r="2.2" fill="${INK}"/>
      <ellipse cx="40" cy="51" rx="4.5" ry="3" fill="${INK}"/>
      <path d="M34 56 Q40 59 46 56" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    `, '#efe4ce')
  };

  /* ================= 2. 증거 카드 21종 (누구 6 · 도구 6 · 장소 9) ================= */
  const CARD_ART = {
    /* --- 용의자 6종 --- */
    sus_chinchilla: wrapSvg(`
      <path d="M16 78 C19 57 61 57 64 78 Z" fill="#6b21a8" stroke="${INK}" stroke-width="2.4"/>
      <circle cx="22" cy="24" r="10" fill="#cbd5e1" stroke="${INK}" stroke-width="2.4"/>
      <circle cx="22" cy="24" r="6" fill="#fbcfe8"/>
      <circle cx="58" cy="24" r="10" fill="#cbd5e1" stroke="${INK}" stroke-width="2.4"/>
      <circle cx="58" cy="24" r="6" fill="#fbcfe8"/>
      <ellipse cx="40" cy="43" rx="20" ry="18" fill="#d1d5db" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="32" cy="41" r="2.9" fill="${INK}"/><circle cx="48" cy="41" r="2.9" fill="${INK}"/>
      <path d="M27 37 L36 39 M53 37 L44 39" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
      <polygon points="40,48 37,45 43,45" fill="#f472b6" stroke="${INK}" stroke-width="1.3"/>
      <circle cx="30" cy="61" r="3" fill="#fff" stroke="${INK}" stroke-width="1.3"/>
      <circle cx="36.5" cy="63" r="3" fill="#fff" stroke="${INK}" stroke-width="1.3"/>
      <circle cx="43.5" cy="63" r="3" fill="#fff" stroke="${INK}" stroke-width="1.3"/>
      <circle cx="50" cy="61" r="3" fill="#fff" stroke="${INK}" stroke-width="1.3"/>
    `, '#f5ecfa'),

    sus_otter: wrapSvg(`
      <path d="M15 78 C18 57 62 57 65 78 Z" fill="#1e40af" stroke="${INK}" stroke-width="2.4"/>
      <circle cx="22" cy="34" r="5.5" fill="#8b5a2b" stroke="${INK}" stroke-width="2.2"/>
      <circle cx="58" cy="34" r="5.5" fill="#8b5a2b" stroke="${INK}" stroke-width="2.2"/>
      <ellipse cx="40" cy="44" rx="20" ry="17" fill="#9c6638" stroke="${INK}" stroke-width="2.5"/>
      <ellipse cx="40" cy="50" rx="13" ry="9" fill="#f1dfc4"/>
      <circle cx="32" cy="40" r="2.8" fill="${INK}"/><circle cx="48" cy="40" r="2.8" fill="${INK}"/>
      <ellipse cx="40" cy="47" rx="4.5" ry="3.2" fill="${INK}"/>
      <path d="M21 49 L30 49 M22 53 L30 51 M59 49 L50 49 M58 53 L50 51" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M23 26 C28 15 52 15 57 26 Z" fill="#ffffff" stroke="${INK}" stroke-width="2.3"/>
      <rect x="21" y="24" width="38" height="5" rx="2.5" fill="#1e3a8a" stroke="${INK}" stroke-width="2"/>
      <circle cx="40" cy="20" r="2.4" fill="#eab308"/>
    `, '#e8f3fa'),

    sus_hedgehog: wrapSvg(`
      <path d="M16 78 C19 57 61 57 64 78 Z" fill="#4d7c0f" stroke="${INK}" stroke-width="2.4"/>
      <path d="M14 42 L11 30 L21 26 L22 14 L33 18 L40 10 L47 18 L58 14 L59 26 L69 30 L66 42 Z" fill="#6b4423" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>
      <ellipse cx="40" cy="45" rx="19" ry="16" fill="#ebd5b3" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="32" cy="42" r="2.8" fill="${INK}"/><circle cx="48" cy="42" r="2.8" fill="${INK}"/>
      <ellipse cx="40" cy="49" rx="4.2" ry="3" fill="${INK}"/>
      <path d="M35 54 Q40 57 45 54" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
    `, '#f5ebd8'),

    sus_squirrel: wrapSvg(`
      <path d="M16 78 C19 57 61 57 64 78 Z" fill="#92400e" stroke="${INK}" stroke-width="2.4"/>
      <polygon points="22,31 19,14 33,24" fill="#c96b27" stroke="${INK}" stroke-width="2.3"/>
      <polygon points="58,31 61,14 47,24" fill="#c96b27" stroke="${INK}" stroke-width="2.3"/>
      <ellipse cx="40" cy="43" rx="20" ry="17" fill="#d9772c" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="27" cy="49" r="7.5" fill="#fde6c4" stroke="${INK}" stroke-width="2"/>
      <circle cx="53" cy="49" r="7.5" fill="#fde6c4" stroke="${INK}" stroke-width="2"/>
      <circle cx="33" cy="39" r="2.7" fill="${INK}"/><circle cx="47" cy="39" r="2.7" fill="${INK}"/>
      <ellipse cx="40" cy="45" rx="3.4" ry="2.4" fill="${INK}"/>
      <rect x="37" y="49" width="6" height="5" rx="1" fill="#fff" stroke="${INK}" stroke-width="1.6"/>
    `, '#fbf0d9'),

    sus_koala: wrapSvg(`
      <path d="M16 78 C20 57 60 57 64 78 Z" fill="#f8fafc" stroke="${INK}" stroke-width="2.4"/>
      <circle cx="19" cy="33" r="11" fill="#94a3b8" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="19" cy="33" r="6" fill="#e2e8f0"/>
      <circle cx="61" cy="33" r="11" fill="#94a3b8" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="61" cy="33" r="6" fill="#e2e8f0"/>
      <ellipse cx="40" cy="42" rx="19" ry="18" fill="#adb7c4" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="31" cy="39" r="2.7" fill="${INK}"/><circle cx="49" cy="39" r="2.7" fill="${INK}"/>
      <ellipse cx="40" cy="45" rx="5.5" ry="7.5" fill="#334155" stroke="${INK}" stroke-width="2"/>
      <path d="M35 55 Q40 53 45 55" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>
      <path d="M31 61 Q40 69 49 61" fill="none" stroke="#0f766e" stroke-width="2.4"/>
    `, '#edf1f5'),

    sus_rabbit: wrapSvg(`
      <path d="M16 78 C19 57 61 57 64 78 Z" fill="#1e293b" stroke="${INK}" stroke-width="2.4"/>
      <ellipse cx="30" cy="19" rx="6" ry="15" fill="#fffaf0" stroke="${INK}" stroke-width="2.4" transform="rotate(-10 30 19)"/>
      <ellipse cx="30" cy="20" rx="2.8" ry="9" fill="#fda4af" transform="rotate(-10 30 20)"/>
      <ellipse cx="50" cy="19" rx="6" ry="15" fill="#fffaf0" stroke="${INK}" stroke-width="2.4" transform="rotate(10 50 19)"/>
      <ellipse cx="50" cy="20" rx="2.8" ry="9" fill="#fda4af" transform="rotate(10 50 20)"/>
      <ellipse cx="40" cy="45" rx="18" ry="16" fill="#fffaf0" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="33" cy="43" r="2.8" fill="#e11d48" stroke="${INK}" stroke-width="1"/>
      <circle cx="47" cy="43" r="2.8" fill="#e11d48" stroke="${INK}" stroke-width="1"/>
      <polygon points="40,49 37.5,46.5 42.5,46.5" fill="#fb7185"/>
      <polygon points="35,62 40,65 35,68" fill="#dc2626"/><polygon points="45,62 40,65 45,68" fill="#dc2626"/>
    `, '#fceef2'),

    /* --- 도구 6종 --- */
    tool_nutcracker: wrapSvg(`
      <path d="M19 64 L44 26" stroke="#7c4a21" stroke-width="8" stroke-linecap="round"/>
      <path d="M19 64 L44 26" stroke="${INK}" stroke-width="2.4" fill="none"/>
      <path d="M61 64 L36 26" stroke="#9a5d2a" stroke-width="8" stroke-linecap="round"/>
      <circle cx="40" cy="25" r="7" fill="#d97706" stroke="${INK}" stroke-width="2.4"/>
      <ellipse cx="40" cy="43" rx="9" ry="7" fill="#b45309" stroke="${INK}" stroke-width="2.3"/>
      <line x1="40" y1="36" x2="40" y2="50" stroke="#fde68a" stroke-width="1.6"/>
      <circle cx="19" cy="64" r="4" fill="#d97706" stroke="${INK}" stroke-width="2"/>
      <circle cx="61" cy="64" r="4" fill="#d97706" stroke="${INK}" stroke-width="2"/>
    `, '#f8edd8'),

    tool_brush: wrapSvg(`
      <g transform="rotate(-32 40 40)">
        <rect x="35" y="42" width="10" height="28" rx="5" fill="#9a5d2a" stroke="${INK}" stroke-width="2.4"/>
        <ellipse cx="40" cy="28" rx="16" ry="20" fill="#7c4a21" stroke="${INK}" stroke-width="2.5"/>
        <ellipse cx="40" cy="28" rx="11" ry="15" fill="#d6c09a" stroke="${INK}" stroke-width="1.8"/>
        <circle cx="35" cy="21" r="2" fill="${INK}"/><circle cx="45" cy="21" r="2" fill="${INK}"/>
        <circle cx="33" cy="28" r="2" fill="${INK}"/><circle cx="40" cy="28" r="2" fill="${INK}"/><circle cx="47" cy="28" r="2" fill="${INK}"/>
        <circle cx="35" cy="35" r="2" fill="${INK}"/><circle cx="45" cy="35" r="2" fill="${INK}"/>
      </g>
    `, '#f7ecda'),

    tool_pebble: wrapSvg(`
      <path d="M16 52 C14 34 28 22 45 23 C61 24 68 38 64 52 C60 63 22 65 16 52 Z" fill="#64748b" stroke="${INK}" stroke-width="2.6"/>
      <ellipse cx="34" cy="34" rx="10" ry="5" fill="#cbd5e1" opacity="0.65" transform="rotate(-18 34 34)"/>
      <path d="M58 18 L60 24 L66 26 L60 28 L58 34 L56 28 L50 26 L56 24 Z" fill="#facc15" stroke="${INK}" stroke-width="1.4"/>
      <path d="M22 18 L23.5 22 L27.5 23.5 L23.5 25 L22 29 L20.5 25 L16.5 23.5 L20.5 22 Z" fill="#fde047" stroke="${INK}" stroke-width="1.2"/>
    `, '#ebf2f7'),

    tool_vine: wrapSvg(`
      <path d="M24 27 C12 27 12 53 27 53 C42 53 38 27 53 27 C68 27 68 53 56 53 C42 53 40 27 24 27 Z" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/>
      <path d="M24 27 C12 27 12 53 27 53 C42 53 38 27 53 27 C68 27 68 53 56 53 C42 53 40 27 24 27 Z" fill="none" stroke="#c89f5d" stroke-width="6.5" stroke-linecap="round"/>
      <ellipse cx="26" cy="20" rx="7" ry="4" fill="#65a30d" stroke="${INK}" stroke-width="1.8" transform="rotate(-25 26 20)"/>
      <ellipse cx="57" cy="59" rx="7" ry="4" fill="#65a30d" stroke="${INK}" stroke-width="1.8" transform="rotate(20 57 59)"/>
      <ellipse cx="52" cy="20" rx="6" ry="3.5" fill="#84cc16" stroke="${INK}" stroke-width="1.6" transform="rotate(28 52 20)"/>
    `, '#f5efe0'),

    tool_mushroom: wrapSvg(`
      <rect x="33" y="42" width="14" height="24" rx="5" fill="#f5e6c8" stroke="${INK}" stroke-width="2.5"/>
      <path d="M15 44 C15 20 65 20 65 44 Z" fill="#9333ea" stroke="${INK}" stroke-width="2.5"/>
      <circle cx="30" cy="33" r="4.5" fill="#fef08a"/><circle cx="48" cy="29" r="3.8" fill="#fef08a"/><circle cx="53" cy="39" r="3" fill="#fef08a"/>
      <text x="58" y="20" font-size="11" font-weight="900" fill="#6b21a8">zZ</text>
      <circle cx="22" cy="61" r="2.2" fill="#c084fc"/><circle cx="57" cy="60" r="2.5" fill="#c084fc"/><circle cx="62" cy="53" r="1.8" fill="#a855f7"/>
    `, '#f3eaf8'),

    tool_key: wrapSvg(`
      <g transform="rotate(-35 40 40)">
        <circle cx="25" cy="40" r="12" fill="#eab308" stroke="${INK}" stroke-width="2.5"/>
        <circle cx="25" cy="40" r="5" fill="#f6ecd6" stroke="${INK}" stroke-width="2"/>
        <rect x="36" y="36.5" width="30" height="7" rx="2" fill="#eab308" stroke="${INK}" stroke-width="2.4"/>
        <rect x="52" y="43" width="5" height="9" fill="#eab308" stroke="${INK}" stroke-width="2"/>
        <rect x="60" y="43" width="5" height="6" fill="#eab308" stroke="${INK}" stroke-width="2"/>
      </g>
    `, '#fbf2da'),

    /* --- 장소 9종 --- */
    rm_acorn: wrapSvg(`
      <polygon points="10,36 40,14 70,36" fill="#8b4513" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>
      <rect x="16" y="36" width="48" height="34" fill="#c68b53" stroke="${INK}" stroke-width="2.5"/>
      <rect x="30" y="44" width="20" height="26" fill="#4e301b" stroke="${INK}" stroke-width="2.2"/>
      <circle cx="22" cy="63" r="6" fill="#92400e" stroke="${INK}" stroke-width="2"/>
      <circle cx="58" cy="63" r="6" fill="#b45309" stroke="${INK}" stroke-width="2"/>
      <circle cx="40" cy="62" r="5.5" fill="#d97706" stroke="${INK}" stroke-width="1.8"/>
    `, '#f2e4c7'),

    rm_sawdust: wrapSvg(`
      <rect x="14" y="46" width="52" height="10" rx="2" fill="#b87d43" stroke="${INK}" stroke-width="2.4"/>
      <rect x="20" y="56" width="7" height="14" fill="#8c5327" stroke="${INK}" stroke-width="2.2"/>
      <rect x="53" y="56" width="7" height="14" fill="#8c5327" stroke="${INK}" stroke-width="2.2"/>
      <path d="M22 44 L58 20 L62 28 L28 46 Z" fill="#cbd5e1" stroke="${INK}" stroke-width="2.3"/>
      <rect x="16" y="38" width="12" height="10" rx="3" fill="#991b1b" stroke="${INK}" stroke-width="2"/>
      <path d="M28 70 Q40 60 52 70 Z" fill="#facc15" stroke="${INK}" stroke-width="1.8"/>
    `, '#f5e8cf'),

    rm_greenhouse: wrapSvg(`
      <path d="M14 68 L14 38 C14 18 66 18 66 38 L66 68 Z" fill="#d1fae5" stroke="${INK}" stroke-width="2.5"/>
      <line x1="40" y1="22" x2="40" y2="68" stroke="#0f766e" stroke-width="2"/>
      <line x1="14" y1="42" x2="66" y2="42" stroke="#0f766e" stroke-width="2"/>
      <ellipse cx="28" cy="56" rx="9" ry="7" fill="#22c55e" stroke="${INK}" stroke-width="2"/>
      <ellipse cx="52" cy="55" rx="9" ry="8" fill="#16a34a" stroke="${INK}" stroke-width="2"/>
      <circle cx="40" cy="58" r="7" fill="#84cc16" stroke="${INK}" stroke-width="2"/>
    `, '#e4f5ec'),

    rm_hall: wrapSvg(`
      <polygon points="10,28 40,12 70,28" fill="#cbd5e1" stroke="${INK}" stroke-width="2.5"/>
      <rect x="16" y="28" width="10" height="36" fill="#f8fafc" stroke="${INK}" stroke-width="2.2"/>
      <rect x="35" y="28" width="10" height="36" fill="#f8fafc" stroke="${INK}" stroke-width="2.2"/>
      <rect x="54" y="28" width="10" height="36" fill="#f8fafc" stroke="${INK}" stroke-width="2.2"/>
      <rect x="10" y="64" width="60" height="7" rx="2" fill="#94a3b8" stroke="${INK}" stroke-width="2.2"/>
    `, '#eef1f5'),

    rm_dining: wrapSvg(`
      <rect x="12" y="54" width="56" height="14" rx="4" fill="#991b1b" stroke="${INK}" stroke-width="2.4"/>
      <ellipse cx="40" cy="54" rx="24" ry="6" fill="#fffbeb" stroke="${INK}" stroke-width="2.2"/>
      <path d="M25 52 L29 33 C31 28 49 28 51 33 L55 52 Z" fill="#fbbf24" stroke="${INK}" stroke-width="2.4"/>
      <path d="M29 33 C31 27 49 27 51 33 C48 39 32 39 29 33 Z" fill="#92400e" stroke="${INK}" stroke-width="2"/>
      <circle cx="62" cy="20" r="8" fill="#fef08a" stroke="${INK}" stroke-width="1.8"/>
    `, '#f8edd6'),

    rm_clinic: wrapSvg(`
      <rect x="14" y="24" width="52" height="44" rx="8" fill="#ffffff" stroke="${INK}" stroke-width="2.5"/>
      <rect x="30" y="15" width="20" height="10" rx="3" fill="#e2e8f0" stroke="${INK}" stroke-width="2.3"/>
      <rect x="35" y="33" width="10" height="26" rx="2" fill="#dc2626"/>
      <rect x="27" y="41" width="26" height="10" rx="2" fill="#dc2626"/>
    `, '#eaf4f4'),

    rm_lounge: wrapSvg(`
      <rect x="12" y="14" width="56" height="52" rx="10" fill="#0284c7" stroke="${INK}" stroke-width="2.5"/>
      <path d="M12 46 Q26 40 40 46 T68 46 L68 66 L12 66 Z" fill="#0369a1"/>
      <circle cx="28" cy="30" r="5" fill="#bae6fd" stroke="${INK}" stroke-width="1.6"/>
      <circle cx="48" cy="26" r="7" fill="#e0f2fe" stroke="${INK}" stroke-width="1.6"/>
      <circle cx="52" cy="44" r="4" fill="#bae6fd" stroke="${INK}" stroke-width="1.4"/>
      <path d="M24 52 Q34 46 44 52 Q34 58 24 52 Z" fill="#facc15" stroke="${INK}" stroke-width="1.8"/>
    `, '#dff2fa'),

    rm_tower: wrapSvg(`
      <polygon points="22,26 40,10 58,26" fill="#475569" stroke="${INK}" stroke-width="2.4"/>
      <rect x="24" y="26" width="32" height="44" fill="#cbd5e1" stroke="${INK}" stroke-width="2.4"/>
      <circle cx="40" cy="44" r="12" fill="#fffbeb" stroke="${INK}" stroke-width="2.4"/>
      <line x1="40" y1="44" x2="40" y2="36" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="40" y1="44" x2="47" y2="44" stroke="#b91c1c" stroke-width="2.2" stroke-linecap="round"/>
    `, '#ebeef2'),

    rm_cattower: wrapSvg(`
      <rect x="14" y="16" width="52" height="54" rx="4" fill="#6b4423" stroke="${INK}" stroke-width="2.5"/>
      <rect x="19" y="22" width="9" height="18" fill="#b91c1c" stroke="${INK}" stroke-width="1.6"/>
      <rect x="29" y="24" width="8" height="16" fill="#1d4ed8" stroke="${INK}" stroke-width="1.6"/>
      <rect x="38" y="21" width="9" height="19" fill="#15803d" stroke="${INK}" stroke-width="1.6"/>
      <rect x="48" y="25" width="11" height="15" fill="#d97706" stroke="${INK}" stroke-width="1.6"/>
      <line x1="14" y1="43" x2="66" y2="43" stroke="${INK}" stroke-width="2.5"/>
      <rect x="21" y="48" width="12" height="16" fill="#7e22ce" stroke="${INK}" stroke-width="1.6"/>
      <circle cx="50" cy="56" r="8" fill="#1f2937" stroke="${INK}" stroke-width="2"/>
      <polygon points="44,51 44,44 49,49" fill="#1f2937"/><polygon points="56,51 56,44 51,49" fill="#1f2937"/>
    `, '#f1e4d0')
  };

  function getDetectiveSvg(detId) {
    return DETECTIVE_ART[detId] || DETECTIVE_ART.det_owl;
  }

  function getCardSvg(cardId) {
    return CARD_ART[cardId] || CARD_ART.sus_koala;
  }

  function getCategoryLabel(cat) {
    if (cat === 'suspect') return '누구';
    if (cat === 'weapon') return '도구';
    if (cat === 'room') return '장소';
    return '';
  }

  root.HeunglueArt = {
    getDetectiveSvg,
    getCardSvg,
    getCategoryLabel
  };
}(typeof window !== 'undefined' ? window : this));

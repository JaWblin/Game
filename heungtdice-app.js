/* ==========================================================================
   흥트 다이스 (Heungt Dice) v3 - 메인 애플리케이션 컨트롤러
   - PC · 모바일 가로모드 2단 레이아웃 통일 (세로 회전 안내 지원)
   - 골드 ZERO · 3종 네이비 테마 실시간 전환 (에메랄드 / 로열 코발트 / 플럼 버건디)
   - 12종 직관적 SVG 족보 아이콘 (에이스~식스, 초이스, 포카드, 풀하우스, 스트레이트, 요트)
   - A안 선택/흔들기 완전 분리: 중앙 일렬 정렬 Keep 클릭 ↔ 오른쪽 컵 클릭/드래그 공중 흔들기
   ========================================================================== */
(function () {
  'use strict';

  const Engine = window.HeungtdiceEngine;
  const AudioMgr = window.HeungtdiceAudio;
  const Net = window.HeungtdiceNet;

  // =========================================================================
  // DOM 캐시
  // =========================================================================
  const $ = (id) => document.getElementById(id);

  const el = {
    screenEntry: $('screenEntry'),
    screenLobby: $('screenLobby'),
    screenGame: $('screenGame'),

    // 입장
    inputNickname: $('inputNickname'),
    inputRoomCode: $('inputRoomCode'),
    btnCreateRoom: $('btnCreateRoom'),
    btnJoinRoom: $('btnJoinRoom'),
    btnEntryTheme: $('btnEntryTheme'),
    btnEntryTutorial: $('btnEntryTutorial'),
    entryError: $('entryError'),

    // 대기실
    lobbyCodeText: $('lobbyCodeText'),
    btnCopyLobbyCode: $('btnCopyLobbyCode'),
    lobbySpectatorBadge: $('lobbySpectatorBadge'),
    btnLobbyTutorial: $('btnLobbyTutorial'),
    btnLeaveLobby: $('btnLeaveLobby'),
    seatP1Name: $('seatP1Name'),
    seatP1Status: $('seatP1Status'),
    seatP2Avatar: $('seatP2Avatar'),
    seatP2Tag: $('seatP2Tag'),
    seatP2Name: $('seatP2Name'),
    seatP2Status: $('seatP2Status'),
    lobbySettingsPanel: $('lobbySettingsPanel'),
    modeSegGroup: $('modeSegGroup'),
    botLevelGroup: $('botLevelGroup'),
    botSegGroup: $('botSegGroup'),
    local2pNameGroup: $('local2pNameGroup'),
    inputLocalP2Name: $('inputLocalP2Name'),
    timerSegGroup: $('timerSegGroup'),
    themeSegGroup: $('themeSegGroup'),
    lobbyWaitNotice: $('lobbyWaitNotice'),
    btnStartGame: $('btnStartGame'),

    // 게임 상단 HUD
    gameCodeText: $('gameCodeText'),
    btnCopyGameCode: $('btnCopyGameCode'),
    gameSpectatorPill: $('gameSpectatorPill'),
    gameSpectatorCount: $('gameSpectatorCount'),
    spectatorModeTag: $('spectatorModeTag'),
    hudRound: $('hudRound'),
    hudRollsText: $('hudRollsText'),
    hudRollDots: $('hudRollDots'),
    hudTimer: $('hudTimer'),
    btnCycleTheme: $('btnCycleTheme'),
    gameThemeLabel: $('gameThemeLabel'),
    btnToggleGyro: $('btnToggleGyro'),
    btnToggleBgm: $('btnToggleBgm'),
    btnToggleMute: $('btnToggleMute'),
    btnGameTutorial: $('btnGameTutorial'),
    btnLeaveGame: $('btnLeaveGame'),

    // 점수표
    scoreboardPanel: $('scoreboardPanel'),
    sheetTurnBanner: $('sheetTurnBanner'),
    thPlayer0: $('thPlayer0'),
    thPlayer1: $('thPlayer1'),
    scoreP0Name: $('scoreP0Name'),
    scoreP1Name: $('scoreP1Name'),
    scoreP1Avatar: $('scoreP1Avatar'),
    scoreTableBody: $('scoreTableBody'),
    sheetHintFooter: $('sheetHintFooter'),

    // 트레이 스테이지
    turnStatusPill: $('turnStatusPill'),
    turnStatusText: $('turnStatusText'),
    emoteBar: $('emoteBar'),
    threeContainer: $('threeContainer'),
    dragPowerHud: $('dragPowerHud'),
    dragPowerFill: $('dragPowerFill'),
    dragPowerText: $('dragPowerText'),
    btnEnterCupShake: $('btnEnterCupShake'),
    btnUnloadCup: $('btnUnloadCup'),
    throwGuideBadge: $('throwGuideBadge'),
    throwGuideText: $('throwGuideText'),
    comboBanner: $('comboBanner'),
    emoteFloatingLayer: $('emoteFloatingLayer'),
    stageToast: $('stageToast'),

    // 모달
    modalTutorial: $('modalTutorial'),
    btnCloseTutorial: $('btnCloseTutorial'),
    tutorialStepBody: $('tutorialStepBody'),
    tutorialDots: $('tutorialDots'),
    btnTutPrev: $('btnTutPrev'),
    btnTutNext: $('btnTutNext'),

    modalResult: $('modalResult'),
    resultTrophy: $('resultTrophy'),
    resultHeadline: $('resultHeadline'),
    resultReason: $('resultReason'),
    resBox0: $('resBox0'),
    resBox1: $('resBox1'),
    resName0: $('resName0'),
    resName1: $('resName1'),
    resScore0: $('resScore0'),
    resScore1: $('resScore1'),
    resBonus0: $('resBonus0'),
    resBonus1: $('resBonus1'),
    btnRematch: $('btnRematch'),
    btnResultExit: $('btnResultExit'),

    fxCanvas: $('fxCanvas')
  };

  // =========================================================================
  // 3종 네이비 테마 관리 (실시간 전환 + localStorage 자동 저장)
  // =========================================================================
  const THEME_ORDER = ['emerald', 'cobalt', 'burgundy'];
  const THEME_LABELS = {
    emerald: { short: '에메랄드', full: '미드나잇 에메랄드' },
    cobalt:  { short: '코발트',   full: '로열 코발트' },
    burgundy:{ short: '버건디',   full: '플럼 버건디' }
  };
  let currentThemeId = 'emerald';

  function applyTheme(themeId, announce) {
    if (!THEME_LABELS[themeId]) themeId = 'emerald';
    currentThemeId = themeId;
    document.documentElement.dataset.theme = themeId;
    try { localStorage.setItem('heungtdice_theme', themeId); } catch (_) {}

    const label = THEME_LABELS[themeId];
    if (el.btnEntryTheme) el.btnEntryTheme.textContent = `🎨 ${label.short}`;
    if (el.gameThemeLabel) el.gameThemeLabel.textContent = label.short;
    if (el.themeSegGroup) {
      el.themeSegGroup.querySelectorAll('.seg-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.themeChoice === themeId);
      });
    }
    if (scene3d && scene3d.setTheme) {
      scene3d.setTheme(themeId);
    }
    if (announce) {
      showToast(`🎨 테마 변경: ${label.full}`, 1400);
    }
  }

  function cycleTheme() {
    const nextIdx = (THEME_ORDER.indexOf(currentThemeId) + 1) % THEME_ORDER.length;
    applyTheme(THEME_ORDER[nextIdx], true);
  }

  // =========================================================================
  // 12종 직관적 SVG 족보 픽토그램 (이모지 완전 제거!)
  // =========================================================================
  const SVG_PIPS = {
    1: [[10, 10]],
    2: [[5.5, 5.5], [14.5, 14.5]],
    3: [[5.2, 5.2], [10, 10], [14.8, 14.8]],
    4: [[5.5, 5.5], [14.5, 5.5], [5.5, 14.5], [14.5, 14.5]],
    5: [[5.2, 5.2], [14.8, 5.2], [10, 10], [5.2, 14.8], [14.8, 14.8]],
    6: [[5.5, 4.8], [14.5, 4.8], [5.5, 10], [14.5, 10], [5.5, 15.2], [14.5, 15.2]]
  };

  function renderCategoryIconSvg(catId) {
    const faceMap = { aces: 1, deuces: 2, threes: 3, fours: 4, fives: 5, sixes: 6 };
    if (faceMap[catId]) {
      const n = faceMap[catId];
      const fill = n === 1 ? '#c82337' : '#1e293b';
      const r = n === 1 ? 2.8 : 1.9;
      const dots = SVG_PIPS[n].map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`).join('');
      return `<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="1" y="1" width="18" height="18" rx="4" fill="#ffffff" stroke="#8599b5" stroke-width="1.3"/>${dots}</svg>`;
    }
    if (catId === 'choice') {
      return `<svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="1" y="1" width="18" height="18" rx="4" fill="#e6edf7" stroke="#64748b" stroke-width="1.2"/>
        <circle cx="5.5" cy="5.8" r="1.8" fill="#334155"/>
        <circle cx="14.5" cy="5.8" r="1.8" fill="#334155"/>
        <circle cx="10" cy="10" r="2.0" fill="#c82337"/>
        <circle cx="5.5" cy="14.2" r="1.8" fill="#334155"/>
        <circle cx="14.5" cy="14.2" r="1.8" fill="#334155"/>
      </svg>`;
    }
    if (catId === 'fourKind') {
      return `<svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="1.2" y="1.2" width="7.6" height="7.6" rx="1.8" fill="#1e293b"/>
        <rect x="11.2" y="1.2" width="7.6" height="7.6" rx="1.8" fill="#1e293b"/>
        <rect x="1.2" y="11.2" width="7.6" height="7.6" rx="1.8" fill="#1e293b"/>
        <rect x="11.2" y="11.2" width="7.6" height="7.6" rx="1.8" fill="#1e293b"/>
        <circle cx="5" cy="5" r="1.2" fill="#fff"/>
        <circle cx="15" cy="5" r="1.2" fill="#fff"/>
        <circle cx="5" cy="15" r="1.2" fill="#fff"/>
        <circle cx="15" cy="15" r="1.2" fill="#fff"/>
      </svg>`;
    }
    if (catId === 'fullHouse') {
      return `<svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="0.8" y="2" width="5.4" height="6.6" rx="1.4" fill="#1e293b"/>
        <rect x="7.3" y="2" width="5.4" height="6.6" rx="1.4" fill="#1e293b"/>
        <rect x="13.8" y="2" width="5.4" height="6.6" rx="1.4" fill="#1e293b"/>
        <rect x="3.5" y="11.2" width="5.6" height="6.6" rx="1.4" fill="#ffffff" stroke="#1e293b" stroke-width="1.4"/>
        <rect x="10.9" y="11.2" width="5.6" height="6.6" rx="1.4" fill="#ffffff" stroke="#1e293b" stroke-width="1.4"/>
      </svg>`;
    }
    if (catId === 'sStraight') {
      return `<svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="1.2" y="13.2" width="3.8" height="5.4" rx="0.9" fill="#334155"/>
        <rect x="5.9" y="10" width="3.8" height="8.6" rx="0.9" fill="#334155"/>
        <rect x="10.6" y="6.8" width="3.8" height="11.8" rx="0.9" fill="#334155"/>
        <rect x="15.3" y="3.6" width="3.8" height="15" rx="0.9" fill="#334155"/>
      </svg>`;
    }
    if (catId === 'lStraight') {
      return `<svg viewBox="0 0 20 20" aria-hidden="true">
        <rect x="0.8" y="14" width="3" height="4.8" rx="0.8" fill="#1e293b"/>
        <rect x="4.7" y="11.2" width="3" height="7.6" rx="0.8" fill="#1e293b"/>
        <rect x="8.6" y="8.4" width="3" height="10.4" rx="0.8" fill="#1e293b"/>
        <rect x="12.5" y="5.6" width="3" height="13.2" rx="0.8" fill="#1e293b"/>
        <rect x="16.4" y="2.6" width="3" height="16.2" rx="0.8" fill="#c82337"/>
      </svg>`;
    }
    return `<svg viewBox="0 0 20 20" aria-hidden="true">
      <rect x="1" y="1" width="18" height="18" rx="4.2" fill="#c82337"/>
      <polygon points="10,3.2 12.1,7.6 17,8.2 13.4,11.6 14.3,16.4 10,14 5.7,16.4 6.6,11.6 3,8.2 7.9,7.6" fill="#ffffff"/>
    </svg>`;
  }

  // =========================================================================
  // 앱 상태
  // =========================================================================
  let currentRoom = null;
  let scene3d = null;
  let gyroOn = false;
  let lastSeenRollSeq = 0;
  let lastSeenScoreSeq = 0;
  let lastTurnKey = '';
  let lastUrgentBeepSec = -1;
  let isCommitBusy = false;
  let botTimerHandle = null;
  let timeoutRollPending = false;
  let emoteCooldownUntil = 0;
  let toastTimer = null;
  let comboBannerTimer = null;
  let tutorialStep = 0;
  let cupModeState = { shakeReady: true, canEnterShake: false, showUnloadBtn: false };

  const COMBO_LABELS = {
    yacht:     '🎉 YACHT!! 50점 대박!! 🎉',
    lStraight: '✨ 라지 스트레이트! +30점 ✨',
    sStraight: '⚡ 스몰 스트레이트! +15점 ⚡',
    fullHouse: '🏠 풀하우스 달성!',
    fourKind:  '🔥 포카드 달성!'
  };

  const TUTORIAL_STEPS = [
    {
      badge: 'STEP 1 / 5 · 공중 컵 흔들기 & 손맛 투척',
      title: '🥤 트레이 위의 컵을 흔든 뒤 휙! 던지세요',
      desc: '새 턴(0/3)이 시작되면 <b>주사위 5개가 담긴 컵</b>이 트레이 위 공중에 떠 있습니다. 화면을 잡고 흔들면 컵 안에서 주사위가 데구르르 굴러다니며, <b>일정 세기 이상</b> 흔들어 놓으면 100% 공정한 3D 물리 충돌로 던져집니다.',
      tip: '📱 스마트폰에서는 가로 모드로 잡고 상단 [📱] 버튼을 켜 폰을 흔들어 던질 수도 있어요!'
    },
    {
      badge: 'STEP 2 / 5 · 선택 모드 ↔ 다시 굴리기 완전 분리',
      title: '🎲 중앙 주사위 클릭으로 HOLD, 오른쪽 컵으로 재굴림!',
      desc: '주사위가 멈추면 리롤할 주사위들이 <b>트레이 중앙에 큼직하게 일렬 정렬</b>됩니다. 원하는 주사위를 클릭해 위쪽 <b>HOLD 5칸</b>으로 올리거나 내리세요. 이 상태에서는 바닥을 실수로 드래그해도 절대 굴러가지 않습니다!',
      tip: '🥤 다시 굴리려면 오른쪽 대기 컵(또는 [다시 굴리기 ▶] 버튼)을 누르세요! 고민되면 [↩️ HOLD 다시 고르기]로 언제든 돌아올 수 있습니다.'
    },
    {
      badge: 'STEP 3 / 5 · 1클릭 점수 기입 & 63점 보너스',
      title: '📝 왼쪽 깜빡이는 점수 칸을 한 번 눌러 즉시 기록!',
      desc: '주사위를 1번 이상 굴리면 왼쪽 족보표의 기록 가능한 빈칸이 <b>예상 점수와 함께 깜빡</b>입니다. 칸에 마우스를 올리면 해당 족보 주사위가 <b>강조 표시</b>되며, 한 번만 클릭하면 즉시 기록됩니다!',
      tip: '🏆 상단 6개(에이스~식스) 합계가 63점 이상이면 보너스 +35점이 자동 지급됩니다!'
    },
    {
      badge: 'STEP 4 / 5 · 하단 고득점 족보 & 요트',
      title: '👑 포카드 · 풀하우스 · 스트레이트 · 요트(50점)',
      desc: '<b>초이스</b>(5개 총합), <b>포카드</b>(같은 눈 4개 이상, 총합), <b>풀하우스</b>(3+2 또는 5개 동일, 총합), <b>스몰 스트레이트</b>(4연속 15점), <b>라지 스트레이트</b>(5연속 30점), 그리고 5개 모두 같은 눈이면 <b>요트 50점</b>과 화려한 폭죽이 터집니다!',
      tip: '🎨 상단의 [🎨 테마] 버튼으로 에메랄드 · 코발트 · 버건디 3가지 보드 색감을 언제든 바꿀 수 있어요!'
    },
    {
      badge: 'STEP 5 / 5 · 1:1 대전 & 실시간 관전',
      title: '🌐 방 코드 공유로 친구 대전 & 관전까지!',
      desc: '대기실은 최대 2명이 입장해 1:1 온라인 대전, AI 봇 대전(초보·중급·고급), 한 기기 2인 대전을 즐길 수 있습니다. 경기 중 <b>4자리 방 코드</b>를 친구에게 알려주면 자동으로 <b>실시간 관전 모드</b>로 합류합니다!',
      tip: '상대방이 공중에서 컵을 흔들며 간 보는 모습과 이모티콘 리액션까지 실시간으로 함께 볼 수 있습니다!'
    }
  ];

  // =========================================================================
  // 폭죽 & 색종이 캔버스 파티클 엔진
  // =========================================================================
  const fxParticles = [];
  let fxRaf = null;

  function resizeFxCanvas() {
    if (!el.fxCanvas) return;
    el.fxCanvas.width = window.innerWidth;
    el.fxCanvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resizeFxCanvas);
  resizeFxCanvas();

  function spawnConfettiBurst(count, originX, originY, isFirework) {
    const colors = ['#3fd3b8', '#63b3ff', '#ff4757', '#ffd559', '#a78bfa', '#ffffff', '#fb7185'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = isFirework ? (3.5 + Math.random() * 9.5) : (2.5 + Math.random() * 7.5);
      fxParticles.push({
        x: originX,
        y: originY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (isFirework ? 1.5 : 4.0),
        size: isFirework ? (3 + Math.random() * 4.5) : (5 + Math.random() * 6),
        color: colors[Math.floor(Math.random() * colors.length)],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        life: 1.0,
        decay: isFirework ? (0.012 + Math.random() * 0.012) : (0.008 + Math.random() * 0.008),
        shape: isFirework ? 'circle' : 'rect'
      });
    }
    if (!fxRaf) runFxLoop();
  }

  function launchYachtFireworks() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    el.screenGame.classList.remove('screen-shake');
    void el.screenGame.offsetWidth;
    el.screenGame.classList.add('screen-shake');
    setTimeout(() => el.screenGame.classList.remove('screen-shake'), 1200);

    spawnConfettiBurst(110, w * 0.55, h * 0.45, false);
    const waves = [
      [0,    w * 0.28, h * 0.30],
      [260,  w * 0.78, h * 0.28],
      [540,  w * 0.55, h * 0.22],
      [840,  w * 0.34, h * 0.48],
      [1120, w * 0.74, h * 0.46],
      [1450, w * 0.55, h * 0.34]
    ];
    waves.forEach(([delay, x, y]) => {
      setTimeout(() => {
        spawnConfettiBurst(68, x, y, true);
        spawnConfettiBurst(32, x, y, false);
      }, delay);
    });
  }

  function runFxLoop() {
    const ctx = el.fxCanvas.getContext('2d');
    ctx.clearRect(0, 0, el.fxCanvas.width, el.fxCanvas.height);

    for (let i = fxParticles.length - 1; i >= 0; i--) {
      const p = fxParticles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.16;
      p.vx *= 0.99;
      p.rot += p.vrot;
      p.life -= p.decay;

      if (p.life <= 0) {
        fxParticles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      }
      ctx.restore();
    }

    if (fxParticles.length > 0) {
      fxRaf = requestAnimationFrame(runFxLoop);
    } else {
      fxRaf = null;
    }
  }

  // =========================================================================
  // UI 유틸리티
  // =========================================================================
  function showScreen(name) {
    el.screenEntry.classList.toggle('active', name === 'entry');
    el.screenLobby.classList.toggle('active', name === 'lobby');
    el.screenGame.classList.toggle('active', name === 'game');
    if (name === 'game' && scene3d) {
      setTimeout(() => scene3d.resize(), 40);
    }
  }

  function showToast(msg, durationMs) {
    if (!el.stageToast) return;
    el.stageToast.textContent = msg;
    el.stageToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.stageToast.classList.add('hidden');
    }, durationMs || 2200);
  }

  function showComboBanner(comboId) {
    const label = COMBO_LABELS[comboId];
    if (!label) return;
    el.comboBanner.textContent = label;
    el.comboBanner.classList.toggle('is-yacht', comboId === 'yacht');
    el.comboBanner.classList.remove('hidden');
    clearTimeout(comboBannerTimer);
    comboBannerTimer = setTimeout(() => {
      el.comboBanner.classList.add('hidden');
    }, comboId === 'yacht' ? 3200 : 1850);
  }

  function copyCodeText(code) {
    if (!code) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(() => {
        showToast(`📋 방 코드 #${code} 복사 완료! 친구에게 공유하세요`);
      }).catch(() => {
        showToast(`방 코드: #${code}`);
      });
    } else {
      showToast(`방 코드: #${code}`);
    }
  }

  function canLocalControlTurn(room) {
    if (!room || !room.state || room.state.phase !== 'playing') return false;
    if (Net.role === 'spectator') return false;
    const mode = room.settings.mode;
    const turnIdx = room.state.turnIndex;

    if (mode === 'local2p') return Net.role === 'p1';
    if (mode === 'ai') return Net.role === 'p1' && turnIdx === 0;
    return Net.getMyPlayerIndex() === turnIdx;
  }

  function isBotTurnForHost(room) {
    if (!room || !room.state || room.state.phase !== 'playing') return false;
    if (room.settings.mode !== 'ai') return false;
    if (!Net.isHost(room)) return false;
    const p2 = room.players.p2;
    return room.state.turnIndex === 1 && !!(p2 && p2.isBot);
  }

  function updateGuideAndCupButtons() {
    el.btnEnterCupShake.classList.toggle('hidden', !cupModeState.canEnterShake);
    el.btnUnloadCup.classList.toggle('hidden', !cupModeState.showUnloadBtn);

    if (!currentRoom) return;
    const st = currentRoom.state;
    const p0 = currentRoom.players.p1 || { name: '1P' };
    const p1 = currentRoom.players.p2 || { name: '2P' };
    const activePlayer = st.turnIndex === 0 ? p0 : p1;
    const myCtrl = canLocalControlTurn(currentRoom);

    if (Net.role === 'spectator') {
      el.throwGuideText.textContent = `👁️ ${activePlayer.name}님의 경기를 실시간 관전 중입니다`;
      return;
    }
    if (!myCtrl) {
      el.throwGuideText.textContent = `⏳ ${activePlayer.name}님의 차례입니다`;
      return;
    }

    if (st.rollsUsed === 0) {
      el.throwGuideText.textContent = gyroOn
        ? '📱 폰을 흔들거나 화면을 드래그해 컵을 던지세요!'
        : '🥤 트레이 위의 컵을 잡고 흔든 뒤 휙! 던지세요';
    } else if (st.rollsUsed < 3) {
      if (st.held.every(Boolean)) {
        el.throwGuideText.textContent = '📝 5개 모두 고정 중! 왼쪽 점수표를 누르거나 주사위를 내려 다시 굴리세요';
      } else if (cupModeState.shakeReady) {
        el.throwGuideText.textContent = '🥤 컵이 공중에 준비됐어요! 흔들어 던지거나 [↩️ HOLD 다시 고르기]를 누르세요';
      } else {
        el.throwGuideText.textContent = '🎲 중앙 주사위를 눌러 HOLD 하거나, 오른쪽 컵(다시 굴리기 ▶)을 누르세요!';
      }
    } else {
      el.throwGuideText.textContent = '📝 3/3 완료! 왼쪽 깜빡이는 점수표 칸을 한 번 눌러 기록하세요!';
    }
  }

  // =========================================================================
  // 3D 물리 트레이 초기화
  // =========================================================================
  function ensure3DScene() {
    if (scene3d || !window.Heungtdice3D || !el.threeContainer) return;
    scene3d = window.Heungtdice3D.createScene({
      container: el.threeContainer,
      audio: AudioMgr,
      theme: currentThemeId,
      onRollStarted: () => {
        el.dragPowerHud.classList.add('hidden');
        el.btnEnterCupShake.classList.add('hidden');
        el.btnUnloadCup.classList.add('hidden');
        el.throwGuideText.textContent = '🎲 주사위가 힘차게 구르는 중...';
        clearBotTimer();
      },
      onRollSettled: async (payload) => {
        if (!currentRoom || currentRoom.state.phase !== 'playing') return;
        await Net.pushRollResult(currentRoom.state, payload);
      },
      onDieClick: async (dieIdx) => {
        if (!currentRoom || !canLocalControlTurn(currentRoom)) return;
        const st = currentRoom.state;
        if (st.rollsUsed < 1 || st.rollsUsed >= 3) return;
        if (scene3d && scene3d.isBusy()) return;
        const nextHeld = st.held.slice();
        nextHeld[dieIdx] = !nextHeld[dieIdx];
        AudioMgr.sfxHold(nextHeld[dieIdx]);
        await Net.pushHeldUpdate(nextHeld);
      },
      onCupPose: (pose) => {
        if (!currentRoom || currentRoom.state.phase !== 'playing') return;
        Net.sendCupPose(pose);
      },
      onWeakThrow: () => {
        if (currentRoom && currentRoom.state.rollsUsed >= 1 && scene3d && scene3d.isCupShakeReady()) {
          showToast('💪 조금 더 힘차게 흔들어 던지거나 [↩️ HOLD 다시 고르기]를 누르세요!', 2000);
        } else {
          showToast('💪 조금 더 힘차게 흔들어 던져주세요!', 1700);
        }
      },
      onCupModeChange: (state) => {
        cupModeState = state || { shakeReady: false, canEnterShake: false, showUnloadBtn: false };
        updateGuideAndCupButtons();
      },
      onDragVisual: (info) => {
        if (!info.active) {
          el.dragPowerHud.classList.add('hidden');
          return;
        }
        el.dragPowerHud.classList.remove('hidden');
        const pct = Math.min(100, Math.round((info.power || 0) * 100));
        el.dragPowerFill.style.width = pct + '%';
        el.dragPowerFill.classList.toggle('ready', !!info.ready);
        el.dragPowerText.textContent = info.ready
          ? '🔥 지금 놓으면 투척!'
          : '🥤 흔드는 중... 조금 더 당겨서 놓으세요!';
      }
    });
    if (currentRoom && currentRoom.state.phase === 'playing') {
      sync3DFromRoom(currentRoom);
    }
  }

  window.addEventListener('heungtdice3d-ready', ensure3DScene);

  // =========================================================================
  // 대기실 렌더링
  // =========================================================================
  function renderLobby(room) {
    el.lobbyCodeText.textContent = '#' + room.code;
    const isHost = Net.isHost(room);
    const mode = room.settings.mode;
    const botLevel = room.settings.botLevel || 'normal';
    const timeLimit = room.settings.timeLimit;

    if (room.spectatorCount > 0) {
      el.lobbySpectatorBadge.textContent = `👁️ ${room.spectatorCount}명 관전`;
      el.lobbySpectatorBadge.classList.remove('hidden');
    } else {
      el.lobbySpectatorBadge.classList.add('hidden');
    }

    const p1 = room.players.p1;
    el.seatP1Name.textContent = p1 ? p1.name : '대기 중';
    el.seatP1Status.textContent = p1 ? '준비 완료' : '빈 자리';

    const botLabelMap = { easy: '초보 봇', normal: '중급 봇', hard: '고급 봇' };
    if (mode === 'ai') {
      el.seatP2Avatar.textContent = '🤖';
      el.seatP2Tag.textContent = '2P (AI 봇)';
      el.seatP2Name.textContent = botLabelMap[botLevel] || '중급 봇';
      el.seatP2Status.textContent = '준비 완료';
      el.seatP2Status.classList.add('ready');
    } else if (mode === 'local2p') {
      el.seatP2Avatar.textContent = '👥';
      el.seatP2Tag.textContent = '2P (같은 기기)';
      el.seatP2Name.textContent = room.settings.p2LocalName || '플레이어 2';
      el.seatP2Status.textContent = '준비 완료';
      el.seatP2Status.classList.add('ready');
    } else {
      el.seatP2Avatar.textContent = '🧑‍🚀';
      el.seatP2Tag.textContent = '2P (온라인 친구)';
      if (room.players.p2) {
        el.seatP2Name.textContent = room.players.p2.name;
        el.seatP2Status.textContent = '입장 완료!';
        el.seatP2Status.classList.add('ready');
      } else {
        el.seatP2Name.textContent = '친구 대기 중...';
        el.seatP2Status.textContent = '코드 공유 필요';
        el.seatP2Status.classList.remove('ready');
      }
    }

    el.modeSegGroup.querySelectorAll('.seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
      btn.disabled = !isHost;
    });
    el.botSegGroup.querySelectorAll('.seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.bot === botLevel);
      btn.disabled = !isHost;
    });
    el.timerSegGroup.querySelectorAll('.seg-btn').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.timer) === timeLimit);
      btn.disabled = !isHost;
    });
    el.themeSegGroup.querySelectorAll('.seg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.themeChoice === currentThemeId);
    });

    el.botLevelGroup.classList.toggle('hidden', mode !== 'ai');
    el.local2pNameGroup.classList.toggle('hidden', mode !== 'local2p');
    if (document.activeElement !== el.inputLocalP2Name) {
      el.inputLocalP2Name.value = room.settings.p2LocalName || '플레이어 2';
    }
    el.inputLocalP2Name.disabled = !isHost;

    if (Net.role === 'spectator') {
      el.btnStartGame.classList.add('hidden');
      el.lobbyWaitNotice.textContent = '👁️ 관전자로 입장했습니다. 방장이 게임을 시작하면 바로 중계가 시작됩니다!';
    } else if (!isHost) {
      el.btnStartGame.classList.add('hidden');
      el.lobbyWaitNotice.textContent = '방장이 [게임 시작]을 누르길 기다리고 있습니다...';
    } else {
      el.btnStartGame.classList.remove('hidden');
      if (mode === 'online' && !room.players.p2) {
        el.btnStartGame.disabled = true;
        el.lobbyWaitNotice.textContent = `방 코드 #${room.code} 를 친구에게 알려주세요! 2명이 모이면 시작할 수 있어요.`;
      } else {
        el.btnStartGame.disabled = false;
        el.lobbyWaitNotice.textContent = '모든 준비가 끝났습니다! 아래 버튼을 눌러 바로 시작하세요.';
      }
    }
  }

  // =========================================================================
  // 메인 게임 UI 렌더링
  // =========================================================================
  function renderGame(room) {
    const st = room.state;
    const p0 = room.players.p1 || { name: '1P' };
    const p1 = room.players.p2 || { name: '2P', isBot: false };
    const t0 = Engine.computeTotals(st.scores[0]);
    const t1 = Engine.computeTotals(st.scores[1]);
    const myCtrl = canLocalControlTurn(room);
    const activePlayer = st.turnIndex === 0 ? p0 : p1;

    el.gameCodeText.textContent = room.code;
    if (room.spectatorCount > 0) {
      el.gameSpectatorCount.textContent = room.spectatorCount;
      el.gameSpectatorPill.classList.remove('hidden');
    } else {
      el.gameSpectatorPill.classList.add('hidden');
    }
    el.spectatorModeTag.classList.toggle('hidden', Net.role !== 'spectator');

    el.hudRound.textContent = st.round;
    el.hudRollsText.textContent = `${st.rollsUsed}/3`;
    const dots = el.hudRollDots.querySelectorAll('.rdot');
    dots.forEach((d, idx) => d.classList.toggle('used', idx < st.rollsUsed));

    el.sheetTurnBanner.textContent = `턴 ${st.round} / 12 · ${activePlayer.name} 차례`;
    el.turnStatusPill.classList.toggle('waiting', !myCtrl);

    if (Net.role === 'spectator') {
      el.turnStatusText.textContent = `👁️ 관전 중 · ${activePlayer.name}님 차례 (${st.rollsUsed}/3)`;
    } else if (myCtrl) {
      const turnLabel = room.settings.mode === 'local2p' ? `${activePlayer.name}님 차례!` : '내 차례!';
      if (st.rollsUsed === 0) {
        el.turnStatusText.textContent = `${turnLabel} 컵을 흔들어 던지세요 (0/3)`;
      } else if (st.rollsUsed < 3) {
        el.turnStatusText.textContent = `${turnLabel} HOLD 선택 후 재굴림 또는 점수 기입 (${st.rollsUsed}/3)`;
      } else {
        el.turnStatusText.textContent = `${turnLabel} 3/3 완료! 점수표를 선택하세요`;
      }
    } else {
      el.turnStatusText.textContent = `${activePlayer.name}님 고민 중... (${st.rollsUsed}/3)`;
    }

    renderScoreTable(room, t0, t1, myCtrl);
    sync3DFromRoom(room);
    updateGuideAndCupButtons();
    updateTimerDisplay();
  }

  function renderScoreTable(room, t0, t1, myCtrl) {
    const st = room.state;
    const p0 = room.players.p1 || { name: '1P' };
    const p1 = room.players.p2 || { name: '2P', isBot: false };

    el.scoreP0Name.textContent = p0.name;
    el.scoreP1Name.textContent = p1.name;
    el.scoreP1Avatar.textContent = p1.isBot ? '🤖' : '🧑‍🚀';
    el.thPlayer0.classList.toggle('active-turn-col', st.turnIndex === 0);
    el.thPlayer1.classList.toggle('active-turn-col', st.turnIndex === 1);

    const canSelectNow = myCtrl && st.rollsUsed >= 1 && st.phase === 'playing';
    const lastSc = st.lastScore;
    let html = '';

    const makeRow = (cat) => {
      const iconSvg = renderCategoryIconSvg(cat.id);
      let cols = '';
      for (let pIdx = 0; pIdx < 2; pIdx++) {
        const val = st.scores[pIdx][cat.id];
        const isFilled = typeof val === 'number';
        const isJust = lastSc && lastSc.playerIdx === pIdx && lastSc.catId === cat.id;

        if (isFilled) {
          const isYachtWin = cat.id === 'yacht' && val === 50;
          cols += `<td class="score-cell filled ${isJust ? 'just-scored' : ''} ${isYachtWin ? 'yacht-scored' : ''}">${val}</td>`;
        } else if (canSelectNow && st.turnIndex === pIdx) {
          const pot = Engine.scoreCategory(st.dice, cat.id);
          const cls = pot === 0 ? 'is-zero' : (pot >= 25 ? 'is-high' : '');
          const label = pot === 0 ? '0' : `+${pot}`;
          cols += `<td class="score-cell selectable ${cls}" data-cat="${cat.id}" data-player="${pIdx}" title="${cat.desc} (${pot}점 즉시 기입)">${label}</td>`;
        } else {
          cols += `<td class="score-cell"></td>`;
        }
      }
      return `<tr>
        <td><div class="cat-cell"><span class="cat-svg-icon">${iconSvg}</span><span class="cat-label-text">${cat.name}</span></div></td>
        ${cols}
      </tr>`;
    };

    Engine.ALL_CATEGORIES.filter(c => c.group === 'upper').forEach(cat => {
      html += makeRow(cat);
    });

    html += `<tr class="row-summary">
      <td><div class="cat-cell">상단 소계 (63점 목표)</div></td>
      <td class="score-cell">${t0.upperSum}/63</td>
      <td class="score-cell">${t1.upperSum}/63</td>
    </tr>`;
    html += `<tr class="row-bonus">
      <td><div class="cat-cell">보너스 (+35)</div></td>
      <td class="score-cell ${t0.bonus > 0 ? 'bonus-achieved' : ''}">${t0.bonus > 0 ? '+35 ✓' : '0'}</td>
      <td class="score-cell ${t1.bonus > 0 ? 'bonus-achieved' : ''}">${t1.bonus > 0 ? '+35 ✓' : '0'}</td>
    </tr>`;

    Engine.ALL_CATEGORIES.filter(c => c.group === 'lower').forEach(cat => {
      html += makeRow(cat);
    });

    html += `<tr class="row-total">
      <td><div class="cat-cell" style="color:#f8fafc;">총점 (TOTAL)</div></td>
      <td class="score-cell">${t0.total}</td>
      <td class="score-cell">${t1.total}</td>
    </tr>`;

    el.scoreTableBody.innerHTML = html;

    el.sheetHintFooter.textContent = canSelectNow
      ? '✨ 깜빡이는 칸을 한 번 누르면 즉시 점수가 기록됩니다!'
      : (st.rollsUsed === 0 ? '🥤 먼저 컵을 흔들어 주사위를 던지세요!' : '⏳ 상대방 차례를 지켜보는 중입니다...');
  }

  function applyDiceComboHighlight(catId) {
    if (!currentRoom || !catId) {
      if (scene3d) scene3d.setHighlightedIndices([]);
      return;
    }
    const indices = Engine.getMatchingIndices(currentRoom.state.dice, catId);
    if (scene3d) scene3d.setHighlightedIndices(indices);
  }

  function sync3DFromRoom(room) {
    ensure3DScene();
    if (!scene3d || !room) return;
    const st = room.state;
    const myCtrl = canLocalControlTurn(room);
    const hasUnheld = st.held.some(h => !h);
    scene3d.syncDisplay({
      canThrow: myCtrl && st.phase === 'playing' && st.rollsUsed < 3 && (st.rollsUsed === 0 || hasUnheld),
      canClickDice: myCtrl && st.phase === 'playing' && st.rollsUsed >= 1 && st.rollsUsed < 3,
      held: st.held,
      faces: st.dice,
      rollsUsed: st.rollsUsed
    });
  }

  // =========================================================================
  // 방 상태 업데이트 핸들러
  // =========================================================================
  function handleRoomUpdate(room) {
    if (!room) {
      showToast('방이 닫혔습니다.');
      resetToEntry();
      return;
    }

    currentRoom = room;
    const st = room.state;

    if (st.phase === 'lobby') {
      clearBotTimer();
      el.modalResult.classList.add('hidden');
      showScreen('lobby');
      renderLobby(room);
      return;
    }

    showScreen('game');
    ensure3DScene();

    if (st.phase === 'playing' && room.settings.mode === 'online' && Net.role !== 'spectator') {
      const otherSlot = Net.role === 'p1' ? 'p2' : 'p1';
      const otherP = room.players[otherSlot];
      if (otherP && otherP.online === false) {
        const myIdx = Net.getMyPlayerIndex();
        Net.abortMatchDueToDisconnect(`${otherP.name}님의 연결이 끊어져 경기가 종료되었습니다.`, myIdx);
        return;
      }
    }

    if (st.lastRoll && st.lastRoll.seq > lastSeenRollSeq) {
      const prevSeq = lastSeenRollSeq;
      lastSeenRollSeq = st.lastRoll.seq;

      const isMineJustRolled = canLocalControlTurn(room) && !isBotTurnForHost(room);
      if (!isMineJustRolled && !isBotTurnForHost(room) && prevSeq >= 0 && scene3d && st.rollsUsed > 0) {
        scene3d.playRemoteRoll(st.lastRoll);
      }

      if (timeoutRollPending && st.rollsUsed >= 1) {
        timeoutRollPending = false;
        const bestCat = Engine.chooseBestAutoCategory(st.dice, st.scores[st.turnIndex]);
        if (bestCat) {
          setTimeout(() => commitScore(bestCat), 480);
        }
      }
    }

    if (st.lastScore && st.lastScore.seq > lastSeenScoreSeq) {
      lastSeenScoreSeq = st.lastScore.seq;
      const ls = st.lastScore;
      AudioMgr.sfxPencilWrite(ls.points);

      if (ls.comboId === 'yacht') {
        AudioMgr.sfxYachtGrand();
        showComboBanner('yacht');
        launchYachtFireworks();
      } else if (ls.comboId) {
        AudioMgr.sfxCombo(ls.comboId);
        showComboBanner(ls.comboId);
        spawnConfettiBurst(55, window.innerWidth * 0.55, window.innerHeight * 0.4, false);
      }

      if (ls.bonusJustHit) {
        setTimeout(() => {
          AudioMgr.sfxBonus();
          showToast('🎁 상단 63점 돌파! 보너스 +35점 획득!', 2800);
          spawnConfettiBurst(45, window.innerWidth * 0.35, window.innerHeight * 0.35, false);
        }, 380);
      }

      applyDiceComboHighlight(null);
    }

    const turnKey = `${st.round}_${st.turnIndex}`;
    if (st.phase === 'playing' && turnKey !== lastTurnKey) {
      lastTurnKey = turnKey;
      lastUrgentBeepSec = -1;
      timeoutRollPending = false;
      AudioMgr.sfxTurnChange(canLocalControlTurn(room));
    }

    renderGame(room);

    if (st.phase === 'finished') {
      clearBotTimer();
      showResultModal(room);
      return;
    } else {
      el.modalResult.classList.add('hidden');
    }

    if (isBotTurnForHost(room)) {
      scheduleBotStep(room);
    } else {
      clearBotTimer();
    }
  }

  // =========================================================================
  // 점수 1클릭 즉시 확정
  // =========================================================================
  async function commitScore(catId) {
    if (isCommitBusy || !currentRoom) return;
    const st = currentRoom.state;
    if (st.phase !== 'playing' || st.rollsUsed < 1) return;
    if (typeof st.scores[st.turnIndex][catId] === 'number') return;

    isCommitBusy = true;
    try {
      await Net.pushScoreCommit(st, catId);
    } finally {
      isCommitBusy = false;
    }
  }

  // =========================================================================
  // 공정 AI 봇 드라이버
  // =========================================================================
  function clearBotTimer() {
    if (botTimerHandle) {
      clearTimeout(botTimerHandle);
      botTimerHandle = null;
    }
  }

  function scheduleBotStep(room) {
    clearBotTimer();
    const st = room.state;
    const botLevel = (room.players.p2 && room.players.p2.botLevel) || room.settings.botLevel || 'normal';

    if (st.rollsUsed === 0) {
      botTimerHandle = setTimeout(() => {
        if (!currentRoom || !isBotTurnForHost(currentRoom)) return;
        if (!scene3d || scene3d.isBusy()) {
          scheduleBotStep(currentRoom);
          return;
        }
        scene3d.playBotGatherAndThrow(0.75);
      }, 650);
      return;
    }

    if (st.rollsUsed < 3) {
      botTimerHandle = setTimeout(async () => {
        if (!currentRoom || !isBotTurnForHost(currentRoom)) return;
        const curSt = currentRoom.state;
        const rollsLeft = 3 - curSt.rollsUsed;
        const decision = Engine.decideBotKeep(
          curSt.dice,
          curSt.scores[1],
          curSt.scores[0],
          rollsLeft,
          botLevel
        );

        if (decision.stopEarly || decision.keep.every(Boolean)) {
          const catId = Engine.decideBotCategory(curSt.dice, curSt.scores[1], curSt.scores[0], botLevel);
          if (catId) await commitScore(catId);
          return;
        }

        const keepChanged = decision.keep.some((v, i) => v !== curSt.held[i]);
        if (keepChanged) {
          AudioMgr.sfxHold(true);
          await Net.pushHeldUpdate(decision.keep);
        }

        botTimerHandle = setTimeout(() => {
          if (!currentRoom || !isBotTurnForHost(currentRoom)) return;
          if (scene3d && !scene3d.isBusy()) {
            scene3d.playBotGatherAndThrow(0.78);
          }
        }, 520);
      }, 920);
      return;
    }

    botTimerHandle = setTimeout(async () => {
      if (!currentRoom || !isBotTurnForHost(currentRoom)) return;
      const curSt = currentRoom.state;
      const catId = Engine.decideBotCategory(curSt.dice, curSt.scores[1], curSt.scores[0], botLevel);
      if (catId) await commitScore(catId);
    }, 980);
  }

  // =========================================================================
  // 60초 / 무제한 턴 타이머 + 10초 경고 + 타임아웃 자동 진행
  // =========================================================================
  function updateTimerDisplay() {
    if (!currentRoom || currentRoom.state.phase !== 'playing') return;
    const limit = currentRoom.settings.timeLimit;
    if (!limit || limit <= 0) {
      el.hudTimer.textContent = '♾️ 무제한';
      el.hudTimer.classList.remove('urgent');
      return;
    }

    const elapsed = Math.floor((Date.now() - (currentRoom.state.turnStartedAt || Date.now())) / 1000);
    const left = Math.max(0, limit - elapsed);

    el.hudTimer.textContent = `⏱️ ${left}s`;
    const isUrgent = left <= 10 && left > 0;
    el.hudTimer.classList.toggle('urgent', isUrgent);

    if (isUrgent && left !== lastUrgentBeepSec) {
      lastUrgentBeepSec = left;
      AudioMgr.sfxTickUrgent(left);
    }

    if (left === 0 && canLocalControlTurn(currentRoom) && !isCommitBusy && !timeoutRollPending) {
      const st = currentRoom.state;
      if (st.rollsUsed === 0) {
        if (scene3d && !scene3d.isBusy()) {
          timeoutRollPending = true;
          showToast('⏱️ 시간 초과! 자동 1회 투척 후 최고 점수 칸에 기록합니다.', 2200);
          scene3d.triggerPhysicsThrow(0.72);
        }
      } else {
        const bestCat = Engine.chooseBestAutoCategory(st.dice, st.scores[st.turnIndex]);
        if (bestCat) {
          showToast('⏱️ 시간 초과! 최고 점수 칸에 자동 기록되었습니다.', 2000);
          commitScore(bestCat);
        }
      }
    }
  }
  setInterval(updateTimerDisplay, 300);

  // =========================================================================
  // 결과 모달
  // =========================================================================
  function showResultModal(room) {
    const st = room.state;
    const p0 = room.players.p1 || { name: '1P' };
    const p1 = room.players.p2 || { name: '2P' };
    const t0 = Engine.computeTotals(st.scores[0]);
    const t1 = Engine.computeTotals(st.scores[1]);

    el.resName0.textContent = p0.name;
    el.resName1.textContent = p1.name;
    el.resScore0.textContent = t0.total;
    el.resScore1.textContent = t1.total;
    el.resBonus0.textContent = `상단 ${t0.upperSum}/63 · 보너스 +${t0.bonus}`;
    el.resBonus1.textContent = `상단 ${t1.upperSum}/63 · 보너스 +${t1.bonus}`;

    el.resBox0.classList.toggle('winner', st.winnerIndex === 0);
    el.resBox1.classList.toggle('winner', st.winnerIndex === 1);

    const myIdx = Net.getMyPlayerIndex();
    if (st.abortedReason) {
      el.resultTrophy.textContent = '⚠️';
      el.resultHeadline.textContent = st.winnerIndex === myIdx ? '상대 연결 종료로 승리!' : '경기 종료';
      el.resultReason.textContent = st.abortedReason;
      AudioMgr.sfxGameEnd(st.winnerIndex === myIdx ? 'win' : 'draw');
    } else if (st.winnerIndex === 2) {
      el.resultTrophy.textContent = '🤝';
      el.resultHeadline.textContent = '극적인 무승부!';
      el.resultReason.textContent = `두 플레이어 모두 ${t0.total}점으로 동점입니다!`;
      AudioMgr.sfxGameEnd('draw');
    } else {
      const winName = st.winnerIndex === 0 ? p0.name : p1.name;
      const iWon = (room.settings.mode === 'local2p') || (myIdx === st.winnerIndex);
      el.resultTrophy.textContent = iWon ? '🏆' : '🥈';
      el.resultHeadline.textContent = `${winName} 승리!`;
      el.resultReason.textContent = `최종 점수 ${t0.total}점 vs ${t1.total}점`;
      AudioMgr.sfxGameEnd(Net.role === 'spectator' ? 'win' : (iWon ? 'win' : 'lose'));
      if (iWon) {
        spawnConfettiBurst(85, window.innerWidth * 0.5, window.innerHeight * 0.4, false);
      }
    }

    const canRematch = Net.isHost(room) && !st.abortedReason;
    el.btnRematch.classList.toggle('hidden', !canRematch);
    el.modalResult.classList.remove('hidden');
  }

  // =========================================================================
  // 이모티콘
  // =========================================================================
  function showFloatingEmote(payload) {
    if (!payload || !payload.emoteId) return;
    const meta = Engine.EMOTES.find(e => e.id === payload.emoteId) || Engine.EMOTES[0];
    AudioMgr.sfxEmote(meta.id);

    const bubble = document.createElement('div');
    bubble.className = `emote-bubble ${payload.byIdx === 0 ? 'from-p0' : 'from-p1'}`;
    bubble.innerHTML = `
      <span class="emote-bubble-icon">${meta.icon}</span>
      <div class="emote-bubble-text">
        <strong>${payload.byName || '플레이어'}</strong>
        <span>${meta.text}</span>
      </div>
    `;
    el.emoteFloatingLayer.appendChild(bubble);
    setTimeout(() => bubble.remove(), 2500);
  }

  // =========================================================================
  // 5단계 인터랙티브 튜토리얼
  // =========================================================================
  function renderTutorialStep() {
    const step = TUTORIAL_STEPS[tutorialStep];
    el.tutorialStepBody.innerHTML = `
      <span class="tut-step-badge">${step.badge}</span>
      <h3 class="tut-step-title">${step.title}</h3>
      <p class="tut-step-desc">${step.desc}</p>
      <div class="tut-tip-box">${step.tip}</div>
    `;
    el.tutorialDots.innerHTML = TUTORIAL_STEPS.map((_, i) =>
      `<span class="tut-dot ${i === tutorialStep ? 'active' : ''}"></span>`
    ).join('');
    el.btnTutPrev.disabled = tutorialStep === 0;
    el.btnTutNext.textContent = tutorialStep === TUTORIAL_STEPS.length - 1 ? '🎮 바로 플레이!' : '다음 ▶';
  }

  function openTutorial() {
    tutorialStep = 0;
    renderTutorialStep();
    el.modalTutorial.classList.remove('hidden');
  }

  function resetToEntry() {
    clearBotTimer();
    currentRoom = null;
    lastSeenRollSeq = 0;
    lastSeenScoreSeq = 0;
    lastTurnKey = '';
    el.modalResult.classList.add('hidden');
    showScreen('entry');
  }

  // =========================================================================
  // 이벤트 바인딩
  // =========================================================================
  ['pointerdown', 'keydown'].forEach(evt => {
    window.addEventListener(evt, () => AudioMgr.unlock(), { once: true, passive: true });
  });

  Net.onRoomUpdate = handleRoomUpdate;
  Net.onCupPose = (pose) => {
    if (scene3d) scene3d.setRemoteCupPose(pose);
  };
  Net.onEmote = (payload) => {
    showFloatingEmote(payload);
  };

  // 테마 선택/전환 이벤트
  el.btnEntryTheme.addEventListener('click', () => {
    AudioMgr.unlock();
    cycleTheme();
  });
  el.btnCycleTheme.addEventListener('click', () => {
    AudioMgr.unlock();
    cycleTheme();
  });
  el.themeSegGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || !btn.dataset.themeChoice) return;
    applyTheme(btn.dataset.themeChoice, false);
  });

  // 입장 화면
  el.btnCreateRoom.addEventListener('click', async () => {
    AudioMgr.unlock();
    el.entryError.textContent = '';
    el.btnCreateRoom.disabled = true;
    try {
      const nick = el.inputNickname.value.trim() || 'zl존흥진';
      try { localStorage.setItem('heungtdice_nick', nick); } catch (_) {}
      await Net.createRoom(nick);
    } finally {
      el.btnCreateRoom.disabled = false;
    }
  });

  el.btnJoinRoom.addEventListener('click', async () => {
    AudioMgr.unlock();
    el.entryError.textContent = '';
    const nick = el.inputNickname.value.trim() || 'zl존흥진';
    try { localStorage.setItem('heungtdice_nick', nick); } catch (_) {}
    el.btnJoinRoom.disabled = true;
    try {
      const res = await Net.joinRoom(el.inputRoomCode.value, nick);
      if (!res.ok) {
        el.entryError.textContent = res.error || '입장에 실패했습니다.';
      }
    } finally {
      el.btnJoinRoom.disabled = false;
    }
  });

  el.inputRoomCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') el.btnJoinRoom.click();
  });

  // 대기실 설정
  el.modeSegGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || btn.disabled) return;
    Net.updateSettings({ mode: btn.dataset.mode });
  });
  el.botSegGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || btn.disabled) return;
    Net.updateSettings({ botLevel: btn.dataset.bot });
  });
  el.timerSegGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || btn.disabled) return;
    Net.updateSettings({ timeLimit: Number(btn.dataset.timer) });
  });
  el.inputLocalP2Name.addEventListener('change', () => {
    const v = el.inputLocalP2Name.value.trim().slice(0, 12) || '플레이어 2';
    Net.updateSettings({ p2LocalName: v });
  });

  el.btnCopyLobbyCode.addEventListener('click', () => currentRoom && copyCodeText(currentRoom.code));
  el.btnCopyGameCode.addEventListener('click', () => currentRoom && copyCodeText(currentRoom.code));

  el.btnStartGame.addEventListener('click', async () => {
    AudioMgr.unlock();
    if (!currentRoom) return;
    lastSeenRollSeq = 0;
    lastSeenScoreSeq = 0;
    lastTurnKey = '';
    await Net.startMatch(currentRoom);
  });

  const handleLeave = async () => {
    await Net.leaveRoom();
    resetToEntry();
  };
  el.btnLeaveLobby.addEventListener('click', handleLeave);
  el.btnLeaveGame.addEventListener('click', handleLeave);
  el.btnResultExit.addEventListener('click', handleLeave);

  el.btnRematch.addEventListener('click', async () => {
    if (!currentRoom || !Net.isHost(currentRoom)) return;
    lastSeenRollSeq = 0;
    lastSeenScoreSeq = 0;
    lastTurnKey = '';
    el.modalResult.classList.add('hidden');
    await Net.startMatch(currentRoom);
  });

  // 점수표 1클릭 즉시 기입 & 호버 시 주사위 강조
  el.scoreTableBody.addEventListener('click', (e) => {
    const td = e.target.closest('.score-cell.selectable');
    if (!td || !currentRoom || !canLocalControlTurn(currentRoom)) return;
    const catId = td.dataset.cat;
    if (catId) commitScore(catId);
  });

  el.scoreTableBody.addEventListener('mouseover', (e) => {
    const td = e.target.closest('.score-cell.selectable');
    if (td && td.dataset.cat) {
      applyDiceComboHighlight(td.dataset.cat);
    }
  });
  el.scoreTableBody.addEventListener('mouseleave', () => {
    applyDiceComboHighlight(null);
  });

  // A안 선택 모드 → [🥤 다시 굴리기 ▶] 클릭 시 주워담기 + 공중 흔들기 진입
  el.btnEnterCupShake.addEventListener('click', () => {
    if (!scene3d || !currentRoom || !canLocalControlTurn(currentRoom)) return;
    scene3d.enterCupShakeMode();
  });

  // A안 공중 흔들기 모드 → [↩️ HOLD 다시 고르기] 클릭 시 선택 화면 복귀
  el.btnUnloadCup.addEventListener('click', () => {
    if (!scene3d || !currentRoom || !canLocalControlTurn(currentRoom)) return;
    if (scene3d.unloadCupToTray()) {
      renderGame(currentRoom);
    }
  });

  // 이모티콘 5종 (2.5초 쿨타임)
  el.emoteBar.addEventListener('click', (e) => {
    const btn = e.target.closest('.emote-btn');
    if (!btn || !currentRoom) return;
    const now = Date.now();
    if (now < emoteCooldownUntil) {
      showToast('잠시 후 다시 이모티콘을 보낼 수 있어요!', 1100);
      return;
    }
    emoteCooldownUntil = now + 2500;
    const myIdx = Net.getMyPlayerIndex();
    const senderName = myIdx === 0
      ? (currentRoom.players.p1 && currentRoom.players.p1.name) || '1P'
      : myIdx === 1
        ? (currentRoom.players.p2 && currentRoom.players.p2.name) || '2P'
        : (el.inputNickname.value.trim() || '관전자');
    Net.sendEmote(myIdx >= 0 ? myIdx : 0, senderName, btn.dataset.emote);
  });

  // 오디오 & 자이로 센서 토글
  el.btnToggleBgm.addEventListener('click', () => {
    AudioMgr.unlock();
    const on = AudioMgr.toggleBgm();
    el.btnToggleBgm.classList.toggle('active-toggle', on);
    el.btnToggleBgm.textContent = on ? '🎵' : '🔇';
    showToast(on ? '🎵 라운지 배경음 ON' : '🔇 배경음 OFF', 1300);
  });
  el.btnToggleBgm.classList.add('active-toggle');

  el.btnToggleMute.addEventListener('click', () => {
    AudioMgr.unlock();
    const muted = AudioMgr.toggleMute();
    el.btnToggleMute.textContent = muted ? '🔈' : '🔊';
    showToast(muted ? '🔇 전체 음소거' : '🔊 사운드 ON', 1300);
  });

  el.btnToggleGyro.addEventListener('click', async () => {
    AudioMgr.unlock();
    ensure3DScene();
    if (!scene3d) return;
    const next = !gyroOn;
    const res = await scene3d.setGyroEnabled(next);
    if (!res.ok) {
      gyroOn = false;
      el.btnToggleGyro.classList.remove('active-toggle');
      showToast(
        res.reason === 'denied'
          ? '📱 센서 권한이 거부되었습니다. 화면 드래그로 즐겨주세요!'
          : '📱 이 기기에서는 흔들기 센서를 지원하지 않습니다.',
        2200
      );
      return;
    }
    gyroOn = res.enabled;
    el.btnToggleGyro.classList.toggle('active-toggle', gyroOn);
    showToast(gyroOn ? '📱 흔들기 센서 ON! 컵이 공중에 떴을 때 폰을 흔들어 던지세요!' : '📱 흔들기 센서 OFF (터치 드래그)', 2000);
    updateGuideAndCupButtons();
  });

  // 튜토리얼 모달
  el.btnEntryTutorial.addEventListener('click', openTutorial);
  el.btnLobbyTutorial.addEventListener('click', openTutorial);
  el.btnGameTutorial.addEventListener('click', openTutorial);
  el.btnCloseTutorial.addEventListener('click', () => el.modalTutorial.classList.add('hidden'));
  el.btnTutPrev.addEventListener('click', () => {
    if (tutorialStep > 0) { tutorialStep--; renderTutorialStep(); }
  });
  el.btnTutNext.addEventListener('click', () => {
    if (tutorialStep < TUTORIAL_STEPS.length - 1) {
      tutorialStep++;
      renderTutorialStep();
    } else {
      el.modalTutorial.classList.add('hidden');
    }
  });

  window.addEventListener('beforeunload', () => {
    if (Net.code) Net.leaveRoom();
  });

  // 초기화: 저장된 테마·닉네임·URL 코드 복원
  try {
    const savedTheme = localStorage.getItem('heungtdice_theme');
    applyTheme(savedTheme || 'emerald', false);
  } catch (_) {
    applyTheme('emerald', false);
  }
  try {
    const savedNick = localStorage.getItem('heungtdice_nick');
    if (savedNick) el.inputNickname.value = savedNick;
  } catch (_) {}
  try {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code');
    if (codeParam && /^\d{4}$/.test(codeParam)) {
      el.inputRoomCode.value = codeParam;
    }
  } catch (_) {}
})();

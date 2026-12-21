/* ==========================================================================
   흥 아레나 (HEUNG ARENA) - 메인 애플리케이션 컨트롤러
   - 로비/대기실(10종 아바타 선착순, AI 봇 추가·제거, 방 코드, 관전)
   - 클래식(2~4인) & 듀얼(2인) PC 가로 / 모바일 세로 반응형 렌더링
   - 하스스톤식 9종 누끼 이모티콘 휠(5초 쿨타임 + AI 봇 자동 반응)
   - 자리 옆 앵커 상세 서랍(5색 자동 정렬 보유 카드 + 예약 카드 확대)
   - 고정 시드 스포트라이트 튜토리얼 (클래식 7단계 / 듀얼 8단계)
   ========================================================================== */
(function () {
  'use strict';

  const Data = window.HeungArenaData;
  const Engine = window.HeungArenaEngine;
  const AI = window.HeungArenaAI;
  const AudioMgr = window.HeungArenaAudio;
  const Net = window.HeungArenaNet;
  const Tut = window.HeungArenaTutorial;
  const ART = window.HEUNGARENA_ART || {};

  const $ = (id) => document.getElementById(id);

  const el = {
    arenaBgLayer: $('arenaBgLayer'),
    fxCanvas: $('fxCanvas'),
    screenEntry: $('screenEntry'),
    screenLobby: $('screenLobby'),
    screenGame: $('screenGame'),

    // 입장
    inputNickname: $('inputNickname'),
    entryModeSeg: $('entryModeSeg'),
    entryTimerSeg: $('entryTimerSeg'),
    btnCreateRoom: $('btnCreateRoom'),
    inputRoomCode: $('inputRoomCode'),
    btnJoinRoom: $('btnJoinRoom'),
    btnClassicTutorial: $('btnClassicTutorial'),
    btnDuelTutorial: $('btnDuelTutorial'),
    btnEntrySettings: $('btnEntrySettings'),
    entryError: $('entryError'),

    // 대기실
    lobbyModeBadge: $('lobbyModeBadge'),
    lobbyCodeText: $('lobbyCodeText'),
    btnCopyLobbyCode: $('btnCopyLobbyCode'),
    lobbySpectatorPill: $('lobbySpectatorPill'),
    btnLobbySettings: $('btnLobbySettings'),
    btnLeaveLobby: $('btnLeaveLobby'),
    lobbyHostControls: $('lobbyHostControls'),
    lobbyModeSeg: $('lobbyModeSeg'),
    lobbyTimerSeg: $('lobbyTimerSeg'),
    lobbySeatsGrid: $('lobbySeatsGrid'),
    avatarPickStatus: $('avatarPickStatus'),
    avatarPickerGrid: $('avatarPickerGrid'),
    lobbyNoticeText: $('lobbyNoticeText'),
    btnStartMatch: $('btnStartMatch'),

    // 게임 화면
    gameTitleText: $('gameTitleText'),
    gameSubText: $('gameSubText'),
    btnCopyGameCode: $('btnCopyGameCode'),
    gameCodeText: $('gameCodeText'),
    gameSpecPill: $('gameSpecPill'),
    gameSpecCount: $('gameSpecCount'),
    gameSpecRoleBadge: $('gameSpecRoleBadge'),
    turnBannerPill: $('turnBannerPill'),
    turnBannerText: $('turnBannerText'),
    turnTimerText: $('turnTimerText'),
    btnToggleLog: $('btnToggleLog'),
    btnOpenSettings: $('btnOpenSettings'),
    btnOpenRules: $('btnOpenRules'),
    btnLeaveGame: $('btnLeaveGame'),

    arenaBoardRoot: $('arenaBoardRoot'),
    oppTopSlot: $('oppTopSlot'),
    oppLeftSlot: $('oppLeftSlot'),
    oppRightSlot: $('oppRightSlot'),
    myPlayerSlot: $('myPlayerSlot'),

    // 클래식 중앙
    classicCenterWrap: $('classicCenterWrap'),
    classicGuardiansList: $('classicGuardiansList'),
    classicMarketRows: $('classicMarketRows'),
    classicBankTokens: $('classicBankTokens'),
    classicCoreConfirmBar: $('classicCoreConfirmBar'),
    classicPickedPreview: $('classicPickedPreview'),
    btnCancelCorePick: $('btnCancelCorePick'),
    btnConfirmCorePick: $('btnConfirmCorePick'),

    // 듀얼 중앙
    duelCenterWrap: $('duelCenterWrap'),
    duelGridBoard: $('duelGridBoard'),
    duelPathSvg: $('duelPathSvg'),
    duelGridCells: $('duelGridCells'),
    duelGridConfirmBar: $('duelGridConfirmBar'),
    duelPickedPreview: $('duelPickedPreview'),
    btnCancelDuelPick: $('btnCancelDuelPick'),
    btnConfirmDuelPick: $('btnConfirmDuelPick'),
    duelPrivPoolIcons: $('duelPrivPoolIcons'),
    btnDuelUsePriv: $('btnDuelUsePriv'),
    btnDuelRefill: $('btnDuelRefill'),
    duelBagCount: $('duelBagCount'),
    duelGuardiansList: $('duelGuardiansList'),
    duelMarketRows: $('duelMarketRows'),

    // 플로팅 & 모달
    logDrawer: $('logDrawer'),
    btnCloseLog: $('btnCloseLog'),
    logList: $('logList'),
    anchoredDetailPopover: $('anchoredDetailPopover'),
    emoteWheelPopover: $('emoteWheelPopover'),
    emoteCooldownLabel: $('emoteCooldownLabel'),
    emoteWheelGrid: $('emoteWheelGrid'),
    actionModalBackdrop: $('actionModalBackdrop'),
    actionModalCard: $('actionModalCard'),
    arenaToast: $('arenaToast'),

    // 튜토리얼
    tutOverlay: $('tutOverlay'),
    tutSpotHole: $('tutSpotHole'),
    tutModeTitle: $('tutModeTitle'),
    tutStepCount: $('tutStepCount'),
    btnTutRestart: $('btnTutRestart'),
    btnTutSkip: $('btnTutSkip'),
    tutFoxBubble: $('tutFoxBubble'),
    tutFoxImg: $('tutFoxImg'),
    tutBubbleTitle: $('tutBubbleTitle'),
    tutBubbleDesc: $('tutBubbleDesc'),
    tutActionHint: $('tutActionHint'),
    btnTutNextConfirm: $('btnTutNextConfirm'),

    // 설정 / 규칙 / 결과
    modalSettings: $('modalSettings'),
    btnCloseSettings: $('btnCloseSettings'),
    btnToggleBgm: $('btnToggleBgm'),
    sliderBgmVol: $('sliderBgmVol'),
    btnToggleSfx: $('btnToggleSfx'),
    sliderSfxVol: $('sliderSfxVol'),
    btnToggleVibrate: $('btnToggleVibrate'),

    modalRules: $('modalRules'),
    btnCloseRules: $('btnCloseRules'),
    rulesModalBody: $('rulesModalBody'),

    modalResult: $('modalResult'),
    resultHeadline: $('resultHeadline'),
    resultSubline: $('resultSubline'),
    resultRankingList: $('resultRankingList'),
    btnResultRematch: $('btnResultRematch'),
    btnResultExit: $('btnResultExit')
  };

  // 배경 & 고글 여우 마스코트 세팅
  if (ART.bg) el.arenaBgLayer.style.backgroundImage = `url(${ART.bg})`;
  if (ART.avatars && ART.avatars[0]) el.tutFoxImg.src = ART.avatars[0];

  // =========================================================================
  // 앱 상태
  // =========================================================================
  let entryMode = 'classic';
  let entryTimer = 60;
  let currentRoom = null;

  // 선택 중인 코어(클래식 / 듀얼)
  let classicCoreSelection = [];
  let duelGridSelection = [];
  let duelPrivilegeSelecting = false;
  let duelSunReserveTarget = null; // { tier, slotIdx, fromDeck }

  // 턴/이벤트/타이머/봇 추적
  let lastTurnSeq = -1;
  let lastEventSeq = -1;
  let lastUrgentBeepSec = -1;
  let timeoutRunning = false;
  let botTimerHandle = null;
  let emoteCooldownUntil = 0;
  let toastTimer = null;

  // 튜토리얼 상태
  let tutActive = false;
  let tutMode = 'classic'; // 'classic' | 'duel'
  let tutStepIdx = 0;      // 0-based
  let tutState = null;
  let tutSubPhase = 0;     // 듀얼 4단계: 0=리필 전, 1=리필 후 인장 사용
  let tutRaf = null;

  // =========================================================================
  // 폭죽 파티클 (승리 / 수호 정령)
  // =========================================================================
  const fxList = [];
  let fxRaf = null;
  function resizeFx() {
    el.fxCanvas.width = window.innerWidth;
    el.fxCanvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resizeFx);
  resizeFx();

  function burstConfetti(count, ox, oy) {
    const colors = ['#fde047', '#38bdf8', '#2dd4bf', '#a855f7', '#fb7185', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 7.5;
      fxList.push({
        x: ox, y: oy,
        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 3.2,
        sz: 4 + Math.random() * 5,
        col: colors[Math.floor(Math.random() * colors.length)],
        life: 1, decay: 0.011 + Math.random() * 0.008
      });
    }
    if (!fxRaf) {
      const tick = () => {
        const ctx = el.fxCanvas.getContext('2d');
        ctx.clearRect(0, 0, el.fxCanvas.width, el.fxCanvas.height);
        for (let i = fxList.length - 1; i >= 0; i--) {
          const p = fxList[i];
          p.x += p.vx; p.y += p.vy; p.vy += 0.16; p.life -= p.decay;
          if (p.life <= 0) { fxList.splice(i, 1); continue; }
          ctx.globalAlpha = p.life;
          ctx.fillStyle = p.col;
          ctx.fillRect(p.x, p.y, p.sz, p.sz * 0.7);
        }
        ctx.globalAlpha = 1;
        if (fxList.length > 0) fxRaf = requestAnimationFrame(tick);
        else fxRaf = null;
      };
      fxRaf = requestAnimationFrame(tick);
    }
  }

  // =========================================================================
  // 공통 유틸
  // =========================================================================
  function showScreen(name) {
    el.screenEntry.classList.toggle('active', name === 'entry');
    el.screenLobby.classList.toggle('active', name === 'lobby');
    el.screenGame.classList.toggle('active', name === 'game');
    closeFloatingPopovers();
  }

  function showToast(msg, ms) {
    el.arenaToast.textContent = msg;
    el.arenaToast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.arenaToast.classList.add('hidden'), ms || 2200);
  }

  function closeFloatingPopovers() {
    el.anchoredDetailPopover.classList.add('hidden');
    el.emoteWheelPopover.classList.add('hidden');
  }

  function getActiveGameState() {
    if (tutActive) return tutState;
    return currentRoom && currentRoom.game ? currentRoom.game : null;
  }

  function getMyIndex() {
    if (tutActive) return 0;
    if (!currentRoom) return -1;
    return Net.getMyPlayerIndex(currentRoom);
  }

  function isMyTurnNow(g) {
    if (!g || g.phase !== 'playing') return false;
    if (tutActive) return g.turnIndex === 0;
    if (Net.role === 'spectator') return false;
    return g.turnIndex === getMyIndex();
  }

  function clearBotTimer() {
    if (botTimerHandle) {
      clearTimeout(botTimerHandle);
      botTimerHandle = null;
    }
  }

  function resetSelections() {
    classicCoreSelection = [];
    duelGridSelection = [];
    duelPrivilegeSelecting = false;
    duelSunReserveTarget = null;
  }

  function isMobileView() {
    return window.innerWidth <= 860;
  }

  function escHtml(s) {
    return String(s || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  // =========================================================================
  // 1. 대기실 렌더링
  // =========================================================================
  function renderLobby(room) {
    const isHost = Net.isHost(room);
    const mode = room.settings.mode;
    const myIdx = Net.getMyPlayerIndex(room);

    el.lobbyModeBadge.textContent = mode === 'duel' ? '⚔️ 듀얼 모드 (2인)' : '🏛️ 클래식 모드 (2~4인)';
    el.lobbyCodeText.textContent = '#' + room.code;
    el.lobbySpectatorPill.textContent = `👁️ ${room.spectatorCount}명 관전`;
    el.lobbySpectatorPill.classList.toggle('hidden', room.spectatorCount <= 0);

    el.lobbyModeSeg.querySelectorAll('.seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.mode === mode);
      b.disabled = !isHost;
    });
    el.lobbyTimerSeg.querySelectorAll('.seg-btn').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.timer) === room.settings.timeLimit);
      b.disabled = !isHost;
    });

    // 좌석 카드 렌더링
    let seatsHtml = '';
    room.seats.forEach((seat, idx) => {
      if (seat) {
        const avInfo = Data.AVATARS[seat.avatarId] || Data.AVATARS[0];
        const avImg = (ART.avatars && ART.avatars[seat.avatarId]) || '';
        const isMe = (idx === myIdx);
        const roleTag = idx === 0 ? '방장' : (seat.isBot ? 'AI 봇' : '온라인 친구');
        seatsHtml += `
          <div class="seat-card ${isMe ? 'is-me' : ''}">
            <img class="seat-avatar-img" src="${avImg}" alt="${escHtml(avInfo.name)}" />
            <div class="seat-name">${isMe ? '나 (' + escHtml(seat.name) + ')' : escHtml(seat.name)}</div>
            <div class="seat-sub">${roleTag} · ${escHtml(avInfo.name)}</div>
            ${isHost && idx > 0 && seat.isBot ? `
              <div class="seat-bot-controls">
                <button type="button" class="seat-bot-btn" data-bot-seat="${idx}" data-bot-lvl="easy">초급</button>
                <button type="button" class="seat-bot-btn" data-bot-seat="${idx}" data-bot-lvl="normal">중급</button>
                <button type="button" class="seat-bot-btn" data-bot-seat="${idx}" data-bot-lvl="hard">고급</button>
                <button type="button" class="seat-bot-btn del" data-remove-seat="${idx}">제거</button>
              </div>` : ''}
          </div>`;
      } else {
        seatsHtml += `
          <div class="seat-card is-empty">
            <div class="seat-empty-icon">+</div>
            <div class="seat-name">빈 자리 ${idx + 1}</div>
            <div class="seat-sub">${isHost ? '친구 대기 또는 AI 추가' : '친구 입장 대기 중'}</div>
            ${isHost ? `
              <div class="seat-bot-controls">
                <button type="button" class="seat-bot-btn" data-bot-seat="${idx}" data-bot-lvl="easy">+초급 봇</button>
                <button type="button" class="seat-bot-btn" data-bot-seat="${idx}" data-bot-lvl="normal">+중급 봇</button>
                <button type="button" class="seat-bot-btn" data-bot-seat="${idx}" data-bot-lvl="hard">+고급 봇</button>
              </div>` : ''}
          </div>`;
      }
    });
    el.lobbySeatsGrid.innerHTML = seatsHtml;

    // 10종 아바타 선착순 선택 그리드 (중복 불가)
    const takenMap = {};
    room.seats.forEach((s, i) => {
      if (s) takenMap[s.avatarId] = { seatIdx: i, name: s.name };
    });
    let avHtml = '';
    Data.AVATARS.forEach(av => {
      const owner = takenMap[av.id];
      const isMine = owner && owner.seatIdx === myIdx;
      const isTakenByOther = owner && !isMine;
      const src = (ART.avatars && ART.avatars[av.id]) || '';
      avHtml += `
        <button type="button" class="avatar-pick-btn ${isMine ? 'selected' : ''} ${isTakenByOther ? 'taken' : ''}"
          data-avatar-id="${av.id}" ${isTakenByOther || Net.role === 'spectator' ? 'disabled' : ''}>
          ${isTakenByOther ? `<span class="avatar-taken-tag">${escHtml(owner.name.slice(0, 4))}</span>` : ''}
          <img src="${src}" alt="${escHtml(av.name)}" />
          <span>${escHtml(av.name)}</span>
        </button>`;
    });
    el.avatarPickerGrid.innerHTML = avHtml;

    const filledCount = room.seats.filter(Boolean).length;
    const canStart = mode === 'duel' ? filledCount === 2 : filledCount >= 2;

    if (Net.role === 'spectator') {
      el.btnStartMatch.classList.add('hidden');
      el.lobbyNoticeText.textContent = '👁️ 관전자로 입장했습니다. 방장이 시작하면 즉시 중계가 시작됩니다.';
    } else if (!isHost) {
      el.btnStartMatch.classList.add('hidden');
      el.lobbyNoticeText.textContent = '캐릭터를 선택하고 방장이 [게임 시작]을 누르길 기다려 주세요!';
    } else {
      el.btnStartMatch.classList.remove('hidden');
      el.btnStartMatch.disabled = !canStart;
      el.lobbyNoticeText.textContent = canStart
        ? `현재 ${filledCount}명 준비 완료! 바로 시작하거나 친구에게 방 코드 #${room.code} 를 공유하세요.`
        : '최소 2명(봇 포함)이 있어야 게임을 시작할 수 있습니다.';
    }
  }

  // =========================================================================
  // 2. 메인 아레나 게임 렌더링 (클래식 & 듀얼 / PC & 모바일)
  // =========================================================================
  function renderPlayerCardHtml(g, player, myIdx, variant) {
    const isMe = (player.idx === myIdx);
    const isActive = (g.phase === 'playing' && g.turnIndex === player.idx);
    const pts = Engine.getPlayerPoints(player);
    const bonuses = Engine.getPlayerBonuses(player);
    const totalCores = Engine.getTotalCores(player);
    const avSrc = (ART.avatars && ART.avatars[player.avatarId]) || '';

    // 플레이어 표기 규칙: 나 (닉네임) / 상대 1 (닉네임)
    let oppOrder = 0;
    for (let i = 0; i < g.players.length; i++) {
      const idx = ((myIdx >= 0 ? myIdx : 0) + 1 + i) % g.players.length;
      if (idx === player.idx) { oppOrder = i + 1; break; }
    }
    const labelName = isMe
      ? `나 (${escHtml(player.name)})`
      : (g.mode === 'duel' ? `상대 (${escHtml(player.name)})` : `상대 ${oppOrder} (${escHtml(player.name)})`);

    const bonusChips = Data.ELEMENTS.map(elKey => {
      const cnt = bonuses[elKey] || 0;
      return `<span class="res-pill is-bonus res-${elKey} ${cnt === 0 ? 'dim' : ''}" title="${Data.CORE_META[elKey].short} 보너스">${cnt}</span>`;
    }).join('');

    const coreList = g.mode === 'duel'
      ? ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism', 'sun']
      : ['frost', 'mystic', 'nature', 'flame', 'shadow', 'sun'];
    const coreChips = coreList.map(k => {
      const cnt = player.cores[k] || 0;
      return `<span class="res-pill is-core res-${k} ${cnt === 0 ? 'dim' : ''}" title="${Data.CORE_META[k].name}">${cnt}</span>`;
    }).join('');

    // 예약(찜) 카드 썸네일 (바닥 찜은 앞면 공개, 덱 위 비공개 찜만 뒷면+티어 표시!)
    let resHtml = '';
    for (let r = 0; r < 3; r++) {
      const entry = player.reserved[r];
      if (!entry) {
        resHtml += `<div class="res-thumb-empty"></div>`;
      } else if (entry.hidden && !isMe) {
        resHtml += `<div class="res-thumb is-hidden-card" data-open-res="${player.idx}:${r}" title="비공개 예약 카드">${entry.card.tier}성</div>`;
      } else {
        const art = (ART.cards && ART.cards[entry.card.artKey]) || '';
        const canBuy = isMe && isMyTurnNow(g) && Engine.calcPayment(player, entry.card).canBuy;
        resHtml += `<div class="res-thumb ${canBuy ? 'craftable' : ''}" data-open-res="${player.idx}:${r}" title="${escHtml(entry.card.title)}">
          <img src="${art}" alt="" />
          ${entry.card.points > 0 ? `<span class="res-thumb-pts">${entry.card.points}</span>` : ''}
        </div>`;
      }
    }

    // 듀얼 승리 조건 3종 게이지
    let gaugesHtml = '';
    if (g.mode === 'duel') {
      const cr = Engine.getPlayerCrowns(player);
      const single = Engine.getMaxSingleColorPoints(player);
      gaugesHtml = `
        <div class="victory-gauges" ${isMe ? 'id="myVictoryGauges"' : ''}>
          <div class="vg-row"><span>⭐점수</span><div class="vg-bar"><div class="vg-fill pts" style="width:${Math.min(100, pts / 20 * 100)}%"></div></div><span>${pts}/20</span></div>
          <div class="vg-row"><span>👑왕관</span><div class="vg-bar"><div class="vg-fill crowns" style="width:${Math.min(100, cr / 10 * 100)}%"></div></div><span>${cr}/10</span></div>
          <div class="vg-row"><span>💎단일</span><div class="vg-bar"><div class="vg-fill single" style="width:${Math.min(100, single / 10 * 100)}%"></div></div><span>${single}/10</span></div>
        </div>`;
    }

    if (isMe) {
      return `
        <div class="player-card my-card ${isActive ? 'active-turn' : ''}" data-player-seat="${player.idx}">
          <div class="portrait-wrap" id="myPortraitBtn" title="클릭해 감정표현 펼치기">
            <img class="portrait-img" src="${avSrc}" alt="${escHtml(player.name)}" />
            <span class="score-badge-pill">${pts}점</span>
            <span class="portrait-emote-hint">😊 표현</span>
          </div>
          <div class="player-meta" data-open-player="${player.idx}" style="cursor:pointer;">
            <div class="player-name-line">${labelName} ${isActive ? '<span class="turn-tag">· 내 턴</span>' : ''}</div>
            ${gaugesHtml}
          </div>
          <div class="my-panel-section" data-open-player="${player.idx}" style="cursor:pointer;">
            <span class="my-sec-lbl">원소 보너스 (보유 카드 ${player.cards.length}장)</span>
            <div class="res-chip-row">${bonusChips}</div>
          </div>
          <div class="my-panel-section">
            <span class="my-sec-lbl">보유 코어 (${totalCores} / 10)</span>
            <div class="res-chip-row">${coreChips}</div>
          </div>
          ${g.mode === 'duel' ? `
            <div class="my-panel-section">
              <span class="my-sec-lbl">축복 인장</span>
              <span class="priv-badge-inline">📜 ${player.privileges} / 3</span>
            </div>` : ''}
          <div class="my-panel-section" id="myReservedWrap">
            <span class="my-sec-lbl">예약 카드 (${player.reserved.length}/3)</span>
            <div class="reserved-strip">${resHtml}</div>
          </div>
        </div>`;
    }

    // 상대 패널
    return `
      <div class="player-card ${variant === 'side' ? 'side-seat' : ''} ${isActive ? 'active-turn' : ''}"
        data-player-seat="${player.idx}" data-open-player="${player.idx}">
        <div class="portrait-wrap">
          <img class="portrait-img" src="${avSrc}" alt="${escHtml(player.name)}" />
          <span class="score-badge-pill">${pts}점</span>
        </div>
        <div class="player-meta">
          <div class="player-name-line">${labelName}</div>
          ${gaugesHtml}
          <div class="mini-res-rows">
            <div class="res-chip-row">${bonusChips}</div>
            <div class="res-chip-row">${coreChips}</div>
          </div>
        </div>
        ${g.mode === 'duel' ? `<span class="priv-badge-inline">📜 ${player.privileges}</span>` : ''}
        <div class="reserved-strip">${resHtml}</div>
      </div>`;
  }

  function renderSpiritCardHtml(g, card, tier, slotIdx, myPlayer, myTurn) {
    if (!card) return `<div class="spirit-card empty-slot"></div>`;
    const art = (ART.cards && ART.cards[card.artKey]) || '';
    const canBuy = myTurn && myPlayer && Engine.calcPayment(myPlayer, card).canBuy;
    const abMeta = card.ability ? Data.ABILITY_META[card.ability] : null;
    const bonusEl = card.bonus && card.bonus !== 'wild' ? card.bonus : null;
    const bonusSymbol = bonusEl
      ? Data.CORE_META[bonusEl].symbol
      : (card.bonus === 'wild' ? '✨' : '');

    const costPips = Object.keys(card.cost || {}).map(k => {
      const q = card.cost[k];
      if (!q) return '';
      return `<span class="cost-pip res-${k}" title="${Data.CORE_META[k].name} ${q}개">${q}</span>`;
    }).join('');

    return `
      <div class="spirit-card ${canBuy ? 'craftable' : ''}" data-card-id="${card.id}" data-market-card="${tier}:${slotIdx}">
        <img src="${art}" alt="${escHtml(card.title)}" />
        <div class="card-top-overlay">
          <div class="card-pts-wrap">
            ${card.points > 0 ? `<span class="card-pts-num">${card.points}</span>` : ''}
            ${card.crowns > 0 ? `<span class="card-crowns">${'👑'.repeat(card.crowns)}</span>` : ''}
          </div>
          <div class="card-right-badges">
            ${abMeta ? `<span class="card-ability-pip" title="${abMeta.name}: ${abMeta.desc}">${abMeta.icon}</span>` : ''}
            ${bonusSymbol ? `<span class="card-bonus-gem ${bonusEl ? 'res-' + bonusEl : 'res-prism'}" title="${bonusEl ? Data.CORE_META[bonusEl].short + ' 보너스' : '속성 동조'}">${card.bonusCount > 1 ? '×2' : bonusSymbol}</span>` : ''}
          </div>
        </div>
        ${canBuy ? '<span class="craftable-pill">제작 가능</span>' : ''}
        <div class="card-cost-bar">${costPips}</div>
      </div>`;
  }

  function renderGame(g) {
    if (!g) return;
    const myIdx = getMyIndex();
    const viewBase = myIdx >= 0 ? myIdx : 0;
    const myPlayer = g.players[viewBase];
    const myTurn = isMyTurnNow(g);

    // 상단 바
    el.gameTitleText.textContent = g.mode === 'duel' ? '흥 아레나 : 듀얼' : '흥 아레나 (HEUNG ARENA)';
    el.gameSubText.textContent = g.mode === 'duel'
      ? `듀얼 모드 · 라운드 ${g.round} · 20점 / 왕관 10 / 단일 10`
      : `클래식 모드 · 라운드 ${g.round} · 목표 15점${g.finalRound ? ' (마지막 라운드!)' : ''}`;

    el.gameCodeText.textContent = tutActive ? '연습' : (currentRoom ? currentRoom.code : '0000');
    const specCnt = (!tutActive && currentRoom) ? currentRoom.spectatorCount : 0;
    el.gameSpecCount.textContent = specCnt;
    el.gameSpecPill.classList.toggle('hidden', specCnt <= 0);
    el.gameSpecRoleBadge.classList.toggle('hidden', tutActive || Net.role !== 'spectator');

    const activeP = g.players[g.turnIndex];
    el.turnBannerPill.classList.toggle('my-turn', myTurn);
    if (g.phase === 'finished') {
      el.turnBannerText.textContent = `🏆 ${g.winReason}`;
    } else if (myTurn) {
      if (duelPrivilegeSelecting) el.turnBannerText.textContent = '📜 축복 인장: 그리드에서 원하는 코어 1개를 클릭하세요!';
      else if (duelSunReserveTarget) el.turnBannerText.textContent = '☀️ 예약 완료를 위해 그리드의 태양 코어 1개를 클릭하세요!';
      else el.turnBannerText.textContent = '✨ 내 턴 · 행동을 선택하세요';
    } else {
      el.turnBannerText.textContent = `⏳ ${activeP ? activeP.name : ''}님의 턴 진행 중...`;
    }

    // 보드 루트 클래스 전환 (클래식 2~4인 자리 배치)
    const opps = [];
    for (let offset = 1; offset < g.players.length; offset++) {
      opps.push(g.players[(viewBase + offset) % g.players.length]);
    }
    const useSideOpps = g.mode === 'classic' && !isMobileView() && opps.length >= 2;
    el.arenaBoardRoot.className = `arena-board-root mode-${g.mode} ${!useSideOpps ? 'no-side-opps' : ''}`;

    // 상대 배치:
    // - 모바일 또는 듀얼 또는 2인 클래식: 모두 oppTopSlot에 가로 배치
    // - 3인 클래식 PC: 좌(9시) · 우(3시) 배치
    // - 4인 클래식 PC: 좌(9시) · 상(12시) · 우(3시) 배치
    el.oppTopSlot.innerHTML = '';
    el.oppLeftSlot.innerHTML = '';
    el.oppRightSlot.innerHTML = '';

    if (!useSideOpps) {
      el.oppTopSlot.innerHTML = opps.map(op => renderPlayerCardHtml(g, op, viewBase, 'top')).join('');
    } else if (opps.length === 2) {
      el.oppLeftSlot.innerHTML = renderPlayerCardHtml(g, opps[0], viewBase, 'side');
      el.oppRightSlot.innerHTML = renderPlayerCardHtml(g, opps[1], viewBase, 'side');
    } else {
      el.oppLeftSlot.innerHTML = renderPlayerCardHtml(g, opps[0], viewBase, 'side');
      el.oppTopSlot.innerHTML = renderPlayerCardHtml(g, opps[1], viewBase, 'top');
      el.oppRightSlot.innerHTML = renderPlayerCardHtml(g, opps[2], viewBase, 'side');
    }

    // 하단 내 패널
    el.myPlayerSlot.innerHTML = renderPlayerCardHtml(g, myPlayer, viewBase, 'me');

    // 중앙 렌더링 (클래식 vs 듀얼)
    el.classicCenterWrap.classList.toggle('hidden', g.mode !== 'classic');
    el.duelCenterWrap.classList.toggle('hidden', g.mode !== 'duel');

    if (g.mode === 'classic') {
      renderClassicCenter(g, myPlayer, myTurn);
    } else {
      renderDuelCenter(g, myPlayer, myTurn);
    }

    // 로그 업데이트
    el.logList.innerHTML = (g.logs || []).slice().reverse().map(item =>
      `<div class="log-item ${item.tag || ''}">${escHtml(item.text)}</div>`
    ).join('');

    updateTimerDisplay();

    // Pending 선택 모달 자동 오픈 (내 턴일 때만!)
    if (myTurn && g.pendingQueue && g.pendingQueue.length > 0 && !tutModalBlocked()) {
      openPendingActionModal(g, g.pendingQueue[0]);
    } else if (!el.actionModalBackdrop.dataset.manualCardModal) {
      el.actionModalBackdrop.classList.add('hidden');
    }
  }

  function tutModalBlocked() {
    return false;
  }

  function renderClassicCenter(g, myPlayer, myTurn) {
    // 수호 정령
    el.classicGuardiansList.innerHTML = (g.guardians || []).map(gd => {
      const src = (ART.guardians && ART.guardians[gd.artIdx]) || '';
      const reqs = Object.keys(gd.req || {}).map(k =>
        `<span class="g-req-pip res-${k}">${gd.req[k]}</span>`
      ).join('');
      return `
        <div class="guardian-card" title="${escHtml(gd.name)} (+${gd.points}점)">
          <img src="${src}" alt="${escHtml(gd.name)}" />
          <span class="guardian-pts">${gd.points}</span>
          <div class="guardian-req-bar">${reqs}</div>
        </div>`;
    }).join('');

    // 3×4 정령 공방 (3성 -> 2성 -> 1성)
    el.classicMarketRows.innerHTML = [3, 2, 1].map(tier => {
      const cnt = (g.decks[tier] || []).length;
      const cardsHtml = (g.market[tier] || []).map((c, idx) =>
        renderSpiritCardHtml(g, c, tier, idx, myPlayer, myTurn)
      ).join('');
      return `
        <div class="market-tier-row">
          <button type="button" class="deck-pile-btn tier-${tier}" data-deck-reserve="${tier}" title="${tier}성 덱 비공개 예약">
            <span class="deck-stars">${'★'.repeat(tier)}</span>
            <span class="deck-tier-lbl">${tier}성</span>
            <span class="deck-cnt">${cnt}장</span>
          </button>
          ${cardsHtml}
        </div>`;
    }).join('');

    // 원소 코어 공급처 (5색 + 태양)
    const pickedCounts = {};
    classicCoreSelection.forEach(c => { pickedCounts[c] = (pickedCounts[c] || 0) + 1; });

    el.classicBankTokens.innerHTML = ['frost', 'mystic', 'nature', 'flame', 'shadow', 'sun'].map(k => {
      const meta = Data.CORE_META[k];
      const rem = g.bank[k] || 0;
      const picked = pickedCounts[k] || 0;
      const isSun = k === 'sun';
      return `
        <button type="button" class="core-orb-btn ${picked > 0 ? 'picked' : ''}" data-bank-core="${k}"
          ${!myTurn || isSun || rem <= 0 ? 'disabled' : ''} title="${meta.name} (${rem}개 남음)">
          ${picked > 0 ? `<span class="core-pick-badge">+${picked}</span>` : ''}
          <div class="core-orb res-${k}">${meta.symbol}</div>
          <span class="core-orb-cnt">x${rem}</span>
        </button>`;
    }).join('');

    if (classicCoreSelection.length > 0 && myTurn) {
      el.classicCoreConfirmBar.classList.remove('hidden');
      const labels = classicCoreSelection.map(c => `<span class="res-pill is-core res-${c}">${Data.CORE_META[c].symbol} ${Data.CORE_META[c].short}</span>`).join('');
      el.classicPickedPreview.innerHTML = labels;
      // 유효성 검사
      const avail = Data.ELEMENTS.filter(k => (g.bank[k] || 0) > 0);
      const isPair = classicCoreSelection.length === 2 && classicCoreSelection[0] === classicCoreSelection[1];
      const canConfirm = isPair
        ? (g.bank[classicCoreSelection[0]] >= 4)
        : (classicCoreSelection.length >= Math.min(3, avail.length));
      el.btnConfirmCorePick.disabled = !canConfirm;
    } else {
      el.classicCoreConfirmBar.classList.add('hidden');
    }
  }

  function renderDuelCenter(g, myPlayer, myTurn) {
    // 듀얼 수호 정령 4장
    const pendingGuardian = myTurn && g.pendingQueue.length > 0 && g.pendingQueue[0].type === 'choose_duel_guardian';
    el.duelGuardiansList.innerHTML = (g.guardians || []).map(gd => {
      const src = (ART.guardians && ART.guardians[gd.artIdx]) || '';
      const ab = gd.ability ? Data.ABILITY_META[gd.ability] : null;
      return `
        <div class="guardian-card ${pendingGuardian ? 'selectable' : ''}" data-duel-guardian="${gd.id}" title="${escHtml(gd.name)}: ${escHtml(gd.desc)}">
          <img src="${src}" alt="${escHtml(gd.name)}" />
          <span class="guardian-pts">${gd.points}</span>
          <div class="guardian-ability-tag">${ab ? ab.icon + ' ' + ab.name : '⭐ 고득점'}</div>
        </div>`;
    }).join('');

    // 3·4·5 정령 공방 (3성 3장 / 2성 4장 / 1성 5장)
    el.duelMarketRows.innerHTML = [3, 2, 1].map(tier => {
      const cnt = (g.decks[tier] || []).length;
      const cardsHtml = (g.market[tier] || []).map((c, idx) =>
        renderSpiritCardHtml(g, c, tier, idx, myPlayer, myTurn)
      ).join('');
      return `
        <div class="market-tier-row">
          <button type="button" class="deck-pile-btn tier-${tier}" data-deck-reserve="${tier}" title="${tier}성 덱 비공개 예약">
            <span class="deck-stars">${'★'.repeat(tier)}</span>
            <span class="deck-tier-lbl">${tier}성</span>
            <span class="deck-cnt">${cnt}</span>
          </button>
          ${cardsHtml}
        </div>`;
    }).join('');

    // 5×5 코어 그리드
    const nextValidCells = (myTurn && !duelPrivilegeSelecting && !duelSunReserveTarget && duelGridSelection.length > 0)
      ? Engine.getNextValidDuelCells(g.grid, duelGridSelection)
      : [];
    const pendingSame = myTurn && g.pendingQueue.length > 0 && g.pendingQueue[0].type === 'take_same_color'
      ? g.pendingQueue[0].color : null;

    el.duelGridCells.innerHTML = (g.grid || []).map((coreKey, idx) => {
      if (!coreKey) return `<div class="grid-cell is-empty" data-grid-idx="${idx}"></div>`;
      const meta = Data.CORE_META[coreKey];
      const isSel = duelGridSelection.includes(idx);
      const isValidNext = nextValidCells.includes(idx);
      let isTarget = false;
      let isDimmed = false;

      if (pendingSame) {
        isTarget = (coreKey === pendingSame);
        isDimmed = !isTarget;
      } else if (duelPrivilegeSelecting) {
        isTarget = (coreKey !== 'sun');
        isDimmed = !isTarget;
      } else if (duelSunReserveTarget) {
        isTarget = (coreKey === 'sun');
        isDimmed = !isTarget;
      } else if (duelGridSelection.length > 0 && !isSel && !isValidNext) {
        isDimmed = true;
      }

      return `
        <button type="button" class="grid-cell ${isSel ? 'selected' : ''} ${isValidNext ? 'valid-next' : ''} ${isTarget ? 'target-highlight' : ''} ${isDimmed ? 'dimmed' : ''}"
          data-grid-idx="${idx}" title="${meta.name}">
          <div class="core-orb res-${coreKey}">${meta.symbol}</div>
        </button>`;
    }).join('');

    // SVG 직선 경로 하이라이트!
    if (duelGridSelection.length >= 2) {
      const sorted = duelGridSelection.slice().sort((a, b) => a - b);
      const pts = sorted.map(i => {
        const r = Math.floor(i / 5), c = i % 5;
        return `${c * 20 + 10},${r * 20 + 10}`;
      }).join(' ');
      el.duelPathSvg.innerHTML = `<polyline points="${pts}" fill="none" stroke="#7dd3fc" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.95" />`;
    } else {
      el.duelPathSvg.innerHTML = '';
    }

    // 듀얼 코어 확정 바
    if (duelGridSelection.length > 0 && myTurn) {
      el.duelGridConfirmBar.classList.remove('hidden');
      const taken = duelGridSelection.map(i => g.grid[i]);
      const same3 = taken.length === 3 && taken[0] === taken[1] && taken[1] === taken[2];
      const prism2 = taken.filter(c => c === 'prism').length >= 2;
      const warn = (same3 || prism2) ? ' <span style="color:#fda4af;">(상대 인장+1)</span>' : '';
      el.duelPickedPreview.innerHTML = taken.map(c =>
        `<span class="res-pill is-core res-${c}">${Data.CORE_META[c].symbol}</span>`
      ).join('') + warn;
      el.btnConfirmDuelPick.disabled = !Engine.isValidDuelGridSelection(g.grid, duelGridSelection);
    } else {
      el.duelGridConfirmBar.classList.add('hidden');
    }

    // 공용 축복 인장 & 버튼
    let poolHtml = '';
    for (let i = 0; i < 3; i++) {
      poolHtml += `<span class="priv-slot ${i < g.privilegesPool ? 'filled' : ''}">${i < g.privilegesPool ? '📜' : ''}</span>`;
    }
    el.duelPrivPoolIcons.innerHTML = poolHtml;
    el.duelBagCount.textContent = (g.bag || []).length;

    const canOptional = myTurn && !g.mainActionDone && (!g.pendingQueue || g.pendingQueue.length === 0);
    el.btnDuelUsePriv.disabled = !(canOptional && myPlayer && myPlayer.privileges > 0 && g.grid.some(c => c && c !== 'sun'));
    el.btnDuelUsePriv.textContent = duelPrivilegeSelecting ? '❌ 인장 취소' : `📜 인장 사용 (${myPlayer ? myPlayer.privileges : 0})`;
    el.btnDuelRefill.disabled = !(canOptional && g.bag.length > 0 && g.grid.some(c => c === null));
  }

  // =========================================================================
  // 3. 액션 실행 브리지 (실전 멀티플레이 / 튜토리얼 공통)
  // =========================================================================
  async function dispatchPlayerAction(action) {
    const g = getActiveGameState();
    if (!g || !isMyTurnNow(g)) return false;

    if (tutActive) {
      return handleTutorialAction(action);
    }

    const res = Engine.applyAction(g, action);
    if (!res.ok) {
      showToast('⚠️ ' + res.error, 2000);
      return false;
    }

    resetSelections();
    closeActionModal();
    playSoundForAction(action, res.state);
    await Net.pushGameState(res.state);
    return true;
  }

  function playSoundForAction(action, nextState) {
    if (nextState.phase === 'finished') {
      AudioMgr.playVictory();
      burstConfetti(100, window.innerWidth * 0.5, window.innerHeight * 0.42);
      return;
    }
    if (nextState.lastEvent && nextState.lastEvent.type === 'guardian') {
      AudioMgr.playGuardian();
      burstConfetti(55, window.innerWidth * 0.5, window.innerHeight * 0.3);
      return;
    }
    if (action.type === 'buy_card') AudioMgr.playCardCraft();
    else if (action.type === 'reserve_card') AudioMgr.playReserve();
    else if (action.type === 'refill_grid') AudioMgr.playRefill();
    else if (action.type === 'use_privilege') AudioMgr.playPrivilege();
    else if (action.type === 'take_cores' || action.type === 'take_grid_cores' || action.type === 'take_same_color') AudioMgr.playCorePick(2);
  }

  // =========================================================================
  // 4. 카드 제작 / 예약 선택 모달 & Pending 선택 모달
  // =========================================================================
  function closeActionModal() {
    delete el.actionModalBackdrop.dataset.manualCardModal;
    el.actionModalBackdrop.classList.add('hidden');
  }

  function openCardActionModal(g, card, opts) {
    const myPlayer = g.players[getMyIndex()];
    const myTurn = isMyTurnNow(g);
    const payCheck = myPlayer ? Engine.calcPayment(myPlayer, card) : { canBuy: false };
    const art = (ART.cards && ART.cards[card.artKey]) || '';
    const abMeta = card.ability ? Data.ABILITY_META[card.ability] : null;
    const costHtml = Object.keys(card.cost || {}).map(k =>
      `<span class="res-pill is-core res-${k}">${Data.CORE_META[k].symbol} ${Data.CORE_META[k].short} ${card.cost[k]}</span>`
    ).join('');

    const canReserve = myTurn && !opts.fromReserved && myPlayer.reserved.length < 3
      && (g.mode === 'classic' || g.grid.some(c => c === 'sun'));

    el.actionModalCard.innerHTML = `
      <div class="modal-head">
        <h2>${card.tier}성 정령 카드 · ${escHtml(card.title)}</h2>
        <button type="button" class="btn-close-x" id="btnCloseCardModal">✕</button>
      </div>
      <div class="card-preview-hero">
        <img src="${art}" alt="${escHtml(card.title)}" />
        <div class="card-hero-info">
          <h3>${card.points > 0 ? `⭐ ${card.points}점 ` : ''}${card.crowns > 0 ? '👑'.repeat(card.crowns) + ' ' : ''}${card.bonus && card.bonus !== 'wild' ? Data.CORE_META[card.bonus].short + ' 보너스 +' + (card.bonusCount || 1) : (card.bonus === 'wild' ? '✨ 속성 동조' : '')}</h3>
          <div class="res-chip-row">${costHtml}</div>
          ${abMeta ? `<p><b>${abMeta.icon} ${abMeta.name}:</b> ${abMeta.desc}</p>` : ''}
          ${!payCheck.canBuy && myTurn ? `<p style="color:#fda4af;">${escHtml(payCheck.reason || '코어가 부족합니다.')}</p>` : ''}
        </div>
      </div>
      <div class="action-modal-btns">
        <button type="button" id="btnDoBuyCard" class="btn-gold-primary" ${!myTurn || !payCheck.canBuy ? 'disabled' : ''}>🛠️ 카드 제작</button>
        ${!opts.fromReserved ? `<button type="button" id="btnDoReserveCard" class="btn-teal-secondary" ${!canReserve ? 'disabled' : ''}>🔖 ${g.mode === 'duel' ? '태양 획득 + 예약' : '카드 예약'}</button>` : ''}
      </div>
    `;

    el.actionModalBackdrop.dataset.manualCardModal = '1';
    el.actionModalBackdrop.classList.remove('hidden');

    $('btnCloseCardModal').onclick = closeActionModal;
    $('btnDoBuyCard').onclick = () => {
      dispatchPlayerAction(opts.fromReserved
        ? { type: 'buy_card', fromReserved: true, reservedIdx: opts.reservedIdx }
        : { type: 'buy_card', fromReserved: false, tier: opts.tier, slotIdx: opts.slotIdx });
    };
    const resBtn = $('btnDoReserveCard');
    if (resBtn) {
      resBtn.onclick = () => {
        if (g.mode === 'duel') {
          const suns = [];
          g.grid.forEach((c, i) => { if (c === 'sun') suns.push(i); });
          if (suns.length === 1) {
            dispatchPlayerAction({ type: 'reserve_card', tier: opts.tier, slotIdx: opts.slotIdx, fromDeck: false, sunGridIndex: suns[0] });
          } else if (suns.length > 1) {
            closeActionModal();
            resetSelections();
            duelSunReserveTarget = { tier: opts.tier, slotIdx: opts.slotIdx, fromDeck: false };
            renderGame(g);
            showToast('☀️ 코어 그리드에서 획득할 태양 코어 1개를 클릭하세요!', 2400);
          }
        } else {
          dispatchPlayerAction({ type: 'reserve_card', tier: opts.tier, slotIdx: opts.slotIdx, fromDeck: false });
        }
      };
    }
  }

  function openPendingActionModal(g, pend) {
    const player = g.players[g.turnIndex];

    if (pend.type === 'take_same_color') {
      // 그리드에서 직접 클릭하도록 모달은 숨김!
      el.actionModalBackdrop.classList.add('hidden');
      showToast(`🧲 코어 회수! 그리드에서 빛나는 ${Data.CORE_META[pend.color].name} 1개를 클릭하세요!`, 2600);
      return;
    }

    if (pend.type === 'choose_duel_guardian') {
      el.actionModalBackdrop.classList.add('hidden');
      showToast('👑 왕관 달성! 위쪽 수호 정령 4장 중 1장을 직접 선택하세요!', 2800);
      return;
    }

    if (pend.type === 'discard') {
      const selected = Engine.emptyCoreMap();
      const renderDiscardBody = () => {
        const pickedSum = Engine.ALL_CORES.reduce((s, k) => s + selected[k], 0);
        const rows = Engine.ALL_CORES.filter(k => (player.cores[k] || 0) > 0).map(k => {
          const have = player.cores[k];
          const sel = selected[k];
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;background:rgba(4,15,26,0.8);padding:7px 10px;border-radius:10px;border:1px solid var(--gold-dim);">
              <span class="res-pill is-core res-${k}">${Data.CORE_META[k].symbol} ${Data.CORE_META[k].name} (보유 ${have})</span>
              <div style="display:flex;align-items:center;gap:8px;">
                <button type="button" class="btn-mini-ghost" data-dm="-1" data-dk="${k}" ${sel <= 0 ? 'disabled' : ''}>-</button>
                <strong>${sel}</strong>
                <button type="button" class="btn-mini-gold" data-dm="1" data-dk="${k}" ${sel >= have || pickedSum >= pend.count ? 'disabled' : ''}>+</button>
              </div>
            </div>`;
        }).join('');

        el.actionModalCard.innerHTML = `
          <div class="modal-head"><h2>🗑️ 보유 코어 10개 초과 — ${pend.count}개 반환</h2></div>
          <p style="margin:0;font-size:0.8rem;color:#cfe6f7;">반환할 코어 <b>${pend.count}개</b>를 선택하세요. (${pickedSum} / ${pend.count})</p>
          <div style="display:flex;flex-direction:column;gap:6px;">${rows}</div>
          <button type="button" id="btnConfirmDiscard" class="btn-gold-primary btn-full" ${pickedSum !== pend.count ? 'disabled' : ''}>반환 확정</button>
        `;
        el.actionModalCard.querySelectorAll('[data-dk]').forEach(btn => {
          btn.onclick = () => {
            selected[btn.dataset.dk] += Number(btn.dataset.dm);
            renderDiscardBody();
          };
        });
        $('btnConfirmDiscard').onclick = () => dispatchPlayerAction({ type: 'discard_cores', cores: selected });
      };
      renderDiscardBody();
      el.actionModalBackdrop.classList.remove('hidden');
      return;
    }

    if (pend.type === 'choose_guardian') {
      const opts = g.guardians.filter(x => pend.options.includes(x.id));
      el.actionModalCard.innerHTML = `
        <div class="modal-head"><h2>✨ 방문할 수호 정령 선택 (+3점)</h2></div>
        <div class="pending-choice-grid">
          ${opts.map(gd => `
            <button type="button" class="guardian-card selectable" data-pick-cg="${gd.id}">
              <img src="${ART.guardians[gd.artIdx]}" alt="${escHtml(gd.name)}" />
              <span class="guardian-pts">${gd.points}</span>
            </button>`).join('')}
        </div>`;
      el.actionModalCard.querySelectorAll('[data-pick-cg]').forEach(b => {
        b.onclick = () => dispatchPlayerAction({ type: 'choose_guardian', guardianId: b.dataset.pickCg });
      });
      el.actionModalBackdrop.classList.remove('hidden');
      return;
    }

    if (pend.type === 'choose_wild_color') {
      const bonuses = Engine.getPlayerBonuses(player);
      const owned = Data.ELEMENTS.filter(k => bonuses[k] > 0);
      el.actionModalCard.innerHTML = `
        <div class="modal-head"><h2>✨ 속성 동조 — 연결할 원소 선택</h2></div>
        <p style="margin:0;font-size:0.8rem;color:#cfe6f7;">보유 중인 원소 보너스 중 1곳에 연결하세요.</p>
        <div class="pending-choice-grid">
          ${owned.map(k => `
            <button type="button" class="core-orb-btn" data-pick-wild="${k}">
              <div class="core-orb res-${k}">${Data.CORE_META[k].symbol}</div>
              <span class="core-orb-cnt">${Data.CORE_META[k].short}</span>
            </button>`).join('')}
        </div>`;
      el.actionModalCard.querySelectorAll('[data-pick-wild]').forEach(b => {
        b.onclick = () => dispatchPlayerAction({ type: 'choose_wild_color', color: b.dataset.pickWild });
      });
      el.actionModalBackdrop.classList.remove('hidden');
      return;
    }

    if (pend.type === 'steal_core') {
      const opp = g.players[1 - g.turnIndex];
      const avail = ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism'].filter(k => (opp.cores[k] || 0) > 0);
      el.actionModalCard.innerHTML = `
        <div class="modal-head"><h2>🧤 코어 강탈 — 빼앗을 코어 선택</h2></div>
        <p style="margin:0;font-size:0.8rem;color:#cfe6f7;">${escHtml(opp.name)}님이 보유한 코어 중 1개를 빼앗습니다 (태양 제외).</p>
        <div class="pending-choice-grid">
          ${avail.map(k => `
            <button type="button" class="core-orb-btn" data-pick-steal="${k}">
              <div class="core-orb res-${k}">${Data.CORE_META[k].symbol}</div>
              <span class="core-orb-cnt">${Data.CORE_META[k].short} (${opp.cores[k]})</span>
            </button>`).join('')}
        </div>`;
      el.actionModalCard.querySelectorAll('[data-pick-steal]').forEach(b => {
        b.onclick = () => dispatchPlayerAction({ type: 'steal_core', color: b.dataset.pickSteal });
      });
      el.actionModalBackdrop.classList.remove('hidden');
    }
  }

  // =========================================================================
  // 5. 자리 옆 앵커 상세 서랍 (5색 자동 정렬 보유 카드 + 예약 카드 확대)
  // =========================================================================
  function openAnchoredPlayerDetail(g, playerIdx, anchorEl) {
    closeFloatingPopovers();
    const player = g.players[playerIdx];
    if (!player) return;
    const isMe = (playerIdx === getMyIndex());
    const myTurn = isMyTurnNow(g);

    // 5색 자동 정렬
    const grouped = { frost: [], mystic: [], nature: [], flame: [], shadow: [] };
    (player.cards || []).forEach(c => {
      const col = c.bonus === 'wild' ? (c.assignedBonus || 'mystic') : (c.bonus || 'shadow');
      if (grouped[col]) grouped[col].push(c);
    });

    const colsHtml = Data.ELEMENTS.map(elKey => {
      const list = grouped[elKey];
      const items = list.length > 0
        ? list.map(c => `<div class="mini-owned-pill res-${elKey}">${c.points > 0 ? c.points + '점' : '0'}${c.crowns ? '👑' : ''}</div>`).join('')
        : `<span style="font-size:0.62rem;color:#64748b;">-</span>`;
      return `
        <div class="color-col-box">
          <span class="color-col-head">${Data.CORE_META[elKey].symbol} ${list.length}</span>
          ${items}
        </div>`;
    }).join('');

    const resHtml = (player.reserved || []).length > 0
      ? player.reserved.map((entry, rIdx) => {
          if (entry.hidden && !isMe) {
            return `<div class="enlarged-res-card"><div class="res-thumb is-hidden-card" style="width:52px;height:52px;">${entry.card.tier}성</div><div class="enlarged-res-info"><strong>비공개 예약 카드</strong><small>${entry.card.tier}성 덱에서 비공개로 찜한 카드입니다.</small></div></div>`;
          }
          const c = entry.card;
          const art = (ART.cards && ART.cards[c.artKey]) || '';
          const pay = isMe ? Engine.calcPayment(player, c) : { canBuy: false };
          const costPips = Object.keys(c.cost || {}).map(k => `<span class="cost-pip res-${k}">${c.cost[k]}</span>`).join('');
          return `
            <div class="enlarged-res-card">
              <img src="${art}" alt="${escHtml(c.title)}" />
              <div class="enlarged-res-info">
                <strong>${escHtml(c.title)} (${c.points}점${c.crowns ? ' · 👑×' + c.crowns : ''})</strong>
                <div class="res-chip-row">${costPips}</div>
                ${isMe ? `<button type="button" class="btn-mini-gold" data-buy-reserved="${rIdx}" ${!myTurn || !pay.canBuy ? 'disabled' : ''}>🛠️ 예약 카드 제작</button>` : ''}
              </div>
            </div>`;
        }).join('')
      : `<div style="font-size:0.74rem;color:var(--ink-muted);text-align:center;padding:4px;">예약 중인 카드가 없습니다.</div>`;

    el.anchoredDetailPopover.innerHTML = `
      <div class="pop-head">
        <strong>${escHtml(player.name)} · 보유 카드 (${player.cards.length}장)</strong>
        <button type="button" class="btn-close-x" id="btnCloseAnchoredPop">✕</button>
      </div>
      <div class="color-sorted-grid">${colsHtml}</div>
      <div style="font-size:0.74rem;font-weight:800;color:var(--gold-hi);margin-bottom:5px;">🔖 예약 카드 (${player.reserved.length}/3)</div>
      <div class="enlarged-reserved-list">${resHtml}</div>
    `;

    el.anchoredDetailPopover.classList.remove('hidden');
    positionPopoverNear(el.anchoredDetailPopover, anchorEl);

    $('btnCloseAnchoredPop').onclick = () => el.anchoredDetailPopover.classList.add('hidden');
    el.anchoredDetailPopover.querySelectorAll('[data-buy-reserved]').forEach(btn => {
      btn.onclick = () => {
        el.anchoredDetailPopover.classList.add('hidden');
        dispatchPlayerAction({ type: 'buy_card', fromReserved: true, reservedIdx: Number(btn.dataset.buyReserved) });
      };
    });
  }

  function positionPopoverNear(popEl, anchorEl) {
    const r = anchorEl ? anchorEl.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight / 2, right: window.innerWidth / 2, bottom: window.innerHeight / 2, width: 0, height: 0 };
    const pw = popEl.offsetWidth || 300;
    const ph = popEl.offsetHeight || 240;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = r.right + 10;
    let top = r.top;
    if (left + pw > vw - 10) left = r.left - pw - 10;
    if (left < 10) left = Math.max(10, Math.min(vw - pw - 10, r.left + (r.width - pw) / 2));
    if (top + ph > vh - 10) top = r.top - ph - 10;
    if (top < 50) top = Math.max(50, vh - ph - 12);

    popEl.style.left = Math.round(left) + 'px';
    popEl.style.top = Math.round(top) + 'px';
  }

  // =========================================================================
  // 6. 하스스톤식 9종 이모티콘 휠 (5초 쿨타임 + 봇 자동 반응)
  // =========================================================================
  function openEmoteWheel(anchorEl) {
    if (tutActive || Net.role === 'spectator') return;
    const wasOpen = !el.emoteWheelPopover.classList.contains('hidden');
    closeFloatingPopovers();
    if (wasOpen) return;

    const rem = Math.max(0, Math.ceil((emoteCooldownUntil - Date.now()) / 1000));
    el.emoteCooldownLabel.textContent = rem > 0 ? `${rem}초 후 사용 가능` : '클릭해 전송';
    el.emoteWheelGrid.innerHTML = Data.EMOTES.map(em => `
      <button type="button" class="emote-pick-btn" data-send-emote="${em.id}" ${rem > 0 ? 'disabled' : ''} title="${em.label}">
        <img src="${(ART.emotes && ART.emotes[em.id]) || ''}" alt="${em.label}" />
      </button>
    `).join('');

    el.emoteWheelPopover.classList.remove('hidden');
    positionPopoverNear(el.emoteWheelPopover, anchorEl);
  }

  function showEmoteOnPlayer(playerIdx, emoteId) {
    const seat = el.arenaBoardRoot.querySelector(`[data-player-seat="${playerIdx}"] .portrait-wrap`);
    if (!seat) return;
    const src = (ART.emotes && ART.emotes[emoteId]) || '';
    if (!src) return;
    AudioMgr.playEmote();
    const sticker = document.createElement('div');
    sticker.className = 'emote-pop-sticker';
    sticker.innerHTML = `<img src="${src}" alt="" />`;
    seat.appendChild(sticker);
    setTimeout(() => sticker.remove(), 2650);
  }

  // =========================================================================
  // 7. 방 상태 업데이트 · AI 봇 드라이버 · 타이머 초과 랜덤 자동 행동
  // =========================================================================
  function handleRoomUpdate(room) {
    if (tutActive) return;
    if (!room) {
      showToast('방이 닫혔습니다.');
      resetToEntry();
      return;
    }
    currentRoom = room;

    if (room.phase === 'lobby' || !room.game) {
      clearBotTimer();
      el.modalResult.classList.add('hidden');
      showScreen('lobby');
      renderLobby(room);
      return;
    }

    showScreen('game');
    const g = room.game;

    // 턴 변화 감지 -> 알림음
    if (g.turnSeq !== lastTurnSeq) {
      lastTurnSeq = g.turnSeq;
      lastUrgentBeepSec = -1;
      timeoutRunning = false;
      resetSelections();
      if (g.phase === 'playing' && isMyTurnNow(g)) {
        AudioMgr.playTurnStart();
      }
    }

    // 이벤트 감지 -> 효과음 & AI 봇 상황 반응 이모티콘!
    if (g.lastEvent && g.lastEvent.seq > lastEventSeq) {
      lastEventSeq = g.lastEvent.seq;
      const ev = g.lastEvent;
      if (ev.type === 'guardian') {
        AudioMgr.playGuardian();
        burstConfetti(48, window.innerWidth * 0.5, window.innerHeight * 0.3);
        maybeTriggerBotEmote(g, ev.playerIdx, 'guardian_got');
      } else if (ev.type === 'steal') {
        maybeTriggerBotEmote(g, ev.fromIdx, 'stolen');
      } else if (ev.type === 'win') {
        AudioMgr.playVictory();
        burstConfetti(110, window.innerWidth * 0.5, window.innerHeight * 0.4);
      }
    }

    renderGame(g);

    if (g.phase === 'finished') {
      clearBotTimer();
      openResultModal(g);
      return;
    } else {
      el.modalResult.classList.add('hidden');
    }

    // 방장이 현재 턴 AI 봇을 구동
    const activeP = g.players[g.turnIndex];
    if (Net.isHost(room) && activeP && activeP.isBot) {
      scheduleBotTurn(g, activeP);
    } else {
      clearBotTimer();
    }
  }

  function maybeTriggerBotEmote(g, subjectIdx, evType) {
    if (!Net.isHost(currentRoom) || Math.random() > 0.55) return;
    const bots = g.players.filter(p => p.isBot);
    if (bots.length === 0) return;
    const actor = bots.find(b => b.idx === subjectIdx) || bots[0];
    const reactType = actor.idx === subjectIdx ? evType : 'opp_guardian';
    const emId = AI.pickBotReactionEmote(reactType);
    setTimeout(() => {
      Net.sendEmote(actor.idx, actor.name, emId);
    }, 520);
  }

  function scheduleBotTurn(g, botPlayer) {
    clearBotTimer();
    botTimerHandle = setTimeout(async () => {
      if (!currentRoom || !currentRoom.game || currentRoom.game.phase !== 'playing') return;
      const curG = currentRoom.game;
      const curP = curG.players[curG.turnIndex];
      if (!curP || !curP.isBot) return;

      const act = AI.chooseAction(curG, botPlayer.botLevel || 'normal');
      if (!act) return;
      const res = Engine.applyAction(curG, act);
      if (res.ok) {
        playSoundForAction(act, res.state);
        await Net.pushGameState(res.state);
      } else {
        const fallback = Engine.executeRandomValidAction(curG);
        await Net.pushGameState(fallback);
      }
    }, 820);
  }

  function updateTimerDisplay() {
    const g = getActiveGameState();
    if (!g || g.phase !== 'playing') return;
    if (tutActive || !g.timeLimit || g.timeLimit <= 0) {
      el.turnTimerText.textContent = tutActive ? '튜토리얼' : '♾️';
      el.turnTimerText.classList.remove('urgent');
      return;
    }
    const elapsed = Math.floor((Date.now() - (g.turnStartedAt || Date.now())) / 1000);
    const left = Math.max(0, g.timeLimit - elapsed);
    const mm = Math.floor(left / 60);
    const ss = String(left % 60).padStart(2, '0');
    el.turnTimerText.textContent = `${mm}:${ss}`;

    const isUrgent = left <= 10 && left > 0;
    el.turnTimerText.classList.toggle('urgent', isUrgent);
    if (isUrgent && left !== lastUrgentBeepSec && isMyTurnNow(g)) {
      lastUrgentBeepSec = left;
      AudioMgr.playTimerUrgent();
    }

    if (left === 0 && isMyTurnNow(g) && !timeoutRunning) {
      timeoutRunning = true;
      showToast('⏱️ 제한 시간 초과! 랜덤 유효 행동이 자동 실행됩니다.', 2200);
      const nextState = Engine.executeRandomValidAction(g);
      resetSelections();
      closeActionModal();
      Net.pushGameState(nextState);
    }
  }
  setInterval(updateTimerDisplay, 300);

  function openResultModal(g) {
    el.resultHeadline.textContent = g.winReason || '경기 종료!';
    el.resultSubline.textContent = g.mode === 'duel'
      ? `총 ${g.round}라운드 듀얼 결투 결과`
      : `총 ${g.round}라운드 클래식 결투 결과`;

    const ranked = g.players.slice().sort((a, b) => {
      const wa = g.winnerIndices.includes(a.idx) ? 1 : 0;
      const wb = g.winnerIndices.includes(b.idx) ? 1 : 0;
      if (wb !== wa) return wb - wa;
      const dp = Engine.getPlayerPoints(b) - Engine.getPlayerPoints(a);
      if (dp !== 0) return dp;
      return a.cards.length - b.cards.length;
    });

    el.resultRankingList.innerHTML = ranked.map((p, idx) => {
      const isWin = g.winnerIndices.includes(p.idx);
      const pts = Engine.getPlayerPoints(p);
      const cr = g.mode === 'duel' ? ` · 👑${Engine.getPlayerCrowns(p)} · 단일${Engine.getMaxSingleColorPoints(p)}` : '';
      return `
        <div class="rank-row ${isWin ? 'winner' : ''}">
          <span>${isWin ? '🏆' : (idx + 1) + '위'} ${escHtml(p.name)}</span>
          <span>⭐ ${pts}점 · 카드 ${p.cards.length}장${cr}</span>
        </div>`;
    }).join('');

    const canRematch = !tutActive && currentRoom && Net.isHost(currentRoom);
    el.btnResultRematch.classList.toggle('hidden', !canRematch);
    el.modalResult.classList.remove('hidden');
  }

  // =========================================================================
  // 8. 고정 시드 스포트라이트 튜토리얼 엔진 (클래식 7단계 / 듀얼 8단계)
  // =========================================================================
  function startTutorial(mode) {
    AudioMgr.unlock();
    clearBotTimer();
    tutActive = true;
    tutMode = mode === 'duel' ? 'duel' : 'classic';
    tutStepIdx = 0;
    tutSubPhase = 0;
    resetSelections();

    const nick = el.inputNickname.value.trim() || 'zl존흥진';
    tutState = tutMode === 'duel'
      ? Tut.createDuelTutorialState(nick)
      : Tut.createClassicTutorialState(nick);

    showScreen('game');
    el.tutModeTitle.textContent = tutMode === 'duel' ? '듀얼 튜토리얼' : '클래식 튜토리얼';
    el.tutOverlay.classList.remove('hidden');
    renderGame(tutState);
    applyTutorialStepUI();
    startTutorialLoop();
  }

  function getCurTutStep() {
    const arr = tutMode === 'duel' ? Tut.DUEL_STEPS : Tut.CLASSIC_STEPS;
    return arr[tutStepIdx] || null;
  }

  function applyTutorialStepUI() {
    const step = getCurTutStep();
    if (!step) return;
    el.tutStepCount.textContent = `${step.step} / ${step.total}`;
    el.tutBubbleTitle.textContent = step.title;
    el.tutBubbleDesc.innerHTML = step.desc;
    el.tutActionHint.textContent = step.confirmOnly ? '' : (step.hint || '');
    el.btnTutNextConfirm.classList.toggle('hidden', !step.confirmOnly);
    updateTutorialSpotlight();
  }

  function advanceTutorialStep() {
    const arr = tutMode === 'duel' ? Tut.DUEL_STEPS : Tut.CLASSIC_STEPS;
    tutStepIdx += 1;
    tutSubPhase = 0;
    if (tutStepIdx >= arr.length) {
      finishTutorial();
      return;
    }

    // 다음 단계로 넘어가기 전, 내 턴 유지 및 시나리오 보정
    tutState.turnIndex = 0;
    tutState.mainActionDone = false;

    if (tutMode === 'classic' && tutStepIdx === 6) {
      // 7단계 준비: 서리 보너스 2개 + 신비 보너스 3개 + 점수 10점이 된 상황으로 연출하여
      // [얼음 다리(+2점, 서리+1)] 제작 시 별빛 여우 수호령(+3점) 자동 방문 -> 정확히 15점 승리!
      const me = tutState.players[0];
      me.cards.push(
        Tut.makeCard('TC_H1', 1, 'frost',  2, 0, null, {}, '빙결 동굴'),
        Tut.makeCard('TC_H2', 1, 'mystic', 2, 0, null, {}, '신비 사당'),
        Tut.makeCard('TC_H3', 2, 'mystic', 3, 0, null, {}, '별빛 서고'),
        Tut.makeCard('TC_H4', 2, 'mystic', 2, 0, null, {}, '자수정 관문')
      );
      me.cores.frost = 3;
      me.cores.mystic = 2;
    }

    if (tutMode === 'duel' && tutStepIdx === 3) {
      // 4단계 준비: 내 인장 1개 확보해서 리필 -> 내 인장 사용 연속 체험 가능하게!
      tutState.players[0].privileges = Math.max(1, tutState.players[0].privileges);
      if (tutState.bag.length < 4) tutState.bag.push('frost', 'mystic', 'nature', 'flame');
    }

    if (tutMode === 'duel' && tutStepIdx === 7) {
      // 8단계 준비: 예약해 둔 3성 [서리 부유성(+5점, 서리)] 제작 시 서리 단일 점수 10점 달성해 즉시 승리!
      const me = tutState.players[0];
      me.cards.push(
        Tut.makeCard('TD_H1', 2, 'frost', 4, 0, null, {}, '빙하 회랑')
      );
      me.cores.frost = Math.max(me.cores.frost, 2);
      me.cores.flame = Math.max(me.cores.flame, 2);
      me.cores.mystic = Math.max(me.cores.mystic, 1);
    }

    renderGame(tutState);
    applyTutorialStepUI();
  }

  function handleTutorialAction(action) {
    const step = getCurTutStep();
    if (!step) return false;
    if (step.confirmOnly) {
      showToast('💡 안내 말풍선의 [다음으로 ▶] 버튼을 눌러 주세요!', 1600);
      return false;
    }

    // 단계별 액션 검증 (엉뚱한 행동 차단)
    if (tutMode === 'classic') {
      if (step.step === 2 && (action.type !== 'take_cores' || action.colors.length !== 3)) {
        showToast('💡 서로 다른 색 코어 3개를 골라 확정해 주세요!', 1800);
        return false;
      }
      if (step.step === 3 && (action.type !== 'take_cores' || action.colors.length !== 2 || action.colors[0] !== action.colors[1])) {
        showToast('💡 4개 이상 남은 같은 색 코어(예: 화염)를 2번 눌러 확정해 주세요!', 1900);
        return false;
      }
      if (step.step === 4 && (action.type !== 'buy_card' || action.fromReserved)) {
        showToast('💡 빛나는 1성 [서리 옹달샘] 카드를 눌러 제작해 보세요!', 1800);
        return false;
      }
      if (step.step === 5 && action.type !== 'reserve_card') {
        showToast('💡 [초록 계곡] 카드를 눌러 [카드 예약]을 선택해 보세요!', 1800);
        return false;
      }
      if (step.step === 6 && (action.type !== 'buy_card' || !action.fromReserved)) {
        showToast('💡 내 패널의 예약 카드 썸네일을 눌러 태양 코어로 제작해 보세요!', 1900);
        return false;
      }
      if (step.step === 7 && action.type !== 'buy_card') {
        showToast('💡 2성 [얼음 다리] 카드를 제작해 수호 정령 방문과 15점을 달성하세요!', 1900);
        return false;
      }
    } else {
      // 듀얼 8단계 검증
      if (step.step === 2 && (action.type !== 'take_grid_cores' || action.indices.length < 2)) {
        showToast('💡 그리드에서 직선 인접 2~3개 코어를 골라 획득해 보세요!', 1800);
        return false;
      }
      if (step.step === 3) {
        const cols = (action.indices || []).map(i => tutState.grid[i]);
        const same3 = cols.length === 3 && cols[0] === cols[1] && cols[1] === cols[2];
        const prism2 = cols.filter(c => c === 'prism').length >= 2;
        if (action.type !== 'take_grid_cores' || (!same3 && !prism2)) {
          showToast('💡 둘째 줄 화염 코어 3개를 직선으로 골라 인장 이동을 체험해 보세요!', 2000);
          return false;
        }
      }
      if (step.step === 4) {
        if (tutSubPhase === 0 && action.type !== 'refill_grid') {
          showToast('💡 먼저 [🔄 코어 채우기] 버튼을 눌러 리필을 체험해 보세요!', 1800);
          return false;
        }
        if (tutSubPhase === 1 && action.type !== 'use_privilege') {
          showToast('💡 이제 [📜 인장 사용]을 누르고 그리드 코어 1개를 골라 보세요!', 1800);
          return false;
        }
      }
      if (step.step === 5 && action.type !== 'reserve_card') {
        showToast('💡 3성 [서리 부유성] 카드를 눌러 태양 코어와 함께 예약해 보세요!', 1900);
        return false;
      }
      if (step.step === 6 && action.type !== 'buy_card') {
        showToast('💡 1성 [불씨 화덕]을 제작해 ⚡추가 행동을 발동해 보세요!', 1800);
        return false;
      }
      if (step.step === 7 && action.type !== 'buy_card' && action.type !== 'choose_duel_guardian' && action.type !== 'steal_core') {
        showToast('💡 [신비 사당]을 제작한 뒤 수호 정령을 골라 주세요!', 1800);
        return false;
      }
      if (step.step === 8 && (action.type !== 'buy_card' || !action.fromReserved)) {
        showToast('💡 내 예약 카드 [서리 부유성]을 제작해 즉시 승리를 달성하세요!', 1900);
        return false;
      }
    }

    const res = Engine.applyAction(tutState, action);
    if (!res.ok) {
      showToast('⚠️ ' + res.error, 1800);
      return false;
    }

    tutState = res.state;
    resetSelections();
    closeActionModal();
    playSoundForAction(action, tutState);

    // 듀얼 4단계는 리필 -> 인장 사용 2단 서브스텝!
    if (tutMode === 'duel' && step.step === 4 && tutSubPhase === 0) {
      tutSubPhase = 1;
      renderGame(tutState);
      showToast('🔄 리필 완료! 이제 [📜 인장 사용]을 눌러 코어 1개를 가져오세요!', 2400);
      updateTutorialSpotlight();
      return true;
    }

    // Pending(수호 정령 선택, 강탈 등)이 남았으면 현재 단계 유지하고 마저 처리
    if (tutState.pendingQueue && tutState.pendingQueue.length > 0) {
      tutState.turnIndex = 0;
      renderGame(tutState);
      updateTutorialSpotlight();
      return true;
    }

    // 마지막 단계에서 승리 달성 시 완료!
    if (tutState.phase === 'finished' || step.step === step.total) {
      renderGame(tutState);
      finishTutorial();
      return true;
    }

    // 클래식 5단계(예약) 완료 직후에는 바로 6단계로, 턴은 항상 나(0) 유지
    tutState.turnIndex = 0;
    advanceTutorialStep();
    return true;
  }

  function finishTutorial() {
    stopTutorialLoop();
    el.tutOverlay.classList.add('hidden');
    AudioMgr.playVictory();
    burstConfetti(100, window.innerWidth * 0.5, window.innerHeight * 0.4);
    el.resultHeadline.textContent = tutMode === 'duel' ? '🎉 듀얼 튜토리얼 완주!' : '🎉 클래식 튜토리얼 완주!';
    el.resultSubline.textContent = '이제 흥 아레나의 모든 핵심 규칙을 마스터했습니다! 실전 대결을 시작해 보세요.';
    el.resultRankingList.innerHTML = `<div class="rank-row winner"><span>🦊 고글 여우 루미의 칭찬</span><span>100점 마스터!</span></div>`;
    el.btnResultRematch.classList.add('hidden');
    el.modalResult.classList.remove('hidden');
  }

  function exitTutorial() {
    tutActive = false;
    tutState = null;
    stopTutorialLoop();
    el.tutOverlay.classList.add('hidden');
    el.modalResult.classList.add('hidden');
    resetToEntry();
  }

  function updateTutorialSpotlight() {
    if (!tutActive || el.tutOverlay.classList.contains('hidden')) return;
    const step = getCurTutStep();
    if (!step) return;

    // Pending 수호 정령 선택 중이면 듀얼 수호 정령 패널 강조!
    let sel = step.selector;
    if (tutState && tutState.pendingQueue.length > 0 && tutState.pendingQueue[0].type === 'choose_duel_guardian') {
      sel = '#duelGuardiansList';
    }
    const target = document.querySelector(sel);
    if (!target || !el.actionModalBackdrop.classList.contains('hidden')) {
      el.tutSpotHole.classList.add('dim-only');
      return;
    }
    const r = target.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) {
      el.tutSpotHole.classList.add('dim-only');
      return;
    }
    el.tutSpotHole.classList.remove('dim-only');
    const pad = 6;
    el.tutSpotHole.style.left = Math.round(Math.max(4, r.left - pad)) + 'px';
    el.tutSpotHole.style.top = Math.round(Math.max(4, r.top - pad)) + 'px';
    el.tutSpotHole.style.width = Math.round(r.width + pad * 2) + 'px';
    el.tutSpotHole.style.height = Math.round(r.height + pad * 2) + 'px';

    // 여우 말풍선 자동 배치 (스포트라이트 안 가리도록!)
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const bw = el.tutFoxBubble.offsetWidth || 340;
    const bh = el.tutFoxBubble.offsetHeight || 96;
    let bx = r.left + (r.width - bw) / 2;
    let by = r.top - bh - 16;
    if (by < 48) by = r.bottom + 14;
    if (by + bh > vh - 10) by = Math.max(48, vh - bh - 12);
    bx = Math.max(8, Math.min(vw - bw - 8, bx));

    el.tutFoxBubble.style.left = Math.round(bx) + 'px';
    el.tutFoxBubble.style.top = Math.round(by) + 'px';
  }

  function startTutorialLoop() {
    stopTutorialLoop();
    const tick = () => {
      if (!tutActive) return;
      updateTutorialSpotlight();
      tutRaf = requestAnimationFrame(tick);
    };
    tutRaf = requestAnimationFrame(tick);
  }

  function stopTutorialLoop() {
    if (tutRaf) { cancelAnimationFrame(tutRaf); tutRaf = null; }
  }

  // =========================================================================
  // 9. 설정 & 규칙 요약 모달
  // =========================================================================
  function syncSettingsUI() {
    el.btnToggleBgm.textContent = AudioMgr.bgmMuted ? 'OFF' : 'ON';
    el.sliderBgmVol.value = Math.round(AudioMgr.bgmVolume * 100);
    el.btnToggleSfx.textContent = AudioMgr.sfxMuted ? 'OFF' : 'ON';
    el.sliderSfxVol.value = Math.round(AudioMgr.sfxVolume * 100);
    el.btnToggleVibrate.textContent = AudioMgr.vibrateEnabled ? 'ON' : 'OFF';
  }

  function openRulesModal() {
    const g = getActiveGameState();
    const isDuel = g && g.mode === 'duel';
    el.rulesModalBody.innerHTML = isDuel ? `
      <div class="rule-box"><strong>🏆 듀얼 즉시 승리 조건 3종 (하나만 달성!)</strong>점수 20점 / 왕관 10개 / 단일 원소 카드 점수 합 10점 중 먼저 달성하면 턴 종료 시 즉시 승리!</div>
      <div class="rule-box"><strong>🧩 선택 행동 (원하는 만큼)</strong>축복 인장 사용(그리드 태양 제외 코어 1개) · 코어 채우기 리필(상대에게 축복 인장 1개 지급)</div>
      <div class="rule-box"><strong>⚔️ 필수 행동 (1가지)</strong>5×5 그리드 직선 인접 1~3개 획득(태양 불가, 같은 색 3개·프리즘 2개 시 상대 인장 +1) / 태양 코어 + 카드 예약 / 카드 제작(특수 능력 즉시 발동)</div>
      <div class="rule-box"><strong>👑 수호 정령 &amp; 속성 동조</strong>왕관 3·6개 도달 시 수호 정령 4장 중 1장 선택(고유 능력 발동). 속성 동조 카드는 보유 원소 보너스가 1개 이상일 때만 제작 가능!</div>
    ` : `
      <div class="rule-box"><strong>🏆 클래식 승리 조건</strong>먼저 15점에 도달하면 그 라운드 마지막 플레이어까지 진행 후 최고 점수자 승리! (동점 시 제작 카드 수가 적은 쪽 승리)</div>
      <div class="rule-box"><strong>💎 턴 행동 (1가지)</strong>① 서로 다른 색 코어 3개 ② 4개 이상 남은 같은 색 코어 2개 ③ 카드 예약(+태양 코어 1개, 최대 3장) ④ 정령 카드 제작</div>
      <div class="rule-box"><strong>✨ 수호 정령 &amp; 보유 한도</strong>보유 코어는 최대 10개(초과 시 반환). 카드 보너스가 수호 정령 조건을 채우면 턴 종료 시 자동 방문(+3점)!</div>
    `;
    el.modalRules.classList.remove('hidden');
  }

  function resetToEntry() {
    clearBotTimer();
    currentRoom = null;
    lastTurnSeq = -1;
    lastEventSeq = -1;
    resetSelections();
    el.modalResult.classList.add('hidden');
    el.actionModalBackdrop.classList.add('hidden');
    showScreen('entry');
  }

  // =========================================================================
  // 10. 이벤트 바인딩
  // =========================================================================
  ['pointerdown', 'keydown'].forEach(ev => {
    window.addEventListener(ev, () => AudioMgr.unlock(), { once: true, passive: true });
  });

  Net.onRoomUpdate = handleRoomUpdate;
  Net.onEmote = (payload) => {
    if (payload && typeof payload.playerIdx === 'number') {
      showEmoteOnPlayer(payload.playerIdx, payload.emoteId);
    }
  };

  // 입장 화면 이벤트
  el.entryModeSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    entryMode = b.dataset.mode;
    el.entryModeSeg.querySelectorAll('.seg-btn').forEach(x => x.classList.toggle('active', x === b));
  });
  el.entryTimerSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b) return;
    entryTimer = Number(b.dataset.timer);
    el.entryTimerSeg.querySelectorAll('.seg-btn').forEach(x => x.classList.toggle('active', x === b));
  });

  el.btnCreateRoom.addEventListener('click', async () => {
    AudioMgr.unlock();
    el.entryError.textContent = '';
    const nick = el.inputNickname.value.trim() || 'zl존흥진';
    try { localStorage.setItem('heungarena_nick', nick); } catch (_) {}
    el.btnCreateRoom.disabled = true;
    try {
      await Net.createRoom(nick, entryMode, entryTimer);
    } finally {
      el.btnCreateRoom.disabled = false;
    }
  });

  el.btnJoinRoom.addEventListener('click', async () => {
    AudioMgr.unlock();
    el.entryError.textContent = '';
    const nick = el.inputNickname.value.trim() || 'zl존흥진';
    try { localStorage.setItem('heungarena_nick', nick); } catch (_) {}
    el.btnJoinRoom.disabled = true;
    try {
      const res = await Net.joinRoom(el.inputRoomCode.value, nick);
      if (!res.ok) el.entryError.textContent = res.error || '입장에 실패했습니다.';
    } finally {
      el.btnJoinRoom.disabled = false;
    }
  });
  el.inputRoomCode.addEventListener('keydown', (e) => { if (e.key === 'Enter') el.btnJoinRoom.click(); });

  el.btnClassicTutorial.addEventListener('click', () => startTutorial('classic'));
  el.btnDuelTutorial.addEventListener('click', () => startTutorial('duel'));

  // 대기실 이벤트
  el.lobbyModeSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b || b.disabled || !currentRoom) return;
    Net.updateRoomSettings(currentRoom, { mode: b.dataset.mode });
  });
  el.lobbyTimerSeg.addEventListener('click', (e) => {
    const b = e.target.closest('.seg-btn');
    if (!b || b.disabled || !currentRoom) return;
    Net.updateRoomSettings(currentRoom, { timeLimit: Number(b.dataset.timer) });
  });
  el.lobbySeatsGrid.addEventListener('click', (e) => {
    if (!currentRoom) return;
    const addBtn = e.target.closest('[data-bot-seat]');
    if (addBtn) {
      Net.addBotToSeat(currentRoom, Number(addBtn.dataset.botSeat), addBtn.dataset.botLvl);
      return;
    }
    const delBtn = e.target.closest('[data-remove-seat]');
    if (delBtn) {
      Net.removeSeat(currentRoom, Number(delBtn.dataset.removeSeat));
    }
  });
  el.avatarPickerGrid.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-avatar-id]');
    if (!btn || btn.disabled || !currentRoom) return;
    const res = await Net.selectAvatar(currentRoom, Number(btn.dataset.avatarId));
    if (!res.ok && res.error) showToast(res.error, 1600);
  });

  const copyRoomCode = () => {
    const c = currentRoom && currentRoom.code;
    if (!c) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(c).then(() => showToast(`📋 방 코드 #${c} 복사 완료!`)).catch(() => showToast(`방 코드: #${c}`));
    } else {
      showToast(`방 코드: #${c}`);
    }
  };
  el.btnCopyLobbyCode.addEventListener('click', copyRoomCode);
  el.btnCopyGameCode.addEventListener('click', copyRoomCode);

  el.btnStartMatch.addEventListener('click', async () => {
    AudioMgr.unlock();
    if (!currentRoom) return;
    const res = await Net.startMatch(currentRoom);
    if (!res.ok && res.error) showToast('⚠️ ' + res.error, 2000);
  });

  const handleLeave = async () => {
    if (tutActive) { exitTutorial(); return; }
    await Net.leaveRoom();
    resetToEntry();
  };
  el.btnLeaveLobby.addEventListener('click', handleLeave);
  el.btnLeaveGame.addEventListener('click', handleLeave);
  el.btnResultExit.addEventListener('click', handleLeave);

  el.btnResultRematch.addEventListener('click', async () => {
    if (currentRoom && Net.isHost(currentRoom)) {
      el.modalResult.classList.add('hidden');
      await Net.returnToLobby(currentRoom);
    }
  });

  // 게임판 통합 클릭 위임
  el.arenaBoardRoot.addEventListener('click', (e) => {
    const g = getActiveGameState();
    if (!g) return;

    // 1) 내 초상화 클릭 -> 하스스톤식 9종 이모티콘 휠!
    const myPortrait = e.target.closest('#myPortraitBtn');
    if (myPortrait) {
      openEmoteWheel(myPortrait);
      return;
    }

    // 2) 예약 카드 썸네일 클릭 -> 자리 옆 상세 서랍!
    const resThumb = e.target.closest('[data-open-res]');
    if (resThumb) {
      const [pIdx] = resThumb.dataset.openRes.split(':').map(Number);
      openAnchoredPlayerDetail(g, pIdx, resThumb);
      return;
    }

    // 3) 플레이어 패널 클릭 -> 자리 옆 상세 서랍 (5색 자동 정렬)
    const openPlayer = e.target.closest('[data-open-player]');
    if (openPlayer) {
      openAnchoredPlayerDetail(g, Number(openPlayer.dataset.openPlayer), openPlayer);
      return;
    }

    // 4) 공방 카드 클릭 -> 제작 / 예약 선택 모달
    const marketCardEl = e.target.closest('[data-market-card]');
    if (marketCardEl) {
      closeFloatingPopovers();
      const [tier, slotIdx] = marketCardEl.dataset.marketCard.split(':').map(Number);
      const card = g.market[tier] && g.market[tier][slotIdx];
      if (card) openCardActionModal(g, card, { fromReserved: false, tier, slotIdx });
      return;
    }

    // 5) 덱 더미 클릭 -> 비공개 예약
    const deckBtn = e.target.closest('[data-deck-reserve]');
    if (deckBtn && isMyTurnNow(g)) {
      const tier = Number(deckBtn.dataset.deckReserve);
      if (!g.decks[tier] || g.decks[tier].length === 0) return;
      if (g.mode === 'duel') {
        const suns = [];
        g.grid.forEach((c, i) => { if (c === 'sun') suns.push(i); });
        if (suns.length === 0) { showToast('⚠️ 그리드에 태양 코어가 남아 있어야 예약할 수 있습니다.', 2000); return; }
        dispatchPlayerAction({ type: 'reserve_card', tier, fromDeck: true, sunGridIndex: suns[0] });
      } else {
        dispatchPlayerAction({ type: 'reserve_card', tier, fromDeck: true });
      }
      return;
    }

    // 6) 클래식 원소 코어 공급처 클릭
    const bankOrb = e.target.closest('[data-bank-core]');
    if (bankOrb && !bankOrb.disabled && isMyTurnNow(g)) {
      const col = bankOrb.dataset.bankCore;
      if (col === 'sun') return;
      AudioMgr.playCorePick(classicCoreSelection.length);
      const alreadyCnt = classicCoreSelection.filter(c => c === col).length;

      if (alreadyCnt === 2) {
        classicCoreSelection = [];
      } else if (alreadyCnt === 1) {
        if (classicCoreSelection.length === 1 && (g.bank[col] || 0) >= 4) {
          classicCoreSelection.push(col); // 같은 색 2개!
        } else {
          classicCoreSelection = classicCoreSelection.filter(c => c !== col);
        }
      } else {
        // 같은 색 2개 선택 중 다른 색 누르면 초기화 후 새 선택
        if (classicCoreSelection.length === 2 && classicCoreSelection[0] === classicCoreSelection[1]) {
          classicCoreSelection = [col];
        } else if (classicCoreSelection.length < 3) {
          classicCoreSelection.push(col);
        }
      }
      renderGame(g);
      return;
    }

    // 7) 듀얼 5×5 코어 그리드 클릭
    const gridCell = e.target.closest('[data-grid-idx]');
    if (gridCell && isMyTurnNow(g)) {
      const idx = Number(gridCell.dataset.gridIdx);
      const coreKey = g.grid[idx];
      if (!coreKey) return;

      // (a) Pending 코어 회수(take_same_color)
      if (g.pendingQueue && g.pendingQueue.length > 0 && g.pendingQueue[0].type === 'take_same_color') {
        if (coreKey === g.pendingQueue[0].color) {
          dispatchPlayerAction({ type: 'take_same_color', gridIndex: idx });
        }
        return;
      }
      // (b) 축복 인장 사용 모드
      if (duelPrivilegeSelecting) {
        if (coreKey === 'sun') { showToast('⚠️ 축복 인장으로는 태양 코어를 가져올 수 없습니다.', 1800); return; }
        dispatchPlayerAction({ type: 'use_privilege', gridIndex: idx });
        return;
      }
      // (c) 듀얼 태양 코어 지정 예약 모드
      if (duelSunReserveTarget) {
        if (coreKey !== 'sun') { showToast('☀️ 그리드의 태양 코어 1개를 클릭해 주세요!', 1600); return; }
        const t = duelSunReserveTarget;
        dispatchPlayerAction({ type: 'reserve_card', tier: t.tier, slotIdx: t.slotIdx, fromDeck: t.fromDeck, sunGridIndex: idx });
        return;
      }

      // (d) 일반 직선 1~3개 코어 선택
      if (coreKey === 'sun') {
        showToast('☀️ 태양 코어는 카드 예약 시에만 획득할 수 있습니다!', 1900);
        return;
      }
      if (duelGridSelection.includes(idx)) {
        const nextSel = duelGridSelection.filter(x => x !== idx);
        if (nextSel.length === 0 || Engine.isValidDuelGridSelection(g.grid, nextSel)) {
          duelGridSelection = nextSel;
        } else {
          duelGridSelection = [];
        }
      } else {
        const trial = duelGridSelection.concat(idx);
        if (Engine.isValidDuelGridSelection(g.grid, trial)) {
          duelGridSelection = trial;
          AudioMgr.playCorePick(duelGridSelection.length - 1);
        } else {
          // 새 시작점으로 재선택
          duelGridSelection = [idx];
          AudioMgr.playCorePick(0);
        }
      }
      renderGame(g);
      return;
    }

    // 8) 듀얼 수호 정령 클릭 (왕관 3·6개 선택 시)
    const dgCard = e.target.closest('[data-duel-guardian]');
    if (dgCard && isMyTurnNow(g) && g.pendingQueue && g.pendingQueue.length > 0 && g.pendingQueue[0].type === 'choose_duel_guardian') {
      dispatchPlayerAction({ type: 'choose_duel_guardian', guardianId: dgCard.dataset.duelGuardian });
    }
  });

  // 클래식·듀얼 코어 확정 / 취소 / 선택 행동 버튼
  el.btnCancelCorePick.addEventListener('click', () => {
    classicCoreSelection = [];
    renderGame(getActiveGameState());
  });
  el.btnConfirmCorePick.addEventListener('click', () => {
    dispatchPlayerAction({ type: 'take_cores', colors: classicCoreSelection.slice() });
  });
  el.btnCancelDuelPick.addEventListener('click', () => {
    duelGridSelection = [];
    renderGame(getActiveGameState());
  });
  el.btnConfirmDuelPick.addEventListener('click', () => {
    dispatchPlayerAction({ type: 'take_grid_cores', indices: duelGridSelection.slice() });
  });
  el.btnDuelUsePriv.addEventListener('click', () => {
    const g = getActiveGameState();
    if (!g || !isMyTurnNow(g)) return;
    duelGridSelection = [];
    duelSunReserveTarget = null;
    duelPrivilegeSelecting = !duelPrivilegeSelecting;
    renderGame(g);
  });
  el.btnDuelRefill.addEventListener('click', () => {
    dispatchPlayerAction({ type: 'refill_grid' });
  });

  // 이모티콘 전송 (5초 쿨타임!)
  el.emoteWheelGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-send-emote]');
    if (!btn || btn.disabled) return;
    const now = Date.now();
    if (now < emoteCooldownUntil) return;
    emoteCooldownUntil = now + 5000;
    const g = getActiveGameState();
    const myIdx = getMyIndex();
    const myName = (g && g.players[myIdx] && g.players[myIdx].name) || '나';
    el.emoteWheelPopover.classList.add('hidden');
    Net.sendEmote(myIdx, myName, Number(btn.dataset.sendEmote));
  });

  // 로그 / 설정 / 규칙 / 튜토리얼 버튼
  el.btnToggleLog.addEventListener('click', () => el.logDrawer.classList.toggle('hidden'));
  el.btnCloseLog.addEventListener('click', () => el.logDrawer.classList.add('hidden'));

  const openSettings = () => { syncSettingsUI(); el.modalSettings.classList.remove('hidden'); };
  el.btnEntrySettings.addEventListener('click', openSettings);
  el.btnLobbySettings.addEventListener('click', openSettings);
  el.btnOpenSettings.addEventListener('click', openSettings);
  el.btnCloseSettings.addEventListener('click', () => el.modalSettings.classList.add('hidden'));

  el.btnToggleBgm.addEventListener('click', () => { AudioMgr.unlock(); AudioMgr.setBgmMuted(!AudioMgr.bgmMuted); syncSettingsUI(); });
  el.sliderBgmVol.addEventListener('input', () => { AudioMgr.setBgmVolume(Number(el.sliderBgmVol.value) / 100); });
  el.btnToggleSfx.addEventListener('click', () => { AudioMgr.unlock(); AudioMgr.setSfxMuted(!AudioMgr.sfxMuted); syncSettingsUI(); });
  el.sliderSfxVol.addEventListener('input', () => { AudioMgr.setSfxVolume(Number(el.sliderSfxVol.value) / 100); });
  el.btnToggleVibrate.addEventListener('click', () => { AudioMgr.setVibrate(!AudioMgr.vibrateEnabled); syncSettingsUI(); });

  el.btnOpenRules.addEventListener('click', openRulesModal);
  el.btnCloseRules.addEventListener('click', () => el.modalRules.classList.add('hidden'));

  el.btnTutNextConfirm.addEventListener('click', () => advanceTutorialStep());
  el.btnTutRestart.addEventListener('click', () => startTutorial(tutMode));
  el.btnTutSkip.addEventListener('click', () => exitTutorial());

  // 바깥 클릭 시 플로팅 서랍/이모티콘 휠 닫기
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#anchoredDetailPopover') && !e.target.closest('[data-open-player]') && !e.target.closest('[data-open-res]')) {
      el.anchoredDetailPopover.classList.add('hidden');
    }
    if (!e.target.closest('#emoteWheelPopover') && !e.target.closest('#myPortraitBtn')) {
      el.emoteWheelPopover.classList.add('hidden');
    }
  });

  window.addEventListener('resize', () => {
    const g = getActiveGameState();
    if (g && el.screenGame.classList.contains('active')) renderGame(g);
  });

  window.addEventListener('beforeunload', () => {
    if (Net.code) Net.leaveRoom();
  });

  // 초기 닉네임 / URL 방 코드 복원
  try {
    const savedNick = localStorage.getItem('heungarena_nick');
    if (savedNick) el.inputNickname.value = savedNick;
  } catch (_) {}
  try {
    const params = new URLSearchParams(window.location.search);
    const c = params.get('code');
    if (c && /^\d{4}$/.test(c)) el.inputRoomCode.value = c;
  } catch (_) {}
})();

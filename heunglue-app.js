  (function () {
    'use strict';

    /* ================= 모바일/PWA 안전 뷰포트 높이 동기화 ================= */
    function syncViewportHeight() {
      const h = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
      document.documentElement.style.setProperty('--app-h', Math.floor(h) + 'px');
    }
    syncViewportHeight();
    window.addEventListener('resize', syncViewportHeight);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', syncViewportHeight);

    const $ = id => document.getElementById(id);
    const Engine = window.HeunglueEngine;
    const AudioMgr = window.HeunglueAudio;
    const Net = window.HeunglueNet;

    /* ================= 앱 UI 상태 ================= */
    let gameData = null;
    let netCtrl = null;
    let curState = null;
    let curMeta = { mode: 'single', myPlayerIdx: 0, isHost: true, roomCode: null };
    let curLobby = null;
    let lastSingleConfig = null;

    // 홈 설정값
    const homeCfg = {
      mode: 'classic',
      timerSec: 45,
      playerCount: 4,
      detectiveId: 'det_owl',
      botDiffs: ['easy', 'normal', 'hard', 'normal', 'easy']
    };

    // 추리 노트 수동 기록 (절대 자동 갱신 금지 — 오직 사용자 터치로만 변경!)
    // 값: 0(미확인) -> 1(X 제외) -> 2(? 유력) -> 3(O 확정)
    let notebookMarks = {};
    let activeNbTab = 'suspect';
    let activeMobileTab = 'map';
    let lastSeenLogCount = 0;

    // 모달 임시 선택값
    let sugPick = { suspect: null, weapon: null };
    let accPick = { suspect: null, weapon: null, room: null };
    let lastRevealSeq = -1;
    let lastAutoSuggestSeq = -1;
    let lastGameOverShown = false;

    // 턴 타이머
    let turnTimerId = null;
    let turnRemainSec = 0;
    let lastTurnTimerKey = '';

    /* ================= 토스트 & 화면 전환 ================= */
    let toastTimer = null;
    function showToast(msg) {
      const el = $('toast-msg');
      el.textContent = msg;
      el.classList.remove('hidden');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
    }

    function showScreen(name) {
      $('screen-home').classList.toggle('hidden', name !== 'home');
      $('screen-lobby').classList.toggle('hidden', name !== 'lobby');
      $('screen-game').classList.toggle('hidden', name !== 'game');
      if (name !== 'game') {
        stopTurnTimer();
        AudioMgr.setDramatic(false);
        AudioMgr.stopBGM();
      }
    }

    function syncAudioUI() {
      const muted = AudioMgr.isMuted();
      const vol = Math.round(AudioMgr.getVolume() * 100);
      $('home-mute-btn').textContent = muted ? '🔇' : '🔊';
      $('hud-mute-btn').textContent = muted ? '🔇' : '🔊';
      $('home-vol-range').value = String(vol);
    }

    /* ================= 수동 추리 노트 (100% 수동 전용) ================= */
    const MARK_CYCLE = [
      { cls: '', label: '미확인' },
      { cls: 'mark-x', label: '✕ 제외' },
      { cls: 'mark-q', label: '? 유력' },
      { cls: 'mark-o', label: '⭕ 확정' }
    ];

    function resetNotebookManual() {
      notebookMarks = {};
      renderNotebook();
    }

    function toggleNotebookMark(cardId) {
      AudioMgr.sfxNoteTick();
      const cur = notebookMarks[cardId] || 0;
      notebookMarks[cardId] = (cur + 1) % 4;
      renderNotebook();
    }

    function renderNotebook() {
      if (!gameData) return;
      const mode = curState ? curState.mode : homeCfg.mode;
      const reg = Engine.buildRegistry(gameData, mode);
      let items = [];
      if (activeNbTab === 'suspect') items = reg.suspects;
      else if (activeNbTab === 'room') items = reg.rooms;
      else items = reg.weapons;

      const listEl = $('nb-list');
      listEl.innerHTML = '';
      items.forEach(item => {
        const markIdx = notebookMarks[item.id] || 0;
        const mInfo = MARK_CYCLE[markIdx];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nb-row ' + mInfo.cls;
        btn.innerHTML =
          `<span class="left"><span>${item.icon}</span><span class="card-label">${item.name}</span></span>` +
          `<span class="mark-badge">${mInfo.label}</span>`;
        btn.addEventListener('click', () => toggleNotebookMark(item.id));
        listEl.appendChild(btn);
      });
    }

    /* ================= 홈 화면 렌더링 ================= */
    function renderHomeDetectives() {
      const grid = $('home-det-grid');
      grid.innerHTML = '';
      gameData.detectives.forEach(det => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'det-item' + (homeCfg.detectiveId === det.id ? ' active' : '');
        btn.innerHTML = `<span class="em">${det.icon}</span><span class="nm">${det.name}</span>`;
        btn.addEventListener('click', () => {
          AudioMgr.sfxClick();
          homeCfg.detectiveId = det.id;
          renderHomeDetectives();
        });
        grid.appendChild(btn);
      });
      const sel = gameData.detectives.find(d => d.id === homeCfg.detectiveId) || gameData.detectives[0];
      $('home-det-preview').innerHTML =
        `<div><strong>${sel.icon} ${sel.name}</strong> (${sel.animal}) — ${sel.trait}</div>` +
        `<div class="quote">“${sel.quote}”</div>`;
    }

    function renderHomeBotSlots() {
      const wrap = $('home-bot-slots');
      wrap.innerHTML = '';
      const botCount = homeCfg.playerCount - 1;
      for (let i = 0; i < botCount; i++) {
        const row = document.createElement('div');
        row.className = 'bot-slot-row';
        const curDiff = homeCfg.botDiffs[i] || 'normal';
        const label = document.createElement('span');
        label.textContent = `🤖 AI 탐정 ${i + 1}`;
        const sel = document.createElement('select');
        sel.className = 'diff-select';
        gameData.botDifficulties.forEach(bd => {
          const opt = document.createElement('option');
          opt.value = bd.id;
          opt.textContent = `${bd.icon} ${bd.name}`;
          if (bd.id === curDiff) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener('change', () => {
          AudioMgr.sfxClick();
          homeCfg.botDiffs[i] = sel.value;
        });
        row.appendChild(label);
        row.appendChild(sel);
        wrap.appendChild(row);
      }
    }

    /* ================= 온라인 대기실 렌더링 ================= */
    function renderLobby(room) {
      curLobby = room;
      if (!room) {
        showScreen('home');
        return;
      }
      if (room.status === 'playing') return;

      showScreen('lobby');
      $('lobby-code-text').textContent = room.code || '----';
      $('lobby-host-config').classList.toggle('hidden', !room.isHost);
      $('btn-lobby-start').classList.toggle('hidden', !room.isHost);

      $('lobby-mode-classic').style.background = room.mode === 'classic' ? '#2b2019' : '';
      $('lobby-mode-classic').style.color = room.mode === 'classic' ? '#fef3c7' : '';
      $('lobby-mode-quick').style.background = room.mode === 'quick' ? '#2b2019' : '';
      $('lobby-mode-quick').style.color = room.mode === 'quick' ? '#fef3c7' : '';

      const slots = room.slots || [];
      const wrap = $('lobby-slots');
      wrap.innerHTML = '';

      for (let i = 0; i < 6; i++) {
        const s = slots[i];
        const row = document.createElement('div');
        if (!s) {
          row.className = 'lobby-slot empty';
          row.textContent = `${i + 1}번 자리 — 비어 있음 (친구 초대 또는 AI 봇 추가)`;
          wrap.appendChild(row);
          continue;
        }
        row.className = 'lobby-slot';
        const det = gameData.detectives.find(d => d.id === s.detectiveId) || gameData.detectives[0];
        const left = document.createElement('div');
        left.style.display = 'flex';
        left.style.alignItems = 'center';
        left.style.gap = '7px';
        const isMe = s.id === room.myPlayerId;
        left.innerHTML = `<span style="font-size:20px;">${det.icon}</span><span>${s.name}${isMe ? ' (나)' : ''}${s.id === room.hostId ? ' 👑' : ''}</span>`;

        const right = document.createElement('div');
        right.style.display = 'flex';
        right.style.alignItems = 'center';
        right.style.gap = '5px';

        if (isMe) {
          const detSel = document.createElement('select');
          detSel.className = 'diff-select';
          gameData.detectives.forEach(d => {
            const opt = document.createElement('option');
            opt.value = d.id;
            opt.textContent = `${d.icon} ${d.name}`;
            if (d.id === s.detectiveId) opt.selected = true;
            detSel.appendChild(opt);
          });
          detSel.addEventListener('change', () => netCtrl.updateMyDetective(detSel.value));
          right.appendChild(detSel);
        }

        if (s.isBot && room.isHost) {
          const dSel = document.createElement('select');
          dSel.className = 'diff-select';
          gameData.botDifficulties.forEach(bd => {
            const opt = document.createElement('option');
            opt.value = bd.id;
            opt.textContent = `${bd.icon} ${bd.name}`;
            if (bd.id === s.botDiff) opt.selected = true;
            dSel.appendChild(opt);
          });
          dSel.addEventListener('change', () => netCtrl.updateBotSlotDiff(s.id, dSel.value));
          right.appendChild(dSel);
        } else if (s.isBot) {
          const bd = gameData.botDifficulties.find(b => b.id === s.botDiff);
          const tag = document.createElement('span');
          tag.style.fontSize = '11.5px';
          tag.textContent = bd ? `${bd.icon} ${bd.name}` : 'AI';
          right.appendChild(tag);
        }

        if (room.isHost && s.id !== room.hostId) {
          const rmBtn = document.createElement('button');
          rmBtn.className = 'btn-paper';
          rmBtn.style.padding = '3px 7px';
          rmBtn.style.fontSize = '11px';
          rmBtn.textContent = '✕';
          rmBtn.addEventListener('click', () => netCtrl.removeSlot(s.id));
          right.appendChild(rmBtn);
        }

        row.appendChild(left);
        row.appendChild(right);
        wrap.appendChild(row);
      }

      const okCount = slots.length >= 4 && slots.length <= 6;
      $('btn-lobby-start').disabled = !okCount;
      $('btn-lobby-add-bot').disabled = slots.length >= 6;
      $('lobby-hint').textContent = okCount
        ? `현재 ${slots.length}명 준비 완료! (${room.mode === 'quick' ? '퀵 모드' : '일반 모드'})`
        : `최소 4명이 필요합니다. (현재 ${slots.length}/4~6명 — 빈자리에 AI 봇을 추가할 수 있어요)`;
    }

    /* ================= 턴 제한 시간 & 심장박동 연출 ================= */
    function stopTurnTimer() {
      if (turnTimerId) {
        clearInterval(turnTimerId);
        turnTimerId = null;
      }
      $('urgent-vignette').classList.remove('urgent-active');
      $('hud-timer').classList.remove('urgent');
    }

    function handleTurnTimeout() {
      if (!curState || curState.status !== 'playing') return;
      const myIdx = curMeta.myPlayerIdx;

      // 내가 반박해야 하는 단계에서 시간 초과 -> 철 일치 카드 자동 제시
      if (curState.phase === 'REFUTE' && curState.activeSuggestion && curState.activeSuggestion.refuterIdx === myIdx) {
        const firstCard = curState.activeSuggestion.matchingCards[0];
        if (firstCard) {
          $('modal-refute-pick').classList.add('hidden');
          netCtrl.dispatchTransition(s => Engine.submitRefutation(s, gameData, myIdx, firstCard));
          showToast('시간 초과로 반박 카드가 자동 제시되었습니다.');
        }
        return;
      }

      // 내가 카드 확인 중 시간 초과 -> 자동 확인
      if (curState.phase === 'REFUTE_REVEAL' && curState.activeSuggestion && curState.activeSuggestion.askerIdx === myIdx) {
        $('modal-refute-reveal').classList.add('hidden');
        netCtrl.dispatchTransition(s => Engine.acknowledgeRefutation(s));
        return;
      }

      // 내 턴 시간 초과 -> 안전하게 턴 종료
      if (curState.turnIndex === myIdx) {
        closeActionModals();
        netCtrl.dispatchTransition(s => Engine.endTurn(s, gameData));
        showToast('턴 시간이 종료되어 다음 탐정에게 넘어갑니다.');
      }
    }

    function syncTurnTimer(state) {
      if (!state || state.status !== 'playing' || !state.timerSec) {
        stopTurnTimer();
        $('hud-timer').textContent = '♾️';
        AudioMgr.setDramatic(false);
        return;
      }

      const myIdx = curMeta.myPlayerIdx;
      const isMyAction =
        (state.phase === 'REFUTE' && state.activeSuggestion && state.activeSuggestion.refuterIdx === myIdx) ||
        (state.phase === 'REFUTE_REVEAL' && state.activeSuggestion && state.activeSuggestion.askerIdx === myIdx) ||
        (state.turnIndex === myIdx && state.phase !== 'REFUTE');

      const timerKey = `${state.turnNumber}_${state.turnIndex}_${state.phase === 'REFUTE' ? 'REF' : 'MAIN'}`;
      if (timerKey !== lastTurnTimerKey) {
        lastTurnTimerKey = timerKey;
        turnRemainSec = state.phase === 'REFUTE' ? Math.min(20, state.timerSec) : state.timerSec;
      }

      stopTurnTimer();
      const updateBadge = () => {
        $('hud-timer').textContent = `${turnRemainSec}s`;
        const urgent = isMyAction && turnRemainSec <= 10 && turnRemainSec > 0;
        $('hud-timer').classList.toggle('urgent', urgent);
        $('urgent-vignette').classList.toggle('urgent-active', urgent);
        AudioMgr.setDramatic(urgent);
      };
      updateBadge();

      if (!isMyAction) return;

      turnTimerId = setInterval(() => {
        turnRemainSec = Math.max(0, turnRemainSec - 1);
        updateBadge();
        if (turnRemainSec <= 10 && turnRemainSec > 0) {
          AudioMgr.sfxHeartbeat();
        }
        if (turnRemainSec <= 0) {
          stopTurnTimer();
          handleTurnTimeout();
        }
      }, 1000);
    }

    /* ================= 게임 화면 렌더링 ================= */
    function renderPlayersStrip(state, reg) {
      const strip = $('players-strip');
      strip.innerHTML = '';
      state.players.forEach((p, idx) => {
        const det = reg.detectivesById[p.detectiveId] || gameData.detectives[0];
        const chip = document.createElement('div');
        chip.className = 'p-chip' +
          (idx === state.turnIndex && state.status === 'playing' ? ' active' : '') +
          (p.eliminated ? ' eliminated' : '');

        let stLabel = '대기';
        if (p.eliminated) stLabel = '탈락 (반박참여)';
        else if (idx === state.turnIndex && state.status === 'playing') stLabel = '🔎 수사 중';
        else if (state.phase === 'REFUTE' && state.activeSuggestion && state.activeSuggestion.refuterIdx === idx) stLabel = '🃏 반박 중';

        const isMe = idx === curMeta.myPlayerIdx;
        chip.innerHTML =
          `<span class="em">${det.icon}</span>` +
          `<div class="info"><div class="nm">${p.name}${isMe ? ' ★' : ''}</div><div class="st">${stLabel}</div></div>`;
        strip.appendChild(chip);
      });
    }

    function createTokenEl(p, idx, reg) {
      const det = reg.detectivesById[p.detectiveId] || gameData.detectives[0];
      const sp = document.createElement('span');
      sp.className = 'det-token' + (idx === curMeta.myPlayerIdx ? ' is-me' : '');
      sp.style.background = det.color;
      sp.title = `${p.name} (${det.name})`;
      sp.textContent = det.icon;
      return sp;
    }

    function renderBoard(state, reg) {
      const stage = $('board-stage');
      stage.innerHTML = '';
      const isMyMove = state.status === 'playing' && state.turnIndex === curMeta.myPlayerIdx && state.phase === 'MOVE';
      const reachRooms = new Set(isMyMove ? (state.reachable.rooms || []) : []);
      const reachTiles = new Set(isMyMove ? (state.reachable.tiles || []).map(([r, c]) => `${r},${c}`) : []);
      const me = state.players[curMeta.myPlayerIdx];
      const myRoomId = me && me.pos && me.pos.type === 'room' ? me.pos.id : null;

      if (state.mode === 'quick') {
        const grid = document.createElement('div');
        grid.className = 'quick-grid';
        reg.rooms.forEach(rm => {
          const box = document.createElement('div');
          const canClick = reachRooms.has(rm.id);
          box.className = 'room-box' +
            (canClick ? ' reachable' : '') +
            (myRoomId === rm.id ? ' current-room' : '');
          box.innerHTML =
            `<div class="room-head"><span class="room-icon">${rm.icon}</span><span class="room-name">${rm.name}</span></div>`;
          const tray = document.createElement('div');
          tray.className = 'token-tray';
          state.players.forEach((p, idx) => {
            if (p.pos && p.pos.type === 'room' && p.pos.id === rm.id) {
              tray.appendChild(createTokenEl(p, idx, reg));
            }
          });
          box.appendChild(tray);
          if (canClick) {
            box.addEventListener('click', () => {
              AudioMgr.sfxClick();
              netCtrl.dispatchTransition(s => Engine.moveToRoom(s, gameData, rm.id));
            });
          }
          grid.appendChild(box);
        });
        stage.appendChild(grid);
        return;
      }

      // 일반 모드 11x11 저택 맵
      const grid = document.createElement('div');
      grid.className = 'classic-grid';

      // 1) 방 9개 배치
      reg.rooms.forEach(rm => {
        const box = document.createElement('div');
        const canClick = reachRooms.has(rm.id);
        box.className = 'room-box' +
          (canClick ? ' reachable' : '') +
          (myRoomId === rm.id ? ' current-room' : '');
        box.style.gridRow = `${rm.rect.r + 1} / span ${rm.rect.rows}`;
        box.style.gridColumn = `${rm.rect.c + 1} / span ${rm.rect.cols}`;

        let portalHtml = '';
        if (rm.portalTo && reg.roomsById[rm.portalTo]) {
          portalHtml = `<span class="portal-tag" style="background:${rm.portalColor || '#7e22ce'};">🌀 ${rm.portalLabel || '포탈'}</span>`;
        }

        box.innerHTML =
          `<div class="room-head"><span class="room-icon">${rm.icon}</span><span class="room-name">${rm.shortName}</span></div>${portalHtml}`;

        const tray = document.createElement('div');
        tray.className = 'token-tray';
        state.players.forEach((p, idx) => {
          if (p.pos && p.pos.type === 'room' && p.pos.id === rm.id) {
            tray.appendChild(createTokenEl(p, idx, reg));
          }
        });
        box.appendChild(tray);

        if (canClick) {
          box.addEventListener('click', () => {
            AudioMgr.sfxClick();
            netCtrl.dispatchTransition(s => Engine.moveToRoom(s, gameData, rm.id));
          });
        }
        grid.appendChild(box);
      });

      // 2) 복도 칸 배치
      const size = reg.size;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!Engine.isCorridorTile(reg, r, c)) continue;
          const tile = document.createElement('div');
          const key = `${r},${c}`;
          const isDoor = !!reg.entryToRooms[key];
          const canClick = reachTiles.has(key);
          tile.className = 'corr-tile' + (isDoor ? ' door' : '') + (canClick ? ' reachable' : '');
          tile.style.gridRow = String(r + 1);
          tile.style.gridColumn = String(c + 1);

          const occIdx = state.players.findIndex(p => p.pos && p.pos.type === 'corridor' && p.pos.r === r && p.pos.c === c);
          if (occIdx >= 0) {
            tile.appendChild(createTokenEl(state.players[occIdx], occIdx, reg));
          }

          if (canClick) {
            tile.addEventListener('click', () => {
              AudioMgr.sfxClick();
              netCtrl.dispatchTransition(s => Engine.moveToTile(s, gameData, r, c));
            });
          }
          grid.appendChild(tile);
        }
      }

      stage.appendChild(grid);
    }

    function renderCardsTray(state, reg) {
      const tray = $('cards-tray');
      tray.innerHTML = '';
      const me = state.players[curMeta.myPlayerIdx];

      const handGroup = document.createElement('div');
      handGroup.className = 'tray-group';
      handGroup.innerHTML = `<span class="tray-label">🃏 내 손패(${me ? me.hand.length : 0})</span>`;
      if (me && me.hand) {
        me.hand.forEach(cid => {
          const c = reg.cardsById[cid];
          if (!c) return;
          const sp = document.createElement('span');
          sp.className = 'mini-card';
          sp.textContent = `${c.icon} ${c.shortName || c.name}`;
          handGroup.appendChild(sp);
        });
      }
      tray.appendChild(handGroup);

      if (state.publicCards && state.publicCards.length > 0) {
        const pubGroup = document.createElement('div');
        pubGroup.className = 'tray-group';
        pubGroup.innerHTML = `<span class="tray-label">📌 공개 증거(${state.publicCards.length})</span>`;
        state.publicCards.forEach(cid => {
          const c = reg.cardsById[cid];
          if (!c) return;
          const sp = document.createElement('span');
          sp.className = 'mini-card public';
          sp.textContent = `${c.icon} ${c.shortName || c.name}`;
          pubGroup.appendChild(sp);
        });
        tray.appendChild(pubGroup);
      }
    }

    function renderLogs(state) {
      const list = $('log-list');
      list.innerHTML = '';
      const logs = state.logs || [];
      $('log-count').textContent = `${logs.length}건`;
      logs.forEach(entry => {
        const div = document.createElement('div');
        div.className = `log-item type-${entry.type || 'info'}`;
        div.textContent = `[T${entry.turn}] ${entry.text}`;
        list.appendChild(div);
      });
      list.scrollTop = list.scrollHeight;

      if (activeMobileTab === 'log') {
        lastSeenLogCount = logs.length;
        $('log-unread-dot').classList.add('hidden');
      } else if (logs.length > lastSeenLogCount) {
        $('log-unread-dot').classList.remove('hidden');
      }
    }

    function renderActionControls(state, reg) {
      const myIdx = curMeta.myPlayerIdx;
      const isMyTurn = state.status === 'playing' && state.turnIndex === myIdx;
      const curP = state.players[state.turnIndex];
      const me = state.players[myIdx];

      $('hud-mode-pill').textContent = state.mode === 'quick' ? '⚡ 퀵 모드' : '🗺️ 일반 모드';
      $('hud-turn-text').textContent = state.status === 'finished'
        ? '🏆 사건 종결'
        : (isMyTurn ? `내 차례! (턴 ${state.turnNumber})` : `${curP ? curP.name : ''}님 수사 중 (턴 ${state.turnNumber})`);

      const btnRoll = $('btn-roll');
      const btnPortal = $('btn-portal');
      const btnSuggest = $('btn-suggest');
      const btnRefuteOpen = $('btn-refute-open');
      const btnAccuse = $('btn-accuse');
      const btnEnd = $('btn-end-turn');

      btnRoll.classList.add('hidden');
      btnPortal.classList.add('hidden');
      btnSuggest.classList.add('hidden');
      btnRefuteOpen.classList.add('hidden');
      btnEnd.classList.add('hidden');
      btnAccuse.disabled = !(isMyTurn && me && !me.eliminated && state.phase !== 'REFUTE' && state.phase !== 'REFUTE_REVEAL');

      let hint = '';
      const isMyRefute = state.status === 'playing' && state.phase === 'REFUTE' &&
        state.activeSuggestion && state.activeSuggestion.refuterIdx === myIdx;

      if (state.status === 'finished') {
        hint = '사건이 종결되었습니다.';
      } else if (isMyRefute) {
        hint = '🃏 당신 차례의 반박! 일치하는 카드 1장을 선택해 보여주세요.';
        btnRefuteOpen.classList.remove('hidden');
      } else if (!isMyTurn) {
        hint = `${curP ? curP.name : '다른 탐정'}님이 추리를 진행하고 있습니다...`;
      } else if (state.phase === 'ROLL_OR_PORTAL') {
        btnRoll.classList.remove('hidden');
        const pDest = Engine.canUsePortal(gameData, state, myIdx);
        if (pDest && reg.roomsById[pDest]) {
          btnPortal.classList.remove('hidden');
          btnPortal.textContent = `🌀 포탈 → ${reg.roomsById[pDest].shortName}`;
          hint = '주사위를 굴리거나 포탈로 건너편 방에 즉시 이동하세요!';
        } else {
          hint = '🎲 주사위를 굴려 이동할 곳을 정하세요.';
        }
      } else if (state.phase === 'MOVE') {
        hint = state.mode === 'quick'
          ? '⚡ 이동할 방을 클릭하면 탐정 말이 즉시 배치됩니다!'
          : `🎲 주사위 [${state.diceValue}] — 빛나는 방 또는 복도 칸을 클릭해 배치하세요!`;
      } else if (state.phase === 'SUGGEST') {
        const rm = me && me.pos && me.pos.id ? reg.roomsById[me.pos.id] : null;
        hint = `${rm ? rm.icon + ' ' + rm.name : '방'}에 도착했습니다! 추리를 제시하거나 턴을 마치세요.`;
        btnSuggest.classList.remove('hidden');
        btnEnd.classList.remove('hidden');
      } else if (state.phase === 'REFUTE') {
        const refP = state.players[state.activeSuggestion.refuterIdx];
        hint = `🃏 ${refP ? refP.name : '상대'}님이 반박 카드를 고르고 있습니다...`;
      } else if (state.phase === 'REFUTE_REVEAL') {
        hint = '✨ 반박 카드를 확인해 주세요!';
      } else if (state.phase === 'TURN_END') {
        hint = '최종 지목을 하거나 턴을 종료하세요.';
        btnEnd.classList.remove('hidden');
      }
      $('action-hint').textContent = hint;
    }

    function closeActionModals() {
      $('modal-suggest').classList.add('hidden');
      $('modal-accuse').classList.add('hidden');
    }

    /* ================= 모달 제어: 추리 / 반박 / 카드 공개 / 최종 지목 / 종료 ================= */
    function openSuggestModal() {
      if (!curState || curState.phase !== 'SUGGEST') return;
      const reg = Engine.buildRegistry(gameData, curState.mode);
      const me = curState.players[curMeta.myPlayerIdx];
      const rm = me && me.pos && me.pos.id ? reg.roomsById[me.pos.id] : null;
      if (!rm) return;

      $('sug-room-banner').textContent = `📍 현재 장소: ${rm.icon} ${rm.name} (고정)`;
      sugPick = { suspect: reg.suspects[0].id, weapon: reg.weapons[0].id };

      const renderChoices = () => {
        const sg = $('sug-suspect-grid');
        sg.innerHTML = '';
        reg.suspects.forEach(s => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'choice-btn' + (sugPick.suspect === s.id ? ' selected' : '');
          b.innerHTML = `<span>${s.icon}</span><span>${s.shortName}</span>`;
          b.addEventListener('click', () => { AudioMgr.sfxClick(); sugPick.suspect = s.id; renderChoices(); });
          sg.appendChild(b);
        });

        const wg = $('sug-weapon-grid');
        wg.innerHTML = '';
        reg.weapons.forEach(w => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'choice-btn' + (sugPick.weapon === w.id ? ' selected' : '');
          b.innerHTML = `<span>${w.icon}</span><span>${w.shortName}</span>`;
          b.addEventListener('click', () => { AudioMgr.sfxClick(); sugPick.weapon = w.id; renderChoices(); });
          wg.appendChild(b);
        });
      };
      renderChoices();
      $('modal-suggest').classList.remove('hidden');
    }

    function openRefutePickModal(state, reg) {
      const sug = state.activeSuggestion;
      if (!sug) return;
      const asker = state.players[sug.askerIdx];
      const sC = reg.cardsById[sug.suspect];
      const wC = reg.cardsById[sug.weapon];
      const rC = reg.cardsById[sug.room];
      $('refute-pick-desc').innerHTML =
        `<strong>${asker.name}</strong>님이 <strong>[${sC.shortName} · ${wC.shortName} · ${rC.shortName}]</strong>을(를) 추리했습니다.<br/>가지고 있는 아래 카드 중 <strong>1장</strong>을 선택해 비밀리에 보여주세요.`;

      const grid = $('refute-pick-grid');
      grid.innerHTML = '';
      sug.matchingCards.forEach(cid => {
        const c = reg.cardsById[cid];
        if (!c) return;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'choice-btn';
        b.innerHTML = `<span style="font-size:20px;">${c.icon}</span><span>${c.name}</span>`;
        b.addEventListener('click', () => {
          AudioMgr.sfxCardFlip();
          $('modal-refute-pick').classList.add('hidden');
          netCtrl.dispatchTransition(cur => Engine.submitRefutation(cur, gameData, curMeta.myPlayerIdx, cid));
        });
        grid.appendChild(b);
      });
      $('modal-refute-pick').classList.remove('hidden');
    }

    function openRefuteRevealModal(state, reg) {
      const sug = state.activeSuggestion;
      if (!sug || !sug.shownCardId) return;
      const refuter = state.players[sug.refuterIdx];
      const card = reg.cardsById[sug.shownCardId];
      if (!card) return;

      const catLabel = card.category === 'suspect' ? '🐾 용의자' : (card.category === 'weapon' ? '🧰 도구' : '🏰 장소');
      $('reveal-subtitle').textContent = `${refuter.name}님이 아래 카드를 보여줬습니다.`;
      $('reveal-cat').textContent = catLabel;
      $('reveal-icon').textContent = card.icon;
      $('reveal-name').textContent = card.name;

      const stage = $('reveal-flip-stage');
      stage.classList.remove('revealed');
      $('modal-refute-reveal').classList.remove('hidden');

      setTimeout(() => {
        AudioMgr.sfxCardFlip();
        stage.classList.add('revealed');
      }, 170);
    }

    function openAccuseModal() {
      if (!curState || curState.status !== 'playing') return;
      const reg = Engine.buildRegistry(gameData, curState.mode);
      accPick = {
        suspect: reg.suspects[0].id,
        weapon: reg.weapons[0].id,
        room: reg.rooms[0].id
      };

      const renderAll = () => {
        const fill = (elId, arr, key) => {
          const el = $(elId);
          el.innerHTML = '';
          arr.forEach(item => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'choice-btn' + (accPick[key] === item.id ? ' selected' : '');
            b.innerHTML = `<span>${item.icon}</span><span>${item.shortName || item.name}</span>`;
            b.addEventListener('click', () => { AudioMgr.sfxClick(); accPick[key] = item.id; renderAll(); });
            el.appendChild(b);
          });
        };
        fill('acc-suspect-grid', reg.suspects, 'suspect');
        fill('acc-weapon-grid', reg.weapons, 'weapon');
        fill('acc-room-grid', reg.rooms, 'room');
      };
      renderAll();
      AudioMgr.setDramatic(true);
      $('modal-accuse').classList.remove('hidden');
    }

    function openGameOverModal(state, reg) {
      const sol = state.solution;
      const sC = reg.cardsById[sol.suspect];
      const wC = reg.cardsById[sol.weapon];
      const rC = reg.cardsById[sol.room];
      const winner = state.winnerIdx >= 0 ? state.players[state.winnerIdx] : null;
      const iWon = state.winnerIdx === curMeta.myPlayerIdx;

      $('go-emoji').textContent = iWon ? '🏆' : (winner ? '🔎' : '🍮');
      $('go-title').textContent = iWon
        ? '명탐정 승리! 사건 해결!'
        : (winner ? `${winner.name} 탐정 승리!` : '범인이 푸딩을 들고 도망쳤습니다!');
      $('go-reason').textContent = state.winReason || '';
      $('go-envelope').innerHTML =
        `<div class="env-item"><div class="em">${sC.icon}</div><div class="lb">진범</div><div class="vl">${sC.name}</div></div>` +
        `<div class="env-item"><div class="em">${wC.icon}</div><div class="lb">도구</div><div class="vl">${wC.name}</div></div>` +
        `<div class="env-item"><div class="em">${rC.icon}</div><div class="lb">장소</div><div class="vl">${rC.name}</div></div>`;

      $('btn-go-replay').classList.toggle('hidden', curMeta.mode !== 'single');
      $('modal-gameover').classList.remove('hidden');
      if (iWon) AudioMgr.sfxWin();
      else AudioMgr.sfxElim();
    }

    /* ================= 상태 수신 메인 핸들러 ================= */
    function onGameState(state, meta) {
      curState = state;
      curMeta = meta;
      if (!state || !gameData) return;

      showScreen('game');
      const reg = Engine.buildRegistry(gameData, state.mode);

      renderPlayersStrip(state, reg);
      renderBoard(state, reg);
      renderCardsTray(state, reg);
      renderActionControls(state, reg);
      renderLogs(state);
      renderNotebook();
      syncTurnTimer(state);

      // 사람 플레이어가 방에 진입한 직후 자동으로 추리 모달 띄워 속도감 극대화
      const isMyTurn = state.status === 'playing' && state.turnIndex === meta.myPlayerIdx;
      if (isMyTurn && state.phase === 'SUGGEST' && lastAutoSuggestSeq !== state.seq) {
        lastAutoSuggestSeq = state.seq;
        openSuggestModal();
      }

      // 내가 반박해야 하는 차례면 즉시 반박 선택 팝업 오픈
      if (state.status === 'playing' && state.phase === 'REFUTE' &&
          state.activeSuggestion && state.activeSuggestion.refuterIdx === meta.myPlayerIdx) {
        openRefutePickModal(state, reg);
      } else {
        $('modal-refute-pick').classList.add('hidden');
      }

      // 내 추리에 대한 반박 카드 공개 연출 (카드 뒤집기 + 미스터리 빛)
      if (state.status === 'playing' && state.phase === 'REFUTE_REVEAL' &&
          state.activeSuggestion && state.activeSuggestion.askerIdx === meta.myPlayerIdx &&
          lastRevealSeq !== state.seq) {
        lastRevealSeq = state.seq;
        openRefuteRevealModal(state, reg);
      }

      // 게임 종료 즉시 결과 모달
      if (state.status === 'finished' && !lastGameOverShown) {
        lastGameOverShown = true;
        closeActionModals();
        $('modal-refute-pick').classList.add('hidden');
        $('modal-refute-reveal').classList.add('hidden');
        openGameOverModal(state, reg);
      }
    }

    /* ================= 게임 시작 헬퍼 ================= */
    function startSingleFromHome() {
      AudioMgr.unlock();
      AudioMgr.sfxClick();
      const nick = ($('nickname-input').value || '').trim() || 'zl존흥진';
      const usedDets = new Set([homeCfg.detectiveId]);
      const freeDets = gameData.detectives.filter(d => !usedDets.has(d.id));

      const players = [
        {
          id: 'human_0',
          name: nick,
          detectiveId: homeCfg.detectiveId,
          isBot: false,
          botDiff: null
        }
      ];

      for (let i = 0; i < homeCfg.playerCount - 1; i++) {
        const diff = homeCfg.botDiffs[i] || 'normal';
        const diffMeta = gameData.botDifficulties.find(b => b.id === diff) || gameData.botDifficulties[1];
        const det = freeDets[i % freeDets.length];
        players.push({
          id: `bot_${i + 1}`,
          name: `${diffMeta.name} ${i + 1}`,
          detectiveId: det.id,
          isBot: true,
          botDiff: diff
        });
      }

      lastSingleConfig = {
        mode: homeCfg.mode,
        timerSec: homeCfg.timerSec,
        players
      };

      resetNotebookManual();
      lastRevealSeq = -1;
      lastAutoSuggestSeq = -1;
      lastGameOverShown = false;
      lastSeenLogCount = 0;
      lastTurnTimerKey = '';
      $('modal-gameover').classList.add('hidden');
      AudioMgr.startBGM();
      netCtrl.startSingle(gameData, lastSingleConfig);
    }

    /* ================= 이벤트 바인딩 ================= */
    function bindEvents() {
      // 모드 / 타이머 / 인원 선택 버튼
      document.querySelectorAll('[data-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          AudioMgr.sfxClick();
          homeCfg.mode = btn.dataset.mode;
          document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b === btn));
        });
      });
      document.querySelectorAll('[data-timer]').forEach(btn => {
        btn.addEventListener('click', () => {
          AudioMgr.sfxClick();
          homeCfg.timerSec = Number(btn.dataset.timer);
          document.querySelectorAll('[data-timer]').forEach(b => b.classList.toggle('active', b === btn));
        });
      });
      document.querySelectorAll('[data-pcount]').forEach(btn => {
        btn.addEventListener('click', () => {
          AudioMgr.sfxClick();
          homeCfg.playerCount = Number(btn.dataset.pcount);
          document.querySelectorAll('[data-pcount]').forEach(b => b.classList.toggle('active', b === btn));
          renderHomeBotSlots();
        });
      });

      // 사운드
      const toggleMuteHandler = () => {
        AudioMgr.toggleMute();
        syncAudioUI();
      };
      $('home-mute-btn').addEventListener('click', toggleMuteHandler);
      $('hud-mute-btn').addEventListener('click', toggleMuteHandler);
      $('home-vol-range').addEventListener('input', e => {
        AudioMgr.setVolume(Number(e.target.value) / 100);
        syncAudioUI();
      });

      // 규칙 모달
      $('home-rules-btn').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-rules').classList.remove('hidden'); });
      $('hud-rules-btn').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-rules').classList.remove('hidden'); });
      $('btn-rules-close').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-rules').classList.add('hidden'); });

      // 홈 시작 / 방 만들기 / 코드 입장
      $('btn-start-single').addEventListener('click', startSingleFromHome);
      $('btn-create-room').addEventListener('click', async () => {
        AudioMgr.unlock();
        AudioMgr.sfxClick();
        const nick = ($('nickname-input').value || '').trim() || 'zl존흥진';
        resetNotebookManual();
        lastRevealSeq = -1;
        lastAutoSuggestSeq = -1;
        lastGameOverShown = false;
        await netCtrl.createOnlineRoom(gameData, {
          nickname: nick,
          detectiveId: homeCfg.detectiveId,
          mode: homeCfg.mode,
          timerSec: homeCfg.timerSec
        });
      });
      $('btn-join-room').addEventListener('click', async () => {
        AudioMgr.unlock();
        AudioMgr.sfxClick();
        const nick = ($('nickname-input').value || '').trim() || 'zl존흥진';
        resetNotebookManual();
        lastRevealSeq = -1;
        lastAutoSuggestSeq = -1;
        lastGameOverShown = false;
        await netCtrl.joinOnlineRoom(gameData, $('join-code-input').value, {
          nickname: nick,
          detectiveId: homeCfg.detectiveId
        });
      });

      // 로비 버튼
      $('btn-copy-code').addEventListener('click', () => {
        AudioMgr.sfxClick();
        const code = $('lobby-code-text').textContent;
        if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
        showToast(`방 코드 [${code}] 복사 완료!`);
      });
      $('lobby-mode-classic').addEventListener('click', () => { AudioMgr.sfxClick(); netCtrl.updateLobbyConfig({ mode: 'classic' }); });
      $('lobby-mode-quick').addEventListener('click', () => { AudioMgr.sfxClick(); netCtrl.updateLobbyConfig({ mode: 'quick' }); });
      $('btn-lobby-add-bot').addEventListener('click', () => {
        AudioMgr.sfxClick();
        netCtrl.addBotSlot($('lobby-add-bot-diff').value);
      });
      $('btn-lobby-start').addEventListener('click', () => {
        AudioMgr.sfxClick();
        AudioMgr.startBGM();
        netCtrl.startOnlineGame();
      });
      $('btn-lobby-leave').addEventListener('click', async () => {
        AudioMgr.sfxClick();
        await netCtrl.leaveRoom();
        showScreen('home');
      });

      // 게임 내 액션 버튼
      $('btn-roll').addEventListener('click', () => {
        AudioMgr.sfxDice();
        netCtrl.dispatchTransition(s => Engine.rollDice(s, gameData));
      });
      $('btn-portal').addEventListener('click', () => {
        AudioMgr.sfxPortal();
        netCtrl.dispatchTransition(s => Engine.usePortal(s, gameData));
      });
      $('btn-suggest').addEventListener('click', () => {
        AudioMgr.sfxClick();
        openSuggestModal();
      });
      $('btn-refute-open').addEventListener('click', () => {
        AudioMgr.sfxClick();
        if (curState) openRefutePickModal(curState, Engine.buildRegistry(gameData, curState.mode));
      });
      $('btn-accuse').addEventListener('click', () => {
        AudioMgr.sfxClick();
        openAccuseModal();
      });
      $('btn-end-turn').addEventListener('click', () => {
        AudioMgr.sfxClick();
        netCtrl.dispatchTransition(s => Engine.endTurn(s, gameData));
      });
      $('hud-exit-btn').addEventListener('click', async () => {
        AudioMgr.sfxClick();
        await netCtrl.leaveRoom();
        $('modal-gameover').classList.add('hidden');
        showScreen('home');
      });

      // 추리 모달
      $('btn-sug-close').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-suggest').classList.add('hidden'); });
      $('btn-sug-skip').addEventListener('click', () => {
        AudioMgr.sfxClick();
        $('modal-suggest').classList.add('hidden');
        netCtrl.dispatchTransition(s => Engine.skipSuggestion(s));
      });
      $('btn-sug-submit').addEventListener('click', () => {
        AudioMgr.sfxSuggest();
        $('modal-suggest').classList.add('hidden');
        netCtrl.dispatchTransition(s => Engine.makeSuggestion(s, gameData, sugPick.suspect, sugPick.weapon));
      });

      // 반박 카드 확인 완료
      $('btn-reveal-ok').addEventListener('click', () => {
        AudioMgr.sfxClick();
        $('modal-refute-reveal').classList.add('hidden');
        netCtrl.dispatchTransition(s => Engine.acknowledgeRefutation(s));
      });

      // 최종 지목 모달
      $('btn-acc-close').addEventListener('click', () => {
        AudioMgr.sfxClick();
        AudioMgr.setDramatic(false);
        $('modal-accuse').classList.add('hidden');
      });
      $('btn-acc-submit').addEventListener('click', () => {
        AudioMgr.sfxAccuseDramatic();
        $('modal-accuse').classList.add('hidden');
        netCtrl.dispatchTransition(s => Engine.makeAccusation(s, gameData, accPick.suspect, accPick.weapon, accPick.room));
      });

      // 게임 종료 모달
      $('btn-go-replay').addEventListener('click', () => {
        AudioMgr.sfxClick();
        if (lastSingleConfig) {
          resetNotebookManual();
          lastRevealSeq = -1;
          lastAutoSuggestSeq = -1;
          lastGameOverShown = false;
          lastSeenLogCount = 0;
          lastTurnTimerKey = '';
          $('modal-gameover').classList.add('hidden');
          AudioMgr.startBGM();
          netCtrl.startSingle(gameData, lastSingleConfig);
        }
      });
      $('btn-go-home').addEventListener('click', async () => {
        AudioMgr.sfxClick();
        await netCtrl.leaveRoom();
        $('modal-gameover').classList.add('hidden');
        showScreen('home');
      });

      // 수동 추리 노트 탭 & 초기화
      document.querySelectorAll('.nb-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          AudioMgr.sfxClick();
          activeNbTab = tab.dataset.nbtab;
          document.querySelectorAll('.nb-tab').forEach(t => t.classList.toggle('active', t === tab));
          renderNotebook();
        });
      });
      $('btn-nb-reset').addEventListener('click', () => {
        AudioMgr.sfxClick();
        resetNotebookManual();
      });

      // 모바일 하단 탭 전환
      document.querySelectorAll('[data-mtab-btn]').forEach(btn => {
        btn.addEventListener('click', () => {
          AudioMgr.sfxClick();
          activeMobileTab = btn.dataset.mtabBtn;
          $('game-workspace').setAttribute('data-mtab', activeMobileTab);
          document.querySelectorAll('[data-mtab-btn]').forEach(b => b.classList.toggle('active', b === btn));
          if (activeMobileTab === 'log' && curState) {
            lastSeenLogCount = (curState.logs || []).length;
            $('log-unread-dot').classList.add('hidden');
          }
        });
      });
    }

    /* ================= 초기화 ================= */
    async function init() {
      syncAudioUI();
      bindEvents();

      try {
        const res = await fetch('./heunglue-data.json');
        if (!res.ok) throw new Error('데이터 로드 실패');
        gameData = await res.json();
      } catch (e) {
        console.error(e);
        showToast('게임 데이터(heunglue-data.json)를 불러오지 못했습니다.');
        return;
      }

      $('hero-case-title').textContent = `🔍 ${gameData.meta.gameTitle} — ${gameData.meta.caseTitle}`;
      $('hero-case-sub').textContent = gameData.meta.caseSubtitle;

      renderHomeDetectives();
      renderHomeBotSlots();

      netCtrl = Net.createController({
        onState: (st, meta) => {
          if (meta.mode === 'online' && st.status === 'playing') {
            AudioMgr.startBGM();
          }
          onGameState(st, meta);
        },
        onRoom: room => renderLobby(room),
        onError: msg => showToast(msg)
      });
    }

    init();
  }());

/* ============================================================================
 * 흥루 (Heung-Clue) v3.1
 * - 62종 나노바나나 고퀄리티 원탁 무대 (6좌석 완벽 각도 · 반시계 방향 진행)
 * - 초기 사건 브리핑(PREP_PAUSE) · 여유로운 정리시간 · [▶ 바로 진행] 스킵(Space)
 * - 남의 턴 수첩 비방해 + 내 턴 지도/추리도 왼쪽 50%에만 표시
 * - 초고속 원터치 수첩(O/X/1~5 + 한영 무관 Q/W/1~5 단축키, O 자동 X/원복)
 * - 카드 이름 O(영역별 1개 클루 확정 → 최종 지목 자동 선택) / X(O 제외 일괄 X · 재클릭 복원)
 * ============================================================================ */
(function () {
  'use strict';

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
  const Art = window.HeunglueArt;

  let gameData = null;
  let netCtrl = null;
  let curRoom = null;

  let notebookData = {};
  let activePen = 'X';
  let autoXByO = {};
  let bulkXBackups = {};
  let clueConfirmed = { suspect: null, weapon: null, room: null };
  let activeRowPicker = null;

  let editingSeatIdx = -1;
  let sugPick = { suspect: null, weapon: null };
  let accPick = { suspect: null, weapon: null, room: null };
  let lastSeenLogCount = 0;
  let lastAutoMapTurnKey = '';
  let mapDismissedTurnKey = '';
  let lastAutoSuggestSeq = -1;
  let lastSoundSeq = -1;
  let lastGameOverShown = false;
  let isRollingAnim = false;

  let turnTimerId = null;
  let turnRemainSec = 0;
  let lastTurnTimerKey = '';
  let pauseTickId = null;
  let toastTimer = null;

  function showToast(msg) {
    const el = $('toast-msg');
    el.textContent = msg;
    el.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function syncAudioUI() {
    const muted = AudioMgr.isMuted();
    $('entry-mute-btn').textContent = muted ? '🔇' : '🔊';
    $('stage-mute-btn').textContent = muted ? '🔇' : '🔊';
  }

  function setViewScreen(mode) {
    const inStage = mode === 'stage';
    $('screen-entry').classList.toggle('hidden', inStage);
    $('screen-stage').classList.toggle('hidden', !inStage);
    document.body.classList.toggle('in-stage', inStage);
    if (!inStage) {
      stopTurnTimer();
      stopPauseTick();
      closeRowPicker();
      AudioMgr.setDramatic(false);
      AudioMgr.stopBGM();
    }
  }

  function getSeatRelPos(seatIndex, mySeatIdx) {
    return ((seatIndex - mySeatIdx) % 6 + 6) % 6;
  }

  function getPoseForRelPos(relPos) {
    if (relPos === 0) return 'back';
    if (relPos === 3) return 'front';
    if (relPos === 2 || relPos === 4) return 'p10';
    return 'p8';
  }

  function cloneCell(c) {
    if (!c) return null;
    return { mark: c.mark || '', nums: Array.isArray(c.nums) ? c.nums.slice() : [] };
  }

  const PIP_MAP = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8]
  };

  function renderDieFace(el, val) {
    const v = PIP_MAP[val] ? val : 1;
    const set = new Set(PIP_MAP[v]);
    let html = '';
    for (let i = 0; i < 9; i++) {
      html += set.has(i) ? `<span class="pip${v === 1 ? ' red' : ''}"></span>` : '<span></span>';
    }
    el.innerHTML = html;
  }

  function getNotebookColumns() {
    if (!curRoom) return [];
    const base = curRoom.state
      ? curRoom.state.players.slice()
      : curRoom.seats.filter(Boolean);
    const mySeat = curRoom.mySeatIdx;
    return base.sort((a, b) => getSeatRelPos(a.seatIndex, mySeat) - getSeatRelPos(b.seatIndex, mySeat));
  }

  function resetNotebookManual() {
    notebookData = {};
    autoXByO = {};
    bulkXBackups = {};
    clueConfirmed = { suspect: null, weapon: null, room: null };
    closeRowPicker();
    renderNotebook();
  }

  function getCellData(cardId, playerId) {
    const k = `${cardId}__${playerId}`;
    return notebookData[k] || { mark: '', nums: [] };
  }

  function setCellRaw(cardId, playerId, cellObj) {
    const k = `${cardId}__${playerId}`;
    if (!cellObj || (!cellObj.mark && (!cellObj.nums || !cellObj.nums.length))) {
      delete notebookData[k];
    } else {
      notebookData[k] = { mark: cellObj.mark || '', nums: (cellObj.nums || []).slice() };
    }
  }

  function restoreAutoXForO(cardId, ownerId) {
    const bk = autoXByO[cardId];
    if (!bk || bk.ownerId !== ownerId) return;
    Object.keys(bk.prev).forEach(pid => {
      if (pid === ownerId) return;
      const cur = getCellData(cardId, pid);
      if (cur.mark === 'X' && cur.nums.length === 0) {
        setCellRaw(cardId, pid, bk.prev[pid]);
      }
    });
    delete autoXByO[cardId];
  }

  function handleCellOneTouch(cardId, playerId) {
    AudioMgr.sfxNoteTick();
    const cur = getCellData(cardId, playerId);
    const cols = getNotebookColumns();

    if (activePen === 'O') {
      if (cur.mark === 'O') {
        setCellRaw(cardId, playerId, null);
        restoreAutoXForO(cardId, playerId);
      } else {
        const prevMap = {};
        cols.forEach(pl => {
          if (pl.id !== playerId) prevMap[pl.id] = cloneCell(notebookData[`${cardId}__${pl.id}`]);
        });
        setCellRaw(cardId, playerId, { mark: 'O', nums: [] });
        cols.forEach(pl => {
          if (pl.id === playerId) return;
          const other = getCellData(cardId, pl.id);
          if (other.mark !== 'O') {
            setCellRaw(cardId, pl.id, { mark: 'X', nums: [] });
          }
        });
        autoXByO[cardId] = { ownerId: playerId, prev: prevMap };
      }
    } else if (activePen === 'X') {
      if (cur.mark === 'X') {
        setCellRaw(cardId, playerId, { mark: '', nums: cur.nums });
      } else {
        if (cur.mark === 'O') restoreAutoXForO(cardId, playerId);
        setCellRaw(cardId, playerId, { mark: 'X', nums: [] });
      }
    } else {
      const n = Number(activePen);
      if (cur.mark === 'O' || cur.mark === 'X') {
        if (cur.mark === 'O') restoreAutoXForO(cardId, playerId);
        setCellRaw(cardId, playerId, { mark: '', nums: [n] });
      } else {
        const nextNums = cur.nums.slice();
        const idx = nextNums.indexOf(n);
        if (idx >= 0) nextNums.splice(idx, 1);
        else {
          nextNums.push(n);
          nextNums.sort((a, b) => a - b);
        }
        setCellRaw(cardId, playerId, { mark: '', nums: nextNums });
      }
    }

    renderNotebook();
  }

  function setActivePen(pen) {
    activePen = String(pen);
    document.querySelectorAll('[data-pen]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.pen === activePen);
    });
  }

  function closeRowPicker() {
    activeRowPicker = null;
    $('row-picker').classList.add('hidden');
  }

  function syncRowPickerButtons() {
    if (!activeRowPicker) return;
    const { cardId, category } = activeRowPicker;
    const isClueO = clueConfirmed[category] === cardId;
    const isBulkX = !!bulkXBackups[cardId];
    const btnO = $('btn-row-clue-o');
    const btnX = $('btn-row-bulk-x');
    btnO.classList.toggle('on', isClueO);
    btnO.textContent = isClueO ? '⭕ O 확정 해제' : '⭕ O 확정 (최종지목 연동)';
    btnX.classList.toggle('on', isBulkX);
    btnX.textContent = isBulkX ? '↩️ 일괄 X 되돌리기 (복원)' : '✕ 나머지 칸 일괄 X';
  }

  function openRowPicker(item, cellEl) {
    AudioMgr.sfxClick();
    activeRowPicker = {
      cardId: item.id,
      category: item.category,
      cardName: item.shortName || item.name
    };
    $('row-picker-title').textContent = `📌 ${activeRowPicker.cardName}`;
    syncRowPickerButtons();

    const picker = $('row-picker');
    picker.classList.remove('hidden');

    const rect = cellEl.getBoundingClientRect();
    const pw = 236;
    const ph = 114;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = Math.min(vw - pw - 8, Math.max(8, rect.left + 12));
    let top = rect.bottom + 4;
    if (top + ph > vh - 8) top = Math.max(8, rect.top - ph - 4);
    picker.style.left = `${Math.round(left)}px`;
    picker.style.top = `${Math.round(top)}px`;
  }

  function toggleRowClueO() {
    if (!activeRowPicker) return;
    AudioMgr.sfxNoteTick();
    const { cardId, category } = activeRowPicker;
    if (clueConfirmed[category] === cardId) {
      clueConfirmed[category] = null;
    } else {
      clueConfirmed[category] = cardId;
    }
    renderNotebook();
    closeRowPicker();
  }

  function toggleRowBulkX() {
    if (!activeRowPicker) return;
    AudioMgr.sfxNoteTick();
    const { cardId } = activeRowPicker;
    const cols = getNotebookColumns();

    if (bulkXBackups[cardId]) {
      const prev = bulkXBackups[cardId];
      cols.forEach(pl => {
        if (Object.prototype.hasOwnProperty.call(prev, pl.id)) {
          setCellRaw(cardId, pl.id, prev[pl.id]);
        }
      });
      delete bulkXBackups[cardId];
    } else {
      const snap = {};
      cols.forEach(pl => {
        snap[pl.id] = cloneCell(notebookData[`${cardId}__${pl.id}`]);
      });
      bulkXBackups[cardId] = snap;
      cols.forEach(pl => {
        const cur = getCellData(cardId, pl.id);
        if (cur.mark !== 'O') {
          setCellRaw(cardId, pl.id, { mark: 'X', nums: [] });
        }
      });
    }
    renderNotebook();
    closeRowPicker();
  }

  function renderNotebook() {
    if (!gameData || !curRoom) return;
    const state = curRoom.state;
    const mode = state ? state.mode : curRoom.mode;
    const reg = Engine.buildRegistry(gameData, mode);
    const cols = getNotebookColumns();

    const me = state && curRoom.myPlayerIdx >= 0 ? state.players[curRoom.myPlayerIdx] : null;
    const myHandSet = new Set(me ? me.hand : []);
    const publicSet = new Set(state ? (state.publicCards || []) : []);

    const table = $('clue-sheet');
    table.innerHTML = '';

    const thead = document.createElement('thead');
    const hTr = document.createElement('tr');
    const itemTh = document.createElement('th');
    itemTh.className = 'col-item';
    itemTh.textContent = '증거 카드 (클릭: O/X)';
    hTr.appendChild(itemTh);

    cols.forEach(pl => {
      const th = document.createElement('th');
      const isMeCol = pl.id === curRoom.myPlayerId;
      th.innerHTML =
        `<div class="col-head-inner">` +
        `<div class="col-head-ava">${Art.getDetectiveSvg(pl.detectiveId, 'front')}</div>` +
        `<div class="col-head-nm" title="${pl.name}">${isMeCol ? '★' : ''}${pl.name}</div>` +
        `</div>`;
      hTr.appendChild(th);
    });
    thead.appendChild(hTr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    const sections = [
      { title: '🐾 1. 누구 (용의자 6)', items: reg.suspects },
      { title: '🧰 2. 도구 (6)', items: reg.weapons },
      { title: `🏰 3. 장소 (${reg.rooms.length})`, items: reg.rooms }
    ];

    sections.forEach(sec => {
      const divTr = document.createElement('tr');
      divTr.className = 'sec-divider';
      const divTd = document.createElement('td');
      divTd.colSpan = cols.length + 1;
      divTd.textContent = sec.title;
      divTr.appendChild(divTd);
      tbody.appendChild(divTr);

      sec.items.forEach(item => {
        const isMine = myHandSet.has(item.id);
        const isPub = publicSet.has(item.id);
        const isClueO = clueConfirmed[item.category] === item.id;
        const isBulkX = !!bulkXBackups[item.id];

        const tr = document.createElement('tr');
        const rowCls = [];
        if (isMine) rowCls.push('row-mine');
        else if (isPub) rowCls.push('row-pub');
        if (isClueO) rowCls.push('row-clue-o');
        if (isBulkX) rowCls.push('row-x-bulk');
        tr.className = rowCls.join(' ');

        const nameTd = document.createElement('td');
        nameTd.className = 'item-cell';
        let badgeHtml = '';
        if (isClueO) badgeHtml += `<span class="own-tag clue-o">⭕ O</span>`;
        if (isMine) badgeHtml += `<span class="own-tag mine">내 손패</span>`;
        else if (isPub) badgeHtml += `<span class="own-tag pub">공개</span>`;

        nameTd.innerHTML =
          `<div class="item-cell-inner">` +
          `<div class="nb-thumb">${Art.getCardSvg(item.id)}</div>` +
          `<span class="nb-name" title="${item.name} (클릭해 O 확정 / 일괄 X)">${item.shortName || item.name}</span>` +
          `${badgeHtml}` +
          `</div>`;
        nameTd.addEventListener('click', e => {
          e.stopPropagation();
          openRowPicker(item, nameTd);
        });
        tr.appendChild(nameTd);

        cols.forEach(pl => {
          const td = document.createElement('td');
          td.className = 'note-cell';
          const d = getCellData(item.id, pl.id);
          let valHtml = '';
          if (d.mark === 'O') valHtml += `<span class="mk-o">O</span>`;
          else if (d.mark === 'X') valHtml += `<span class="mk-x">X</span>`;
          if (d.nums && d.nums.length) {
            d.nums.forEach(n => {
              valHtml += `<span class="mk-num n${n}">${n}</span>`;
            });
          }
          td.innerHTML = `<div class="cell-val">${valHtml}</div>`;
          td.addEventListener('click', e => {
            e.stopPropagation();
            closeRowPicker();
            handleCellOneTouch(item.id, pl.id);
          });
          tr.appendChild(td);
        });

        tbody.appendChild(tr);
      });
    });

    table.appendChild(tbody);
  }

  function renderSeats() {
    if (!gameData || !curRoom) return;
    const layer = $('seats-layer');
    layer.innerHTML = '';

    const isPlaying = curRoom.status === 'playing' && curRoom.state;
    const state = curRoom.state;
    const mySeatIdx = curRoom.mySeatIdx;

    if (!isPlaying) {
      for (let sIdx = 0; sIdx < 6; sIdx++) {
        const slot = curRoom.seats[sIdx];
        const relPos = getSeatRelPos(sIdx, mySeatIdx);
        const pose = getPoseForRelPos(relPos);
        const node = document.createElement('div');
        const isMe = slot && slot.id === curRoom.myPlayerId;
        const canEditBot = curRoom.isHost && (!slot || slot.isBot);
        node.className = `seat-node pos-${relPos}` +
          (isMe ? ' is-me clickable' : '') +
          (!slot ? ' is-empty' : '') +
          (canEditBot ? ' clickable' : '');

        if (!slot) {
          node.innerHTML = `<div class="seat-empty-pill">${curRoom.isHost ? '+ 봇 배치' : '빈 자리'}</div>`;
          if (curRoom.isHost) {
            node.addEventListener('click', () => openSeatBotModal(sIdx));
          }
        } else {
          const diffObj = slot.isBot ? gameData.botDifficulties.find(b => b.id === slot.botDiff) : null;
          const tagHtml = isMe
            ? `<span class="seat-status-tag checking">캐릭터 변경</span>`
            : (diffObj ? `<span class="seat-status-tag passed">${diffObj.icon} ${diffObj.name}</span>` : `<span class="seat-status-tag turn">친구</span>`);
          node.innerHTML =
            `<div class="seat-sprite-wrap">${Art.getDetectiveSvg(slot.detectiveId, pose)}</div>` +
            `<div class="seat-meta">` +
            `<div class="seat-nick">${slot.name}${slot.id === curRoom.hostId ? ' 👑' : ''}</div>` +
            `${tagHtml}` +
            `</div>`;
          if (isMe) {
            node.addEventListener('click', openDetectiveModal);
          } else if (curRoom.isHost && slot.isBot) {
            node.addEventListener('click', () => openSeatBotModal(sIdx));
          }
        }
        layer.appendChild(node);
      }
      return;
    }

    const sug = state.activeSuggestion;
    const hasRefuter = !!(sug && typeof sug.refuterIdx === 'number' && sug.refuterIdx >= 0 && state.players[sug.refuterIdx]);

    state.players.forEach((p, pIdx) => {
      const relPos = getSeatRelPos(p.seatIndex, mySeatIdx);
      const pose = getPoseForRelPos(relPos);
      const isMe = pIdx === curRoom.myPlayerIdx;
      const isTurn = state.status === 'playing' && state.phase !== 'PREP_PAUSE' && state.turnIndex === pIdx;
      const isRefuterHighlight = hasRefuter && state.phase === 'ROUND_PAUSE' && sug.refuterIdx === pIdx;
      const isCheckingNow = sug && state.phase === 'REFUTE_WAIT' && sug.currentCheckerIdx === pIdx;
      const hasPassed = sug && Array.isArray(sug.passedIndices) && sug.passedIndices.includes(pIdx);

      const node = document.createElement('div');
      node.className = `seat-node pos-${relPos}` +
        (isMe ? ' is-me' : '') +
        (isTurn ? ' is-turn' : '') +
        (p.eliminated ? ' is-eliminated' : '');

      let stHtml = '';
      if (p.eliminated) stHtml = `<span class="seat-status-tag passed">탈락</span>`;
      else if (isRefuterHighlight) stHtml = `<span class="seat-status-tag refuted">✨ 카드 제시!</span>`;
      else if (isCheckingNow) stHtml = `<span class="seat-status-tag checking">🃏 확인 중...</span>`;
      else if (hasPassed) stHtml = `<span class="seat-status-tag passed">없음(패스)</span>`;
      else if (isTurn) stHtml = `<span class="seat-status-tag turn">🔎 차례</span>`;

      node.innerHTML =
        `<div class="seat-sprite-wrap">${Art.getDetectiveSvg(p.detectiveId, pose)}</div>` +
        `<div class="seat-meta">` +
        `<div class="seat-nick${isRefuterHighlight ? ' nick-glow' : ''}">${isRefuterHighlight ? '★ ' : ''}${p.name}${isMe ? ' (나)' : ''}</div>` +
        `${stHtml}` +
        `</div>`;
      layer.appendChild(node);
    });
  }

  function renderTableCenter() {
    if (!gameData || !curRoom) return;
    const wrap = $('table-center-layer');
    wrap.innerHTML = '';

    if (curRoom.status !== 'playing' || !curRoom.state) {
      const seatedCount = curRoom.seats.filter(Boolean).length;
      const card = document.createElement('div');
      card.className = 'paper-box lobby-center-card';

      const pausePresets = gameData.pausePresets || [];
      const curPause = pausePresets.find(p => p.id === curRoom.pausePreset) || pausePresets[1];

      if (curRoom.isHost) {
        card.innerHTML =
          `<div class="lobby-row"><strong>모드</strong><div class="mini-seg">` +
          `<button data-cfg-mode="classic" class="${curRoom.mode === 'classic' ? 'active' : ''}">일반 9방</button>` +
          `<button data-cfg-mode="quick" class="${curRoom.mode === 'quick' ? 'active' : ''}">퀵 6방</button>` +
          `</div></div>` +
          `<div class="lobby-row"><strong>정리 시간</strong><div class="mini-seg">` +
          pausePresets.map(p => `<button data-cfg-pause="${p.id}" class="${curRoom.pausePreset === p.id ? 'active' : ''}">${p.name}</button>`).join('') +
          `</div></div>` +
          `<div class="lobby-row"><strong>턴 타이머</strong><div class="mini-seg">` +
          `<button data-cfg-timer="45" class="${curRoom.timerSec === 45 ? 'active' : ''}">45초</button>` +
          `<button data-cfg-timer="30" class="${curRoom.timerSec === 30 ? 'active' : ''}">30초</button>` +
          `<button data-cfg-timer="0" class="${curRoom.timerSec === 0 ? 'active' : ''}">무제한</button>` +
          `</div></div>` +
          `<div style="font-size:10px;color:var(--ink-muted);text-align:center;">${curPause ? curPause.desc : ''} · 반시계 진행 (${seatedCount}/4~6명)</div>` +
          `<div style="display:flex;gap:5px;">` +
          `<button id="btn-center-det" class="btn-paper" style="flex:1;padding:6px 4px;font-size:11.5px;">🕵️ 내 캐릭터</button>` +
          `<button id="btn-center-start" class="btn-brass" style="flex:1.25;padding:6px 4px;font-size:12px;" ${seatedCount < 4 || seatedCount > 6 ? 'disabled' : ''}>🔎 수사 시작!</button>` +
          `</div>`;

        card.querySelectorAll('[data-cfg-mode]').forEach(b => b.addEventListener('click', () => {
          AudioMgr.sfxClick();
          netCtrl.updateRoomConfig({ mode: b.dataset.cfgMode });
        }));
        card.querySelectorAll('[data-cfg-pause]').forEach(b => b.addEventListener('click', () => {
          AudioMgr.sfxClick();
          netCtrl.updateRoomConfig({ pausePreset: b.dataset.cfgPause });
        }));
        card.querySelectorAll('[data-cfg-timer]').forEach(b => b.addEventListener('click', () => {
          AudioMgr.sfxClick();
          netCtrl.updateRoomConfig({ timerSec: Number(b.dataset.cfgTimer) });
        }));
        card.querySelector('#btn-center-det').addEventListener('click', openDetectiveModal);
        card.querySelector('#btn-center-start').addEventListener('click', () => {
          AudioMgr.unlock();
          AudioMgr.sfxClick();
          resetNotebookManual();
          lastAutoMapTurnKey = '';
          mapDismissedTurnKey = '';
          lastAutoSuggestSeq = -1;
          lastSoundSeq = -1;
          lastGameOverShown = false;
          AudioMgr.startBGM();
          netCtrl.startGame();
        });
      } else {
        card.innerHTML =
          `<div style="text-align:center;font-weight:800;">방장이 수사 시작을 준비 중 (${seatedCount}명)</div>` +
          `<div style="font-size:10.5px;color:var(--ink-muted);text-align:center;">${curRoom.mode === 'quick' ? '퀵 6방' : '일반 9방'} · ${curPause ? curPause.desc : ''}</div>` +
          `<button id="btn-center-det" class="btn-brass" style="width:100%;padding:7px;">🕵️ 내 캐릭터 고르기</button>`;
        card.querySelector('#btn-center-det').addEventListener('click', openDetectiveModal);
      }

      wrap.appendChild(card);
      return;
    }

    const state = curRoom.state;
    const reg = Engine.buildRegistry(gameData, state.mode);
    const sug = state.activeSuggestion;
    const myIdx = curRoom.myPlayerIdx;

    if (state.phase === 'PREP_PAUSE') {
      const box = document.createElement('div');
      box.className = 'paper-box lobby-center-card';
      box.style.textAlign = 'center';
      const orderNames = getNotebookColumns().map(pl => pl.name).join(' → ');
      const skipBtnHtml = curRoom.isHost
        ? `<button id="btn-prep-skip" class="btn-brass" style="width:100%;padding:7px;font-size:12px;">▶ 정리 완료 · 1턴 바로 시작!</button>`
        : `<div style="font-size:10.5px;color:var(--ink-muted);">잠시 후 1턴이 자동으로 시작됩니다.</div>`;
      box.innerHTML =
        `<div style="font-family:var(--font-serif);font-weight:700;font-size:13.5px;color:#92400e;">📋 사건 브리핑 — 수첩 정리 시간</div>` +
        `<div style="font-size:11px;line-height:1.45;color:var(--ink);">오른쪽 수첩에 <strong>내 손패</strong>와 <strong>공개 증거</strong>를 먼저 표시하고<br/>주변 탐정 순서를 확인하세요!</div>` +
        `<div style="font-size:10.5px;background:var(--paper-2);padding:5px 7px;border-radius:7px;font-weight:800;">↺ 반시계 순서: ${orderNames}</div>` +
        `${skipBtnHtml}`;
      const skipBtn = box.querySelector('#btn-prep-skip');
      if (skipBtn) {
        skipBtn.addEventListener('click', () => {
          AudioMgr.sfxClick();
          netCtrl.skipPause();
        });
      }
      wrap.appendChild(box);
      return;
    }

    if (sug && (state.phase === 'REFUTE_WAIT' || state.phase === 'REFUTE_STEP_PAUSE' || state.phase === 'ROUND_PAUSE')) {
      const asker = state.players[sug.askerIdx];
      const askerRel = getSeatRelPos(asker.seatIndex, curRoom.mySeatIdx);
      const bubble = document.createElement('div');
      bubble.className = `speech-bubble tail-${askerRel}`;

      const trioIds = [sug.suspect, sug.weapon, sug.room];
      const isMyCheck = state.phase === 'REFUTE_WAIT' && sug.currentCheckerIdx === myIdx;
      const myMatches = isMyCheck ? (sug.currentMatches || []) : [];
      const hasRefuter = typeof sug.refuterIdx === 'number' && sug.refuterIdx >= 0 && !!state.players[sug.refuterIdx];
      const isRefutedDone = state.phase === 'ROUND_PAUSE' && hasRefuter;
      const isAskerMe = sug.askerIdx === myIdx;

      let subText = '';
      if (state.phase === 'REFUTE_WAIT') {
        const checker = state.players[sug.currentCheckerIdx];
        if (isMyCheck) {
          subText = myMatches.length > 0
            ? '✨ 빛나는 카드 중 1장을 눌러 제시하세요!'
            : '가진 카드가 없습니다. 아래 [제출할 카드 없음] 버튼을 누르세요.';
        } else {
          subText = `🃏 ${checker ? checker.name : ''}님이 반박 카드를 확인 중...`;
        }
      } else if (state.phase === 'REFUTE_STEP_PAUSE') {
        const actor = sug.lastEvent && state.players[sug.lastEvent.actorIdx] ? state.players[sug.lastEvent.actorIdx] : null;
        subText = `❌ ${actor ? actor.name : ''}님: 없음(패스) · 수첩에 X를 기록하세요!`;
      } else if (state.phase === 'ROUND_PAUSE') {
        if (isRefutedDone) {
          const refuter = state.players[sug.refuterIdx];
          subText = isAskerMe
            ? `✨ ${refuter.name}님이 빛나는 카드를 보여줬습니다! 수첩에 O 기록!`
            : `❗ ${refuter.name}님이 3장 중 1장을 제시했습니다! 수첩에 기록!`;
        } else {
          subText = '❗ 아무도 반박하지 못했습니다! 수첩을 정리하세요!';
        }
      }

      const cardsHtml = trioIds.map(cid => {
        const c = reg.cardsById[cid];
        let cls = 'clue-card';
        let bang = '';
        if (isMyCheck && myMatches.includes(cid)) {
          cls += ' blink-pick';
        } else if (isRefutedDone && isAskerMe && sug.shownCardId === cid) {
          cls += ' blink-revealed';
        } else if (isRefutedDone && !isAskerMe) {
          cls += ' blink-secret';
          bang = `<span class="secret-bang">!</span>`;
        }
        return `<div class="${cls}" data-trio-card="${cid}">` +
          `${bang}` +
          `<span class="cat-pill">${Art.getCategoryLabel(c.category)}</span>` +
          `<div class="art-frame">${Art.getCardSvg(cid)}</div>` +
          `<div class="card-nm">${c.shortName || c.name}</div>` +
          `</div>`;
      }).join('');

      let actionsHtml = '';
      if (isMyCheck && myMatches.length === 0) {
        actionsHtml = `<div class="bubble-actions"><button id="btn-refute-pass" class="btn-crimson" style="width:100%;padding:6px;font-size:11.5px;">❌ 제출할 카드 없음 (패스)</button></div>`;
      } else if (curRoom.isHost && (state.phase === 'REFUTE_STEP_PAUSE' || state.phase === 'ROUND_PAUSE')) {
        actionsHtml = `<div class="bubble-actions"><button id="btn-bubble-skip" class="btn-paper" style="width:100%;padding:5px;font-size:11px;">▶ 정리 끝 · 바로 넘기기 (Space)</button></div>`;
      }

      bubble.innerHTML =
        `<div class="speech-tail"></div>` +
        `<div class="bubble-head">💬 <span>${asker.name}</span>의 추리</div>` +
        `<div class="trio-cards">${cardsHtml}</div>` +
        `<div id="bubble-sub-msg" class="bubble-sub">${subText}</div>` +
        `${actionsHtml}`;

      if (isMyCheck && myMatches.length > 0) {
        bubble.querySelectorAll('[data-trio-card]').forEach(el => {
          const cid = el.dataset.trioCard;
          if (!myMatches.includes(cid)) return;
          el.addEventListener('click', () => {
            AudioMgr.sfxCardFlip();
            netCtrl.dispatchState(cur => Engine.submitRefutationCard(cur, gameData, myIdx, cid));
          });
        });
      }

      const passBtn = bubble.querySelector('#btn-refute-pass');
      if (passBtn) {
        passBtn.addEventListener('click', () => {
          AudioMgr.sfxClick();
          netCtrl.dispatchState(cur => Engine.submitRefutationPass(cur, gameData, myIdx));
        });
      }

      const bSkip = bubble.querySelector('#btn-bubble-skip');
      if (bSkip) {
        bSkip.addEventListener('click', () => {
          AudioMgr.sfxClick();
          netCtrl.skipPause();
        });
      }

      wrap.appendChild(bubble);
      return;
    }

    const curP = state.players[state.turnIndex];
    const isMyTurn = state.status === 'playing' && state.turnIndex === myIdx;
    const box = document.createElement('div');
    box.className = 'paper-box lobby-center-card';
    box.style.textAlign = 'center';

    let msg = `${curP ? curP.name : ''}님의 차례입니다.`;
    let btns = '';

    if (state.status === 'finished') {
      msg = '🏆 사건이 종결되었습니다!';
      btns = `<button id="btn-c-res" class="btn-brass" style="flex:1;padding:7px;">🏆 결과 보기</button>`;
    } else if (isMyTurn && (state.phase === 'ROLL_OR_PORTAL' || state.phase === 'MOVE')) {
      msg = state.mode === 'quick' ? '⚡ 내 차례! 지도에서 이동할 방을 선택하세요.' : '🎲 내 차례! 주사위를 던져 이동하세요.';
      btns = `<button id="btn-c-map" class="btn-brass" style="flex:1;padding:7px;font-size:12px;">🗺️ 지도 &amp; 주사위 열기</button>`;
    } else if (isMyTurn && state.phase === 'SUGGEST') {
      const rm = curP && curP.pos && curP.pos.id ? reg.roomsById[curP.pos.id] : null;
      msg = `📍 [${rm ? rm.name : '방'}] 도착! 추리를 제시하세요.`;
      btns =
        `<button id="btn-c-sug" class="btn-brass" style="flex:1.2;padding:7px;font-size:12px;">🔍 추리하기</button>` +
        `<button id="btn-c-end" class="btn-dark" style="flex:0.8;padding:7px;font-size:11.5px;">턴 종료</button>`;
    } else if (isMyTurn && state.phase === 'TURN_END') {
      msg = '복도에 도착했습니다. 최종 지목하거나 턴을 마치세요.';
      btns = `<button id="btn-c-end" class="btn-brass" style="flex:1;padding:7px;font-size:12px;">다음 차례로 ▶</button>`;
    } else {
      if (state.phase === 'ROLL_OR_PORTAL') {
        msg = `🎲 ${curP ? curP.name : ''}님이 주사위를 던지고 있습니다...`;
      } else if (state.phase === 'MOVE') {
        if (state.mode === 'classic' && state.diceValue > 0) {
          const dPair = state.dicePair && state.dicePair.length === 2 ? `(${state.dicePair[0]}+${state.dicePair[1]}) ` : '';
          msg = `🎲 ${curP.name}님 주사위 ${dPair}${state.diceValue}칸 이동 중...`;
        } else {
          msg = `⚡ ${curP ? curP.name : ''}님이 이동할 방을 고르고 있습니다...`;
        }
      } else if (state.phase === 'SUGGEST') {
        const rm = curP && curP.pos && curP.pos.id ? reg.roomsById[curP.pos.id] : null;
        msg = `🚪 ${curP.name}님이 [${rm ? rm.name : '방'}]에서 추리를 준비 중...`;
      } else {
        msg = `⏳ ${curP ? curP.name : ''}님이 턴을 마무리하고 있습니다...`;
      }
      btns = `<button id="btn-c-map" class="btn-paper" style="flex:1;padding:5px;font-size:11px;">🗺️ 지도 현황 보기</button>`;
    }

    box.innerHTML =
      `<div style="font-family:var(--font-serif);font-weight:700;font-size:12.5px;line-height:1.4;">${msg}</div>` +
      (btns ? `<div style="display:flex;gap:6px;">${btns}</div>` : '');

    const cMap = box.querySelector('#btn-c-map');
    if (cMap) cMap.addEventListener('click', () => { AudioMgr.sfxClick(); openMapModal(); });
    const cSug = box.querySelector('#btn-c-sug');
    if (cSug) cSug.addEventListener('click', () => { AudioMgr.sfxClick(); openSuggestModal(); });
    const cEnd = box.querySelector('#btn-c-end');
    if (cEnd) cEnd.addEventListener('click', () => { AudioMgr.sfxClick(); netCtrl.dispatchState(s => Engine.endTurn(s, gameData)); });
    const cRes = box.querySelector('#btn-c-res');
    if (cRes) cRes.addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-gameover').classList.remove('hidden'); });

    wrap.appendChild(box);
  }

  function renderHandBar() {
    const bar = $('hand-bar');
    bar.innerHTML = '';
    if (!curRoom || curRoom.status !== 'playing' || !curRoom.state) {
      bar.innerHTML = `<span class="hand-label">🕵️ 내 자리(6시)를 눌러 캐릭터를, 빈 자리를 눌러 봇 난이도를 설정하세요! (반시계 방향 진행)</span>`;
      return;
    }
    const state = curRoom.state;
    const reg = Engine.buildRegistry(gameData, state.mode);
    const me = state.players[curRoom.myPlayerIdx];

    const hGrp = document.createElement('div');
    hGrp.className = 'hand-group';
    hGrp.innerHTML = `<span class="hand-label">🃏 내 손패(${me ? me.hand.length : 0})</span>`;
    if (me && me.hand) {
      me.hand.forEach(cid => {
        const c = reg.cardsById[cid];
        if (!c) return;
        const sp = document.createElement('span');
        sp.className = 'mini-chip';
        sp.innerHTML = `<span class="thumb">${Art.getCardSvg(cid)}</span><span>${c.shortName || c.name}</span>`;
        hGrp.appendChild(sp);
      });
    }
    bar.appendChild(hGrp);

    if (state.publicCards && state.publicCards.length > 0) {
      const pGrp = document.createElement('div');
      pGrp.className = 'hand-group';
      pGrp.innerHTML = `<span class="hand-label">📌 공개 증거(${state.publicCards.length})</span>`;
      state.publicCards.forEach(cid => {
        const c = reg.cardsById[cid];
        if (!c) return;
        const sp = document.createElement('span');
        sp.className = 'mini-chip public';
        sp.innerHTML = `<span class="thumb">${Art.getCardSvg(cid)}</span><span>${c.shortName || c.name}</span>`;
        pGrp.appendChild(sp);
      });
      bar.appendChild(pGrp);
    }
  }

  function renderMapModal() {
    if (!curRoom || !curRoom.state || !gameData) return;
    const state = curRoom.state;
    const reg = Engine.buildRegistry(gameData, state.mode);
    const myIdx = curRoom.myPlayerIdx;
    const curP = state.players[state.turnIndex];
    const isMyTurn = state.status === 'playing' && state.turnIndex === myIdx;
    const isMyMove = isMyTurn && state.phase === 'MOVE';

    $('map-modal-title').textContent = state.mode === 'quick'
      ? `🗺️ 지도 (퀵 6방) — ${curP ? curP.name : ''}님`
      : `🗺️ 지도 (일반 9방) — ${curP ? curP.name : ''}님`;

    const stage = $('map-stage-wrap');
    stage.innerHTML = '';

    const reachRooms = new Set(isMyMove ? (state.reachable.rooms || []) : []);
    const reachTiles = new Set(isMyMove ? (state.reachable.tiles || []).map(([r, c]) => `${r},${c}`) : []);
    const me = state.players[myIdx];
    const myRoomId = me && me.pos && me.pos.type === 'room' ? me.pos.id : null;

    const makeTok = (p, idx) => {
      const sp = document.createElement('span');
      sp.className = 'map-tok' + (idx === myIdx ? ' is-me' : '');
      sp.title = p.name;
      sp.innerHTML = Art.getDetectiveSvg(p.detectiveId, 'front');
      return sp;
    };

    if (state.mode === 'quick') {
      const grid = document.createElement('div');
      grid.className = 'quick-grid';
      reg.rooms.forEach(rm => {
        const box = document.createElement('div');
        const canClick = reachRooms.has(rm.id);
        box.className = 'room-box' + (canClick ? ' reachable' : '') + (myRoomId === rm.id ? ' current-room' : '');
        box.innerHTML = `<div class="room-art">${Art.getCardSvg(rm.id)}</div><div class="room-name">${rm.name}</div>`;
        const tray = document.createElement('div');
        tray.className = 'token-tray';
        state.players.forEach((p, idx) => {
          if (p.pos && p.pos.type === 'room' && p.pos.id === rm.id) tray.appendChild(makeTok(p, idx));
        });
        box.appendChild(tray);
        if (canClick) {
          box.addEventListener('click', () => {
            AudioMgr.sfxClick();
            netCtrl.dispatchState(s => Engine.moveToRoom(s, gameData, rm.id));
          });
        }
        grid.appendChild(box);
      });
      stage.appendChild(grid);
    } else {
      const grid = document.createElement('div');
      grid.className = 'classic-grid';

      reg.rooms.forEach(rm => {
        const box = document.createElement('div');
        const canClick = reachRooms.has(rm.id);
        box.className = 'room-box' + (canClick ? ' reachable' : '') + (myRoomId === rm.id ? ' current-room' : '');
        box.style.gridRow = `${rm.rect.r + 1} / span ${rm.rect.rows}`;
        box.style.gridColumn = `${rm.rect.c + 1} / span ${rm.rect.cols}`;

        const pTag = rm.portalTo && reg.roomsById[rm.portalTo]
          ? `<span class="portal-tag" style="background:${rm.portalColor || '#7e22ce'};">🌀포탈</span>` : '';
        box.innerHTML = `<div class="room-name">${rm.shortName}</div>${pTag}`;
        const tray = document.createElement('div');
        tray.className = 'token-tray';
        state.players.forEach((p, idx) => {
          if (p.pos && p.pos.type === 'room' && p.pos.id === rm.id) tray.appendChild(makeTok(p, idx));
        });
        box.appendChild(tray);
        if (canClick) {
          box.addEventListener('click', () => {
            AudioMgr.sfxClick();
            netCtrl.dispatchState(s => Engine.moveToRoom(s, gameData, rm.id));
          });
        }
        grid.appendChild(box);
      });

      for (let r = 0; r < reg.size; r++) {
        for (let c = 0; c < reg.size; c++) {
          if (!Engine.isCorridorTile(reg, r, c)) continue;
          const tile = document.createElement('div');
          const key = `${r},${c}`;
          const isDoor = !!reg.entryToRooms[key];
          const canClick = reachTiles.has(key);
          tile.className = 'corr-tile' + (isDoor ? ' door' : '') + (canClick ? ' reachable' : '');
          tile.style.gridRow = String(r + 1);
          tile.style.gridColumn = String(c + 1);

          const occIdx = state.players.findIndex(p => p.pos && p.pos.type === 'corridor' && p.pos.r === r && p.pos.c === c);
          if (occIdx >= 0) tile.appendChild(makeTok(state.players[occIdx], occIdx));
          if (canClick) {
            tile.addEventListener('click', () => {
              AudioMgr.sfxClick();
              netCtrl.dispatchState(s => Engine.moveToTile(s, gameData, r, c));
            });
          }
          grid.appendChild(tile);
        }
      }
      stage.appendChild(grid);
    }

    const diceBtn = $('btn-dice-visual');
    const portalBtn = $('btn-map-portal');
    const endBtn = $('btn-map-endturn');
    const statusEl = $('map-turn-status');

    portalBtn.classList.add('hidden');
    endBtn.classList.add('hidden');

    if (state.mode === 'classic') {
      diceBtn.classList.remove('hidden');
      const d1 = state.dicePair && state.dicePair.length === 2 ? state.dicePair[0] : 5;
      const d2 = state.dicePair && state.dicePair.length === 2 ? state.dicePair[1] : 2;
      renderDieFace($('die-1'), d1);
      renderDieFace($('die-2'), d2);

      const canRollNow = isMyTurn && state.phase === 'ROLL_OR_PORTAL' && !isRollingAnim;
      diceBtn.disabled = !canRollNow;

      if (state.phase === 'ROLL_OR_PORTAL') {
        $('dice-label').textContent = isMyTurn ? '🎲 클릭해서 주사위 던지기!' : `${curP.name}님이 주사위를 준비 중...`;
        if (isMyTurn) {
          const pDest = Engine.canUsePortal(gameData, state, myIdx);
          if (pDest && reg.roomsById[pDest]) {
            portalBtn.classList.remove('hidden');
            portalBtn.textContent = `🌀 포탈 → ${reg.roomsById[pDest].shortName}`;
            statusEl.textContent = '주사위를 클릭해 던지거나, 포탈로 건너편 방에 즉시 이동하세요!';
          } else {
            statusEl.textContent = '내 차례입니다! 아래 주사위를 클릭해 굴려 주세요.';
          }
        } else {
          statusEl.textContent = `${curP.name}님의 이동 현황입니다.`;
        }
      } else if (state.phase === 'MOVE') {
        $('dice-label').textContent = `🎲 ${d1} + ${d2} = ${state.diceValue}칸!`;
        statusEl.textContent = isMyTurn
          ? '노랗게 빛나는 방이나 복도 칸을 클릭해 배치하세요!'
          : `${curP.name}님이 이동 위치를 고르고 있습니다.`;
      } else if (state.phase === 'TURN_END' && isMyTurn) {
        $('dice-label').textContent = state.diceValue ? `🎲 ${d1} + ${d2} = ${state.diceValue}` : '이동 완료';
        statusEl.textContent = '복도에 도착했습니다. 턴을 종료하거나 최종 지목하세요.';
        endBtn.classList.remove('hidden');
      } else {
        $('dice-label').textContent = state.diceValue ? `🎲 ${d1} + ${d2} = ${state.diceValue}` : '달빛 저택 지도';
        statusEl.textContent = '지도 현황을 확인하고 있습니다.';
      }
    } else {
      diceBtn.classList.add('hidden');
      if (state.phase === 'MOVE') {
        statusEl.textContent = isMyTurn
          ? '⚡ 퀵 모드: 원하는 방을 클릭하면 탐정 말이 즉시 배치됩니다!'
          : `⚡ ${curP.name}님이 이동할 방을 고르고 있습니다.`;
      } else {
        statusEl.textContent = '⚡ 퀵 모드 6개 방 현황';
      }
    }
  }

  function openMapModal() {
    if (!curRoom || !curRoom.state) return;
    renderMapModal();
    $('modal-map').classList.remove('hidden');
  }

  function renderLogModal() {
    if (!curRoom || !curRoom.state || !gameData) return;
    const state = curRoom.state;
    const reg = Engine.buildRegistry(gameData, state.mode);
    const list = $('log-list');
    list.innerHTML = '';

    (state.logs || []).forEach(entry => {
      const row = document.createElement('div');
      row.className = `log-row type-${entry.type || 'info'}`;
      let cardsHtml = '';
      if (Array.isArray(entry.cards) && entry.cards.length) {
        cardsHtml = `<div class="log-cards-row">` +
          entry.cards.map(cid => {
            const c = reg.cardsById[cid];
            if (!c) return '';
            return `<span class="mini-chip"><span class="thumb">${Art.getCardSvg(cid)}</span><span>${c.shortName || c.name}</span></span>`;
          }).join('') +
          `</div>`;
      }
      row.innerHTML = `<div><strong>[T${entry.turn}]</strong> ${entry.text}</div>${cardsHtml}`;
      list.appendChild(row);
    });
    list.scrollTop = list.scrollHeight;
  }

  function openSuggestModal() {
    if (!curRoom || !curRoom.state || curRoom.state.phase !== 'SUGGEST') return;
    const state = curRoom.state;
    const reg = Engine.buildRegistry(gameData, state.mode);
    const me = state.players[curRoom.myPlayerIdx];
    const rm = me && me.pos && me.pos.id ? reg.roomsById[me.pos.id] : null;
    if (!rm) return;

    $('sug-room-banner').innerHTML = `📍 현재 장소(고정): <strong>${rm.name}</strong>`;
    sugPick = { suspect: reg.suspects[0].id, weapon: reg.weapons[0].id };

    const draw = () => {
      const fill = (elId, arr, key) => {
        const el = $(elId);
        el.innerHTML = '';
        arr.forEach(item => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'pick-card-btn' + (sugPick[key] === item.id ? ' selected' : '');
          b.innerHTML = `<div class="art">${Art.getCardSvg(item.id)}</div><span>${item.shortName || item.name}</span>`;
          b.addEventListener('click', () => { AudioMgr.sfxClick(); sugPick[key] = item.id; draw(); });
          el.appendChild(b);
        });
      };
      fill('sug-suspect-grid', reg.suspects, 'suspect');
      fill('sug-weapon-grid', reg.weapons, 'weapon');
    };
    draw();
    $('modal-suggest').classList.remove('hidden');
  }

  function openAccuseModal() {
    if (!curRoom || !curRoom.state || curRoom.state.status !== 'playing') return;
    const reg = Engine.buildRegistry(gameData, curRoom.state.mode);

    const cSus = clueConfirmed.suspect && reg.cardsById[clueConfirmed.suspect] ? clueConfirmed.suspect : null;
    const cWea = clueConfirmed.weapon && reg.cardsById[clueConfirmed.weapon] ? clueConfirmed.weapon : null;
    const cRm = clueConfirmed.room && reg.cardsById[clueConfirmed.room] ? clueConfirmed.room : null;

    accPick = {
      suspect: cSus || reg.suspects[0].id,
      weapon: cWea || reg.weapons[0].id,
      room: cRm || reg.rooms[0].id
    };

    const hintEl = $('acc-clue-hint');
    const pickedLabels = [];
    if (cSus) pickedLabels.push(`누구: ${reg.cardsById[cSus].shortName}`);
    if (cWea) pickedLabels.push(`도구: ${reg.cardsById[cWea].shortName}`);
    if (cRm) pickedLabels.push(`장소: ${reg.cardsById[cRm].shortName}`);
    if (pickedLabels.length > 0) {
      hintEl.textContent = `⭕ 수첩 확정(O) 값 자동 선택됨: ${pickedLabels.join(' · ')}`;
      hintEl.classList.remove('hidden');
    } else {
      hintEl.classList.add('hidden');
    }

    const draw = () => {
      const fill = (elId, arr, key) => {
        const el = $(elId);
        el.innerHTML = '';
        arr.forEach(item => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'pick-card-btn' + (accPick[key] === item.id ? ' selected' : '');
          b.innerHTML = `<div class="art">${Art.getCardSvg(item.id)}</div><span>${item.shortName || item.name}</span>`;
          b.addEventListener('click', () => { AudioMgr.sfxClick(); accPick[key] = item.id; draw(); });
          el.appendChild(b);
        });
      };
      fill('acc-suspect-grid', reg.suspects, 'suspect');
      fill('acc-weapon-grid', reg.weapons, 'weapon');
      fill('acc-room-grid', reg.rooms, 'room');
    };
    draw();
    AudioMgr.setDramatic(true);
    $('modal-accuse').classList.remove('hidden');
  }

  function openDetectiveModal() {
    if (!gameData || !curRoom) return;
    const mySlot = curRoom.seats[curRoom.mySeatIdx];
    const curDetId = mySlot ? mySlot.detectiveId : gameData.detectives[0].id;

    const draw = selectedId => {
      const grid = $('det-pick-grid');
      grid.innerHTML = '';
      gameData.detectives.forEach(det => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pick-card-btn' + (selectedId === det.id ? ' selected' : '');
        b.innerHTML = `<div class="art">${Art.getDetectiveSvg(det.id, 'front')}</div><span>${det.name}</span>`;
        b.addEventListener('click', () => {
          AudioMgr.sfxClick();
          netCtrl.updateMyDetective(det.id);
          draw(det.id);
        });
        grid.appendChild(b);
      });
      const sel = gameData.detectives.find(d => d.id === selectedId) || gameData.detectives[0];
      $('det-pick-preview').innerHTML = `<strong>${sel.name}</strong> (${sel.animal}) — ${sel.trait}<br/><em>“${sel.quote}”</em>`;
    };
    draw(curDetId);
    $('modal-detective').classList.remove('hidden');
  }

  function openSeatBotModal(seatIdx) {
    editingSeatIdx = seatIdx;
    const existing = curRoom && curRoom.seats[seatIdx];
    $('seat-bot-title').textContent = `🤖 ${seatIdx + 1}번 좌석 봇 설정`;
    $('btn-seat-clear').classList.toggle('hidden', !existing);
    $('modal-seat-bot').classList.remove('hidden');
  }

  function openGameOverModal(state, reg) {
    const sol = state.solution;
    const trio = [
      { lb: '진범', card: reg.cardsById[sol.suspect] },
      { lb: '도구', card: reg.cardsById[sol.weapon] },
      { lb: '장소', card: reg.cardsById[sol.room] }
    ];
    const winner = state.winnerIdx >= 0 ? state.players[state.winnerIdx] : null;
    const iWon = state.winnerIdx === curRoom.myPlayerIdx;

    $('go-emoji').textContent = iWon ? '🏆' : (winner ? '🔎' : '🍮');
    $('go-title').textContent = iWon ? '명탐정 승리! 사건 해결!' : (winner ? `${winner.name} 탐정 승리!` : '범인이 도망쳤습니다!');
    $('go-reason').textContent = state.winReason || '';
    $('go-envelope').innerHTML = trio.map(t =>
      `<div class="env-card"><div class="art">${Art.getCardSvg(t.card.id)}</div>` +
      `<div style="font-size:10px;color:#d6c5ab;">${t.lb}</div>` +
      `<div style="font-size:11.5px;font-weight:800;">${t.card.name}</div></div>`
    ).join('');

    $('btn-go-lobby').classList.toggle('hidden', !curRoom.isHost);
    $('modal-gameover').classList.remove('hidden');
    if (iWon) AudioMgr.sfxWin();
    else AudioMgr.sfxElim();
  }

  function stopPauseTick() {
    if (pauseTickId) { clearInterval(pauseTickId); pauseTickId = null; }
    $('pause-badge').classList.add('hidden');
    $('btn-skip-pause').classList.add('hidden');
  }

  function syncPauseCountdown(state) {
    stopPauseTick();
    if (!state || (state.phase !== 'PREP_PAUSE' && state.phase !== 'REFUTE_STEP_PAUSE' && state.phase !== 'ROUND_PAUSE')) return;
    const badge = $('pause-badge');
    badge.classList.remove('hidden');
    if (curRoom && curRoom.isHost) {
      $('btn-skip-pause').classList.remove('hidden');
    }

    const update = () => {
      const sec = Math.max(1, Math.ceil(((state.pauseUntil || Date.now()) - Date.now()) / 1000));
      if (state.phase === 'PREP_PAUSE') badge.textContent = `📋 브리핑 ${sec}s`;
      else if (state.phase === 'ROUND_PAUSE') badge.textContent = `📝 추리 정리 ${sec}s`;
      else badge.textContent = `📝 응답 정리 ${sec}s`;
    };
    update();
    pauseTickId = setInterval(update, 250);
  }

  function stopTurnTimer() {
    if (turnTimerId) { clearInterval(turnTimerId); turnTimerId = null; }
    $('urgent-vignette').classList.remove('urgent-active');
    $('hud-timer').classList.remove('urgent');
  }

  function syncTurnTimer(state) {
    const badge = $('hud-timer');
    if (!state || state.status !== 'playing') {
      stopTurnTimer();
      badge.classList.add('hidden');
      AudioMgr.setDramatic(false);
      return;
    }
    badge.classList.remove('hidden');
    if (!state.timerSec) {
      stopTurnTimer();
      badge.textContent = '♾️';
      AudioMgr.setDramatic(false);
      return;
    }

    const myIdx = curRoom.myPlayerIdx;
    const isPause = state.phase === 'PREP_PAUSE' || state.phase === 'REFUTE_STEP_PAUSE' || state.phase === 'ROUND_PAUSE';
    const isMyRefute = state.phase === 'REFUTE_WAIT' && state.activeSuggestion && state.activeSuggestion.currentCheckerIdx === myIdx;
    const isMyAction = !isPause && (isMyRefute || (state.turnIndex === myIdx && state.phase !== 'REFUTE_WAIT'));

    const tKey = `${state.turnNumber}_${state.turnIndex}_${state.phase}_${state.activeSuggestion ? state.activeSuggestion.checkPos : 0}`;
    if (tKey !== lastTurnTimerKey) {
      lastTurnTimerKey = tKey;
      turnRemainSec = isMyRefute ? Math.min(25, state.timerSec) : state.timerSec;
    }

    stopTurnTimer();
    const draw = () => {
      badge.textContent = isPause ? '정리' : `${turnRemainSec}s`;
      const urgent = isMyAction && turnRemainSec <= 10 && turnRemainSec > 0;
      badge.classList.toggle('urgent', urgent);
      $('urgent-vignette').classList.toggle('urgent-active', urgent);
      AudioMgr.setDramatic(urgent);
    };
    draw();
    if (!isMyAction) return;

    turnTimerId = setInterval(() => {
      turnRemainSec = Math.max(0, turnRemainSec - 1);
      draw();
      if (turnRemainSec <= 10 && turnRemainSec > 0) AudioMgr.sfxHeartbeat();
      if (turnRemainSec <= 0) {
        stopTurnTimer();
        if (isMyRefute) {
          const matches = state.activeSuggestion.currentMatches || [];
          if (matches.length > 0) netCtrl.dispatchState(s => Engine.submitRefutationCard(s, gameData, myIdx, matches[0]));
          else netCtrl.dispatchState(s => Engine.submitRefutationPass(s, gameData, myIdx));
        } else if (state.turnIndex === myIdx) {
          $('modal-suggest').classList.add('hidden');
          $('modal-accuse').classList.add('hidden');
          netCtrl.dispatchState(s => Engine.endTurn(s, gameData));
        }
      }
    }, 1000);
  }

  function onRoomUpdate(room) {
    curRoom = room;
    if (!room) {
      setViewScreen('entry');
      return;
    }
    setViewScreen('stage');

    const isPlaying = room.status === 'playing' && room.state;
    const state = room.state;

    $('btn-copy-code').textContent = room.isLocal ? '로컬 방' : `방 #${room.code} 📋`;
    $('btn-open-map').classList.toggle('hidden', !isPlaying);
    $('btn-open-log').classList.toggle('hidden', !isPlaying);
    $('btn-open-accuse').classList.toggle('hidden', !isPlaying);

    if (!isPlaying) {
      $('modal-map').classList.add('hidden');
      $('modal-suggest').classList.add('hidden');
      $('modal-gameover').classList.add('hidden');
      const cnt = room.seats.filter(Boolean).length;
      $('stage-status-text').textContent = `원탁 대기실 (${cnt}/4~6명) — 캐릭터·봇 배치 후 시작`;
      stopPauseTick();
      stopTurnTimer();
      renderSeats();
      renderTableCenter();
      renderHandBar();
      renderNotebook();
      return;
    }

    $('modal-detective').classList.add('hidden');
    $('modal-seat-bot').classList.add('hidden');

    const reg = Engine.buildRegistry(gameData, state.mode);
    const curP = state.players[state.turnIndex];
    const me = state.players[room.myPlayerIdx];
    const isMyTurn = state.status === 'playing' && state.turnIndex === room.myPlayerIdx;

    if (state.status === 'finished') {
      $('stage-status-text').textContent = '🏆 사건 종결';
    } else if (state.phase === 'PREP_PAUSE') {
      $('stage-status-text').textContent = '📋 초기 사건 브리핑 — 수첩에 내 손패·공개 증거를 정리하세요!';
    } else {
      $('stage-status-text').textContent = `턴 ${state.turnNumber} · ${curP ? curP.name : ''}님 차례 (${state.mode === 'quick' ? '퀵' : '일반'} · 반시계)`;
    }

    $('btn-open-accuse').disabled = !(
      state.status === 'playing' && me && !me.eliminated &&
      isMyTurn && state.phase !== 'PREP_PAUSE' && state.phase !== 'REFUTE_WAIT' && state.phase !== 'REFUTE_STEP_PAUSE'
    );

    const logLen = (state.logs || []).length;
    if ($('modal-log').classList.contains('hidden')) {
      if (logLen > lastSeenLogCount) $('log-unread-dot').classList.remove('hidden');
    } else {
      lastSeenLogCount = logLen;
      renderLogModal();
    }

    if (lastSoundSeq !== state.seq) {
      lastSoundSeq = state.seq;
      const hasRef = state.activeSuggestion && typeof state.activeSuggestion.refuterIdx === 'number' && state.activeSuggestion.refuterIdx >= 0;
      if (state.phase === 'ROUND_PAUSE' && hasRef) {
        AudioMgr.sfxCardFlip();
      } else if (state.phase === 'REFUTE_WAIT' && state.activeSuggestion && state.activeSuggestion.checkPos === 0) {
        AudioMgr.sfxSuggest();
      }
    }

    renderSeats();
    renderTableCenter();
    renderHandBar();
    renderNotebook();
    syncPauseCountdown(state);
    syncTurnTimer(state);

    const moveTurnKey = `${state.turnNumber}_${state.turnIndex}`;
    const isMyMovePhase = isMyTurn && (state.phase === 'ROLL_OR_PORTAL' || state.phase === 'MOVE');
    if (isMyMovePhase) {
      if (lastAutoMapTurnKey !== moveTurnKey && mapDismissedTurnKey !== moveTurnKey) {
        lastAutoMapTurnKey = moveTurnKey;
        openMapModal();
      } else if (!$('modal-map').classList.contains('hidden')) {
        renderMapModal();
      }
    } else {
      if (!$('modal-map').classList.contains('hidden') && (state.phase === 'SUGGEST' || state.phase === 'REFUTE_WAIT' || !isMyTurn)) {
        if (!isMyTurn && lastAutoMapTurnKey !== moveTurnKey) {
          $('modal-map').classList.add('hidden');
        } else if (state.phase === 'SUGGEST' || state.phase === 'REFUTE_WAIT') {
          $('modal-map').classList.add('hidden');
        } else {
          renderMapModal();
        }
      }
    }

    if (isMyTurn && state.phase === 'SUGGEST' && lastAutoSuggestSeq !== state.seq) {
      lastAutoSuggestSeq = state.seq;
      openSuggestModal();
    } else if ((!isMyTurn || state.phase !== 'SUGGEST') && !$('modal-suggest').classList.contains('hidden')) {
      $('modal-suggest').classList.add('hidden');
    }

    if (state.status === 'finished' && !lastGameOverShown) {
      lastGameOverShown = true;
      $('modal-map').classList.add('hidden');
      $('modal-suggest').classList.add('hidden');
      $('modal-accuse').classList.add('hidden');
      openGameOverModal(state, reg);
    }
  }

  function bindEvents() {
    $('btn-force-landscape').addEventListener('click', async () => {
      try {
        if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
        if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
      } catch (_) {
        showToast('기기를 가로로 직접 돌려 주세요!');
      }
    });

    const muteClick = () => { AudioMgr.toggleMute(); syncAudioUI(); };
    $('entry-mute-btn').addEventListener('click', muteClick);
    $('stage-mute-btn').addEventListener('click', muteClick);
    $('entry-rules-btn').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-rules').classList.remove('hidden'); });
    $('stage-rules-btn').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-rules').classList.remove('hidden'); });
    $('btn-rules-close').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-rules').classList.add('hidden'); });

    $('btn-create-room').addEventListener('click', async () => {
      AudioMgr.unlock();
      AudioMgr.sfxClick();
      const nick = ($('nickname-input').value || '').trim() || 'zl존흥진';
      await netCtrl.createRoom(gameData, { nickname: nick });
    });
    $('btn-join-room').addEventListener('click', async () => {
      AudioMgr.unlock();
      AudioMgr.sfxClick();
      const nick = ($('nickname-input').value || '').trim() || 'zl존흥진';
      await netCtrl.joinRoom(gameData, $('join-code-input').value, { nickname: nick });
    });

    $('btn-copy-code').addEventListener('click', () => {
      if (!curRoom || curRoom.isLocal) return;
      AudioMgr.sfxClick();
      if (navigator.clipboard) navigator.clipboard.writeText(curRoom.code).catch(() => {});
      showToast(`방 코드 [${curRoom.code}] 복사 완료!`);
    });
    $('btn-skip-pause').addEventListener('click', () => {
      AudioMgr.sfxClick();
      netCtrl.skipPause();
    });
    $('btn-open-map').addEventListener('click', () => { AudioMgr.sfxClick(); openMapModal(); });
    $('btn-map-close').addEventListener('click', () => {
      AudioMgr.sfxClick();
      if (curRoom && curRoom.state) {
        mapDismissedTurnKey = `${curRoom.state.turnNumber}_${curRoom.state.turnIndex}`;
      }
      $('modal-map').classList.add('hidden');
    });
    $('btn-open-log').addEventListener('click', () => {
      AudioMgr.sfxClick();
      if (curRoom && curRoom.state) lastSeenLogCount = (curRoom.state.logs || []).length;
      $('log-unread-dot').classList.add('hidden');
      renderLogModal();
      $('modal-log').classList.remove('hidden');
    });
    $('btn-log-close').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-log').classList.add('hidden'); });
    $('btn-open-accuse').addEventListener('click', () => { AudioMgr.sfxClick(); openAccuseModal(); });
    $('btn-leave-room').addEventListener('click', async () => {
      AudioMgr.sfxClick();
      await netCtrl.leaveRoom();
      $('modal-gameover').classList.add('hidden');
    });

    $('btn-dice-visual').addEventListener('click', () => {
      if (!curRoom || !curRoom.state || curRoom.state.phase !== 'ROLL_OR_PORTAL' || isRollingAnim) return;
      isRollingAnim = true;
      AudioMgr.sfxDice();
      $('die-1').classList.add('rolling');
      $('die-2').classList.add('rolling');
      $('dice-label').textContent = '🎲 주사위 굴리는 중...';
      setTimeout(() => {
        $('die-1').classList.remove('rolling');
        $('die-2').classList.remove('rolling');
        isRollingAnim = false;
        netCtrl.dispatchState(s => Engine.rollDice(s, gameData));
      }, 340);
    });
    $('btn-map-portal').addEventListener('click', () => {
      AudioMgr.sfxPortal();
      netCtrl.dispatchState(s => Engine.usePortal(s, gameData));
    });
    $('btn-map-endturn').addEventListener('click', () => {
      AudioMgr.sfxClick();
      $('modal-map').classList.add('hidden');
      netCtrl.dispatchState(s => Engine.endTurn(s, gameData));
    });

    $('btn-sug-close').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-suggest').classList.add('hidden'); });
    $('btn-sug-skip').addEventListener('click', () => {
      AudioMgr.sfxClick();
      $('modal-suggest').classList.add('hidden');
      netCtrl.dispatchState(s => Engine.skipSuggestion(s));
    });
    $('btn-sug-submit').addEventListener('click', () => {
      AudioMgr.sfxSuggest();
      $('modal-suggest').classList.add('hidden');
      netCtrl.dispatchState(s => Engine.makeSuggestion(s, gameData, sugPick.suspect, sugPick.weapon));
    });

    $('btn-acc-close').addEventListener('click', () => {
      AudioMgr.sfxClick();
      AudioMgr.setDramatic(false);
      $('modal-accuse').classList.add('hidden');
    });
    $('btn-acc-submit').addEventListener('click', () => {
      AudioMgr.sfxAccuseDramatic();
      $('modal-accuse').classList.add('hidden');
      netCtrl.dispatchState(s => Engine.makeAccusation(s, gameData, accPick.suspect, accPick.weapon, accPick.room));
    });

    $('btn-det-close').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-detective').classList.add('hidden'); });
    $('btn-seat-bot-close').addEventListener('click', () => { AudioMgr.sfxClick(); $('modal-seat-bot').classList.add('hidden'); });
    document.querySelectorAll('[data-set-bot]').forEach(btn => {
      btn.addEventListener('click', () => {
        AudioMgr.sfxClick();
        if (editingSeatIdx >= 0) netCtrl.setSeatBot(editingSeatIdx, btn.dataset.setBot);
        $('modal-seat-bot').classList.add('hidden');
      });
    });
    $('btn-seat-clear').addEventListener('click', () => {
      AudioMgr.sfxClick();
      if (editingSeatIdx >= 0) netCtrl.clearSeat(editingSeatIdx);
      $('modal-seat-bot').classList.add('hidden');
    });

    $('btn-go-lobby').addEventListener('click', async () => {
      AudioMgr.sfxClick();
      $('modal-gameover').classList.add('hidden');
      lastGameOverShown = false;
      await netCtrl.returnToLobby();
    });
    $('btn-go-leave').addEventListener('click', async () => {
      AudioMgr.sfxClick();
      $('modal-gameover').classList.add('hidden');
      await netCtrl.leaveRoom();
    });

    $('btn-nb-reset').addEventListener('click', () => {
      AudioMgr.sfxClick();
      resetNotebookManual();
    });
    document.querySelectorAll('[data-pen]').forEach(btn => {
      btn.addEventListener('click', () => {
        AudioMgr.sfxClick();
        setActivePen(btn.dataset.pen);
      });
    });
    $('btn-row-picker-close').addEventListener('click', closeRowPicker);
    $('btn-row-clue-o').addEventListener('click', toggleRowClueO);
    $('btn-row-bulk-x').addEventListener('click', toggleRowBulkX);
    document.addEventListener('click', e => {
      const rp = $('row-picker');
      if (!rp.classList.contains('hidden') && !rp.contains(e.target) && !e.target.closest('.item-cell')) {
        closeRowPicker();
      }
    });

    // 펜 키보드 단축키 (한영 전환 무관: Q/ㅂ -> O, W/ㅈ -> X, 1~5 -> 숫자 1~5, Space -> 정리 스킵)
    document.addEventListener('keydown', e => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!curRoom) return;

      const code = e.code || '';
      const key = (e.key || '').toLowerCase();
      if (code === 'KeyQ' || key === 'q' || key === 'ㅂ') {
        e.preventDefault();
        AudioMgr.sfxClick();
        setActivePen('O');
      } else if (code === 'KeyW' || key === 'w' || key === 'ㅈ') {
        e.preventDefault();
        AudioMgr.sfxClick();
        setActivePen('X');
      } else if (code === 'Digit1' || code === 'Numpad1' || key === '1') {
        e.preventDefault(); AudioMgr.sfxClick(); setActivePen('1');
      } else if (code === 'Digit2' || code === 'Numpad2' || key === '2') {
        e.preventDefault(); AudioMgr.sfxClick(); setActivePen('2');
      } else if (code === 'Digit3' || code === 'Numpad3' || key === '3') {
        e.preventDefault(); AudioMgr.sfxClick(); setActivePen('3');
      } else if (code === 'Digit4' || code === 'Numpad4' || key === '4') {
        e.preventDefault(); AudioMgr.sfxClick(); setActivePen('4');
      } else if (code === 'Digit5' || code === 'Numpad5' || key === '5') {
        e.preventDefault(); AudioMgr.sfxClick(); setActivePen('5');
      } else if (code === 'Space' && curRoom.isHost && curRoom.state) {
        const ph = curRoom.state.phase;
        if (ph === 'PREP_PAUSE' || ph === 'REFUTE_STEP_PAUSE' || ph === 'ROUND_PAUSE') {
          e.preventDefault();
          AudioMgr.sfxClick();
          netCtrl.skipPause();
        }
      }
    });
  }

  async function init() {
    syncAudioUI();
    setActivePen('X');
    if (Art && Art.getTableUrl) {
      $('table-scene').style.backgroundImage = `url("${Art.getTableUrl()}")`;
    }
    bindEvents();
    try {
      const res = await fetch('./heunglue-data.json?v=4');
      if (!res.ok) throw new Error('JSON load error');
      gameData = await res.json();
    } catch (e) {
      console.error(e);
      showToast('heunglue-data.json을 불러오지 못했습니다.');
      return;
    }
    $('entry-case-title').textContent = `🔍 ${gameData.meta.gameTitle} — ${gameData.meta.caseTitle}`;
    $('entry-case-sub').textContent = gameData.meta.caseSubtitle;

    netCtrl = Net.createController({
      onRoomUpdate: room => {
        if (room && room.status === 'playing') AudioMgr.startBGM();
        onRoomUpdate(room);
      },
      onError: msg => showToast(msg)
    });
  }

  init();
}());

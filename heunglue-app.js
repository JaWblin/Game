/* ============================================================================
 * 흥루 (Heung-Clue) v2 — 가로 2분할 원탁 무대 · 세로 3등분 클루 수첩 · 지도/주사위 팝업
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

  /* ================= 상태 변수 ================= */
  let gameData = null;
  let netCtrl = null;
  let curRoom = null;

  // 추리 수첩 100% 수동 기록: key = `${cardId}__${playerId}` -> { mark: ''|'O'|'X', nums: [1..5] }
  let notebookData = {};
  let activePicker = null; // { cardId, playerId, cellEl }

  // 팝업 / 연출 제어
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

  // 타이머들
  let turnTimerId = null;
  let turnRemainSec = 0;
  let lastTurnTimerKey = '';
  let pauseTickId = null;
  let toastTimer = null;

  /* ================= 기본 유틸 ================= */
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
      closeCellPicker();
      AudioMgr.setDramatic(false);
      AudioMgr.stopBGM();
    }
  }

  function getSeatRelPos(seatIndex, mySeatIdx) {
    return ((seatIndex - mySeatIdx) % 6 + 6) % 6;
  }

  /* ================= 주사위 1~6 눈 SVG/그리드 렌더링 ================= */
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
      if (set.has(i)) {
        html += `<span class="pip${v === 1 ? ' red' : ''}"></span>`;
      } else {
        html += '<span></span>';
      }
    }
    el.innerHTML = html;
  }

  /* ================= 수첩 100% 수동 기록 (B안 팝업 + 1~5 중복 기입) ================= */
  function resetNotebookManual() {
    notebookData = {};
    closeCellPicker();
    renderNotebook();
  }

  function getCellData(cardId, playerId) {
    const k = `${cardId}__${playerId}`;
    return notebookData[k] || { mark: '', nums: [] };
  }

  function setCellMarkManual(cardId, playerId, markVal) {
    AudioMgr.sfxNoteTick();
    const k = `${cardId}__${playerId}`;
    const cur = notebookData[k] ? { mark: notebookData[k].mark, nums: notebookData[k].nums.slice() } : { mark: '', nums: [] };
    cur.mark = cur.mark === markVal ? '' : markVal;
    if (!cur.mark && !cur.nums.length) delete notebookData[k];
    else notebookData[k] = cur;
    renderNotebook();
    syncPickerHighlight();
  }

  function toggleCellNumManual(cardId, playerId, numVal) {
    AudioMgr.sfxNoteTick();
    const k = `${cardId}__${playerId}`;
    const cur = notebookData[k] ? { mark: notebookData[k].mark, nums: notebookData[k].nums.slice() } : { mark: '', nums: [] };
    const idx = cur.nums.indexOf(numVal);
    if (idx >= 0) cur.nums.splice(idx, 1);
    else {
      cur.nums.push(numVal);
      cur.nums.sort((a, b) => a - b);
    }
    if (!cur.mark && !cur.nums.length) delete notebookData[k];
    else notebookData[k] = cur;
    renderNotebook();
    syncPickerHighlight();
  }

  function clearCellManual(cardId, playerId) {
    AudioMgr.sfxNoteTick();
    delete notebookData[`${cardId}__${playerId}`];
    renderNotebook();
    syncPickerHighlight();
  }

  function closeCellPicker() {
    activePicker = null;
    $('cell-picker').classList.add('hidden');
    document.querySelectorAll('.note-cell.active-cell').forEach(el => el.classList.remove('active-cell'));
  }

  function syncPickerHighlight() {
    if (!activePicker) return;
    const d = getCellData(activePicker.cardId, activePicker.playerId);
    document.querySelectorAll('[data-pk-mark]').forEach(btn => {
      btn.classList.toggle('on', d.mark === btn.dataset.pkMark);
    });
    document.querySelectorAll('[data-pk-num]').forEach(btn => {
      btn.classList.toggle('on', d.nums.includes(Number(btn.dataset.pkNum)));
    });
  }

  function openCellPicker(cardId, cardName, playerId, playerName, cellEl) {
    AudioMgr.sfxClick();
    activePicker = { cardId, playerId, cellEl };
    $('picker-title').textContent = `${cardName} × ${playerName}`;
    syncPickerHighlight();

    const picker = $('cell-picker');
    picker.classList.remove('hidden');

    const rect = cellEl.getBoundingClientRect();
    const pw = 224;
    const ph = 132;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = rect.left - pw + rect.width;
    if (left < 8) left = Math.min(vw - pw - 8, rect.left);
    if (left + pw > vw - 8) left = vw - pw - 8;
    let top = rect.bottom + 5;
    if (top + ph > vh - 8) top = Math.max(8, rect.top - ph - 5);

    picker.style.left = `${Math.round(left)}px`;
    picker.style.top = `${Math.round(top)}px`;

    document.querySelectorAll('.note-cell.active-cell').forEach(el => el.classList.remove('active-cell'));
    cellEl.classList.add('active-cell');
  }

  /* ================= 세로 3등분 클루 수첩 렌더링 (1. 누구 · 2. 도구 · 3. 장소) ================= */
  function renderNotebook() {
    if (!gameData || !curRoom) return;
    const state = curRoom.state;
    const mode = state ? state.mode : curRoom.mode;
    const reg = Engine.buildRegistry(gameData, mode);

    const cols = state
      ? state.players
      : curRoom.seats.filter(Boolean);

    const me = state && curRoom.myPlayerIdx >= 0 ? state.players[curRoom.myPlayerIdx] : null;
    const myHandSet = new Set(me ? me.hand : []);
    const publicSet = new Set(state ? (state.publicCards || []) : []);

    const table = $('clue-sheet');
    table.innerHTML = '';

    const thead = document.createElement('thead');
    const hTr = document.createElement('tr');
    const itemTh = document.createElement('th');
    itemTh.className = 'col-item';
    itemTh.textContent = '증거 카드 (내 손패·공개)';
    hTr.appendChild(itemTh);

    cols.forEach(pl => {
      const th = document.createElement('th');
      th.innerHTML =
        `<div class="col-head-inner">` +
        `<div class="col-head-ava">${Art.getDetectiveSvg(pl.detectiveId)}</div>` +
        `<div class="col-head-nm" title="${pl.name}">${pl.name}</div>` +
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
        const tr = document.createElement('tr');
        if (isMine) tr.className = 'row-mine';
        else if (isPub) tr.className = 'row-pub';

        const nameTd = document.createElement('td');
        nameTd.className = 'item-cell';
        const badgeHtml = isMine
          ? `<span class="own-tag mine">내 손패</span>`
          : (isPub ? `<span class="own-tag pub">공개 증거</span>` : '');
        nameTd.innerHTML =
          `<div class="item-cell-inner">` +
          `<div class="nb-thumb">${Art.getCardSvg(item.id)}</div>` +
          `<span class="nb-name" title="${item.name}">${item.shortName || item.name}</span>` +
          `${badgeHtml}` +
          `</div>`;
        tr.appendChild(nameTd);

        cols.forEach(pl => {
          const td = document.createElement('td');
          td.className = 'note-cell';
          const isActive = activePicker && activePicker.cardId === item.id && activePicker.playerId === pl.id;
          if (isActive) td.classList.add('active-cell');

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
            openCellPicker(item.id, item.shortName || item.name, pl.id, pl.name, td);
          });
          tr.appendChild(td);
        });

        tbody.appendChild(tr);
      });
    });

    table.appendChild(tbody);
  }

  /* ================= 좌측 원탁 좌석 렌더링 (대기실 & 게임 공용, 전환 없음!) ================= */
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
        const node = document.createElement('div');
        const isMe = slot && slot.id === curRoom.myPlayerId;
        const canEditBot = curRoom.isHost && (!slot || slot.isBot);
        node.className = `seat-node pos-${relPos}` +
          (isMe ? ' is-me clickable' : '') +
          (!slot ? ' is-empty' : '') +
          (canEditBot ? ' clickable' : '');

        if (!slot) {
          node.innerHTML =
            `<div class="seat-avatar">${curRoom.isHost ? '+' : '·'}</div>` +
            `<div class="seat-nick">${curRoom.isHost ? '빈자리 (+봇)' : '대기 중'}</div>`;
          if (curRoom.isHost) {
            node.addEventListener('click', () => openSeatBotModal(sIdx));
          }
        } else {
          const diffObj = slot.isBot ? gameData.botDifficulties.find(b => b.id === slot.botDiff) : null;
          const tagHtml = isMe
            ? `<span class="seat-status-tag checking">캐릭터 변경</span>`
            : (diffObj ? `<span class="seat-status-tag passed">${diffObj.icon} ${diffObj.name}</span>` : `<span class="seat-status-tag turn">친구</span>`);
          node.innerHTML =
            `<div class="seat-avatar">${Art.getDetectiveSvg(slot.detectiveId)}</div>` +
            `<div class="seat-nick">${slot.name}${slot.id === curRoom.hostId ? ' 👑' : ''}</div>` +
            `${tagHtml}`;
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
    state.players.forEach((p, pIdx) => {
      const relPos = getSeatRelPos(p.seatIndex, mySeatIdx);
      const isMe = pIdx === curRoom.myPlayerIdx;
      const isTurn = state.status === 'playing' && state.turnIndex === pIdx;
      const isRefuterHighlight = sug && state.phase === 'ROUND_PAUSE' && sug.refuterIdx === pIdx;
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
        `<div class="seat-avatar">${Art.getDetectiveSvg(p.detectiveId)}</div>` +
        `<div class="seat-nick${isRefuterHighlight ? ' nick-glow' : ''}">${p.name}</div>` +
        `${stHtml}`;
      layer.appendChild(node);
    });
  }

  /* ================= 원탁 중앙: 대기실 설정 OR 추리 말풍선(3장 카드) ================= */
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
          `<div style="font-size:10.5px;color:var(--ink-muted);text-align:center;">${curPause ? curPause.desc : ''} · 빈 좌석 클릭으로 봇 배치 (${seatedCount}/4~6명)</div>` +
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
          `<div style="text-align:center;font-weight:800;">방장이 수사 시작을 준비 중입니다 (${seatedCount}명 착석)</div>` +
          `<div style="font-size:11px;color:var(--ink-muted);text-align:center;">모드: ${curRoom.mode === 'quick' ? '퀵 6방' : '일반 9방'} · 정리: ${curPause ? curPause.desc : ''}</div>` +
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

    if (sug && (state.phase === 'REFUTE_WAIT' || state.phase === 'REFUTE_STEP_PAUSE' || state.phase === 'ROUND_PAUSE')) {
      const asker = state.players[sug.askerIdx];
      const askerRel = getSeatRelPos(asker.seatIndex, curRoom.mySeatIdx);
      const bubble = document.createElement('div');
      bubble.className = `speech-bubble tail-${askerRel}`;

      const trioIds = [sug.suspect, sug.weapon, sug.room];
      const isMyCheck = state.phase === 'REFUTE_WAIT' && sug.currentCheckerIdx === myIdx;
      const myMatches = isMyCheck ? (sug.currentMatches || []) : [];
      const isRefutedDone = state.phase === 'ROUND_PAUSE' && sug.refuterIdx !== null;
      const isAskerMe = sug.askerIdx === myIdx;

      let subText = '';
      if (state.phase === 'REFUTE_WAIT') {
        const checker = state.players[sug.currentCheckerIdx];
        if (isMyCheck) {
          subText = myMatches.length > 0
            ? '✨ 빛나는 카드 중 1장을 눌러 제시하세요!'
            : '가진 카드가 없습니다. 아래 [제출할 카드 없음] 버튼을 누르세요.';
        } else {
          subText = `🃏 ${checker ? checker.name : ''}님이 반박 카드를 확인 중입니다...`;
        }
      } else if (state.phase === 'REFUTE_STEP_PAUSE') {
        const actor = sug.lastEvent ? state.players[sug.lastEvent.actorIdx] : null;
        subText = `❌ ${actor ? actor.name : ''}님: 제출할 카드 없음 (패스) · 수첩을 정리하세요!`;
      } else if (state.phase === 'ROUND_PAUSE') {
        if (isRefutedDone) {
          const refuter = state.players[sug.refuterIdx];
          subText = isAskerMe
            ? `✨ ${refuter.name}님이 빛나는 카드를 보여줬습니다! 수첩에 기록하세요.`
            : `❗ ${refuter.name}님이 3장 중 1장을 제시했습니다! 수첩에 기록하세요.`;
        } else {
          subText = '❗ 아무도 반박하지 못했습니다! 수첩을 정리하세요.';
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
        actionsHtml = `<div class="bubble-actions"><button id="btn-refute-pass" class="btn-crimson" style="width:100%;padding:7px;font-size:12px;">❌ 제출할 카드 없음 (패스)</button></div>`;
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

      wrap.appendChild(bubble);
      return;
    }

    const curP = state.players[state.turnIndex];
    const isMyTurn = state.status === 'playing' && state.turnIndex === myIdx;
    const box = document.createElement('div');
    box.className = 'paper-box lobby-center-card';
    box.style.textAlign = 'center';

    let msg = `${curP ? curP.name : ''}님의 차례입니다.`;
    let btns = `<button id="btn-c-map" class="btn-paper" style="flex:1;padding:7px;font-size:12px;">🗺️ 지도 보기</button>`;

    if (state.status === 'finished') {
      msg = '🏆 사건이 종결되었습니다!';
      btns = `<button id="btn-c-res" class="btn-brass" style="flex:1;padding:7px;">🏆 결과 보기</button>`;
    } else if (isMyTurn && (state.phase === 'ROLL_OR_PORTAL' || state.phase === 'MOVE')) {
      msg = state.mode === 'quick' ? '⚡ 지도에서 이동할 방을 선택하세요!' : '🎲 지도에서 주사위를 던져 이동하세요!';
      btns = `<button id="btn-c-map" class="btn-brass" style="flex:1;padding:7px;font-size:12.5px;">🗺️ 지도 &amp; 주사위 열기</button>`;
    } else if (isMyTurn && state.phase === 'SUGGEST') {
      const rm = curP && curP.pos && curP.pos.id ? reg.roomsById[curP.pos.id] : null;
      msg = `📍 [${rm ? rm.name : '방'}] 도착! 원탁에서 추리를 제시하세요.`;
      btns =
        `<button id="btn-c-sug" class="btn-brass" style="flex:1.2;padding:7px;font-size:12.5px;">🔍 추리하기</button>` +
        `<button id="btn-c-end" class="btn-dark" style="flex:0.8;padding:7px;font-size:12px;">턴 종료</button>`;
    } else if (isMyTurn && state.phase === 'TURN_END') {
      msg = '복도에 도착했습니다. 최종 지목하거나 턴을 마치세요.';
      btns = `<button id="btn-c-end" class="btn-brass" style="flex:1;padding:7px;font-size:12.5px;">다음 차례로 ▶</button>`;
    }

    box.innerHTML =
      `<div style="font-family:var(--font-serif);font-weight:700;font-size:13px;">${msg}</div>` +
      `<div style="display:flex;gap:6px;">${btns}</div>`;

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

  /* ================= 하단 내 손패 & 공개 증거 미니 바 ================= */
  function renderHandBar() {
    const bar = $('hand-bar');
    bar.innerHTML = '';
    if (!curRoom || curRoom.status !== 'playing' || !curRoom.state) {
      bar.innerHTML = `<span class="hand-label">🕵️ 원탁의 내 좌석을 누르면 캐릭터를, 빈 좌석을 누르면 봇 난이도를 바꿀 수 있어요!</span>`;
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

  /* ================= 지도 & 주사위 팝업 렌더링 (이동 시 모두에게 표시!) ================= */
  function renderMapModal() {
    if (!curRoom || !curRoom.state || !gameData) return;
    const state = curRoom.state;
    const reg = Engine.buildRegistry(gameData, state.mode);
    const myIdx = curRoom.myPlayerIdx;
    const curP = state.players[state.turnIndex];
    const isMyTurn = state.status === 'playing' && state.turnIndex === myIdx;
    const isMyMove = isMyTurn && state.phase === 'MOVE';

    $('map-modal-title').textContent = state.mode === 'quick'
      ? `🗺️ 달빛 저택 지도 (퀵 6방) — ${curP ? curP.name : ''}님 차례`
      : `🗺️ 달빛 저택 지도 (일반 9방) — ${curP ? curP.name : ''}님 차례`;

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
      sp.innerHTML = Art.getDetectiveSvg(p.detectiveId);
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
      const d1 = state.dicePair ? state.dicePair[0] : 5;
      const d2 = state.dicePair ? state.dicePair[1] : 2;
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
          statusEl.textContent = `${curP.name}님의 이동 차례를 관전 중입니다.`;
        }
      } else if (state.phase === 'MOVE') {
        $('dice-label').textContent = `🎲 ${d1} + ${d2} = ${state.diceValue}칸!`;
        statusEl.textContent = isMyTurn
          ? '노랗게 빛나는 방이나 복도 칸을 클릭해 즉시 배치하세요!'
          : `${curP.name}님이 ${state.diceValue}칸 이동할 곳을 고르고 있습니다...`;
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
          : `⚡ ${curP.name}님이 이동할 방을 선택하고 있습니다...`;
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

  /* ================= 로그 팝업 렌더링 (카드 칩 시각화!) ================= */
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

  /* ================= 추리 · 최종 지목 · 탐정 · 좌석 봇 · 종료 모달 ================= */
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
    accPick = { suspect: reg.suspects[0].id, weapon: reg.weapons[0].id, room: reg.rooms[0].id };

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
        b.innerHTML = `<div class="art">${Art.getDetectiveSvg(det.id)}</div><span>${det.name}</span>`;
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

  /* ================= 강제 정리 시간 카운트다운 & 턴 타이머 ================= */
  function stopPauseTick() {
    if (pauseTickId) { clearInterval(pauseTickId); pauseTickId = null; }
    $('pause-badge').classList.add('hidden');
  }

  function syncPauseCountdown(state) {
    stopPauseTick();
    if (!state || (state.phase !== 'REFUTE_STEP_PAUSE' && state.phase !== 'ROUND_PAUSE')) return;
    const badge = $('pause-badge');
    badge.classList.remove('hidden');

    const update = () => {
      const sec = Math.max(1, Math.ceil(((state.pauseUntil || Date.now()) - Date.now()) / 1000));
      badge.textContent = state.phase === 'ROUND_PAUSE'
        ? `📝 추리 정리 ${sec}s`
        : `📝 응답 정리 ${sec}s`;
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
    const isPause = state.phase === 'REFUTE_STEP_PAUSE' || state.phase === 'ROUND_PAUSE';
    const isMyRefute = state.phase === 'REFUTE_WAIT' && state.activeSuggestion && state.activeSuggestion.currentCheckerIdx === myIdx;
    const isMyAction = !isPause && (isMyRefute || (state.turnIndex === myIdx && state.phase !== 'REFUTE_WAIT'));

    const tKey = `${state.turnNumber}_${state.turnIndex}_${state.phase}_${state.activeSuggestion ? state.activeSuggestion.checkPos : 0}`;
    if (tKey !== lastTurnTimerKey) {
      lastTurnTimerKey = tKey;
      turnRemainSec = isMyRefute ? Math.min(20, state.timerSec) : state.timerSec;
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

  /* ================= 방/게임 통합 메인 업데이트 핸들러 ================= */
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

    $('stage-status-text').textContent = state.status === 'finished'
      ? '🏆 사건 종결'
      : `턴 ${state.turnNumber} · ${curP ? curP.name : ''}님 차례 (${state.mode === 'quick' ? '퀵' : '일반'})`;

    $('btn-open-accuse').disabled = !(
      state.status === 'playing' && me && !me.eliminated &&
      isMyTurn && state.phase !== 'REFUTE_WAIT' && state.phase !== 'REFUTE_STEP_PAUSE'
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
      if (state.phase === 'ROUND_PAUSE' && state.activeSuggestion && state.activeSuggestion.refuterIdx !== null) {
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
    const isMovePhase = state.status === 'playing' && (state.phase === 'ROLL_OR_PORTAL' || state.phase === 'MOVE');
    if (isMovePhase) {
      if (lastAutoMapTurnKey !== moveTurnKey && mapDismissedTurnKey !== moveTurnKey) {
        lastAutoMapTurnKey = moveTurnKey;
        openMapModal();
      } else if (!$('modal-map').classList.contains('hidden')) {
        renderMapModal();
      }
    } else {
      if (!$('modal-map').classList.contains('hidden') && (state.phase === 'SUGGEST' || state.phase === 'REFUTE_WAIT')) {
        $('modal-map').classList.add('hidden');
      } else if (!$('modal-map').classList.contains('hidden')) {
        renderMapModal();
      }
    }

    if (isMyTurn && state.phase === 'SUGGEST' && lastAutoSuggestSeq !== state.seq) {
      lastAutoSuggestSeq = state.seq;
      openSuggestModal();
    }

    if (state.status === 'finished' && !lastGameOverShown) {
      lastGameOverShown = true;
      $('modal-map').classList.add('hidden');
      $('modal-suggest').classList.add('hidden');
      $('modal-accuse').classList.add('hidden');
      openGameOverModal(state, reg);
    }
  }

  /* ================= 이벤트 바인딩 ================= */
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
    $('btn-picker-close').addEventListener('click', closeCellPicker);
    $('btn-picker-clear').addEventListener('click', () => {
      if (activePicker) clearCellManual(activePicker.cardId, activePicker.playerId);
    });
    document.querySelectorAll('[data-pk-mark]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (activePicker) setCellMarkManual(activePicker.cardId, activePicker.playerId, btn.dataset.pkMark);
      });
    });
    document.querySelectorAll('[data-pk-num]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (activePicker) toggleCellNumManual(activePicker.cardId, activePicker.playerId, Number(btn.dataset.pkNum));
      });
    });
    document.addEventListener('click', e => {
      const picker = $('cell-picker');
      if (!picker.classList.contains('hidden') && !picker.contains(e.target) && !e.target.closest('.note-cell')) {
        closeCellPicker();
      }
    });
  }

  /* ================= 초기화 ================= */
  async function init() {
    syncAudioUI();
    bindEvents();
    try {
      const res = await fetch('./heunglue-data.json');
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

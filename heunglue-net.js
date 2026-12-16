/* ============================================================================
 * 흥루 (Heung-Clue) v3 — 통합 원탁 방 & 실시간 동기화 통신 레이어
 * - Firebase null/빈배열 생략 완전 정규화 (무반박 턴 정지 버그 근본 해결)
 * - 하트비트(hostActiveAt) 단독 갱신 시 불필요한 DOM 재렌더링 차단
 * - 초기 브리핑(PREP_PAUSE) · 강제 정리시간 자동 드라이버 + [▶ 바로 진행] skipPause
 * - 4인 기본 방 봇 좌석 좌우 대칭(4시 · 12시 · 8시) 배치
 * ============================================================================ */
(function (root) {
  'use strict';

  const DB_URL = 'https://jawblin-default-rtdb.asia-southeast1.firebasedatabase.app';
  const ROOMS_PATH = 'ssagwa_rankings/heunglue_rooms';
  const HOST_STALE_MS = 25000;

  let fbApp = null;
  let fbDb = null;

  function getDb() {
    if (fbDb) return fbDb;
    if (typeof root.firebase === 'undefined') return null;
    try {
      fbApp = root.firebase.apps && root.firebase.apps.length
        ? root.firebase.apps[0]
        : root.firebase.initializeApp({ databaseURL: DB_URL });
      fbDb = root.firebase.database(fbApp);
      return fbDb;
    } catch (e) {
      console.error('Firebase init failed:', e);
      return null;
    }
  }

  function genId(prefix) {
    return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
  }

  function genRoomCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function normalizeSeats(raw) {
    const out = [null, null, null, null, null, null];
    if (!raw) return out;
    for (let i = 0; i < 6; i++) {
      const item = raw[i] || raw[String(i)] || null;
      out[i] = item ? Object.assign({}, item, { seatIndex: i }) : null;
    }
    return out;
  }

  function normalizeState(raw) {
    if (!raw) return null;
    const s = Object.assign({}, raw);
    s.publicCards = Array.isArray(s.publicCards) ? s.publicCards : [];
    s.diceValue = typeof s.diceValue === 'number' ? s.diceValue : 0;
    s.dicePair = Array.isArray(s.dicePair) ? s.dicePair : [];
    s.winnerIdx = typeof s.winnerIdx === 'number' ? s.winnerIdx : -1;
    s.logs = Array.isArray(s.logs)
      ? s.logs.map(l => Object.assign({}, l, { cards: Array.isArray(l.cards) ? l.cards : [] }))
      : [];
    s.reachable = s.reachable || { tiles: [], rooms: [] };
    s.reachable.tiles = Array.isArray(s.reachable.tiles) ? s.reachable.tiles : [];
    s.reachable.rooms = Array.isArray(s.reachable.rooms) ? s.reachable.rooms : [];
    s.players = Array.isArray(s.players)
      ? s.players.map(p => Object.assign({}, p, {
          hand: Array.isArray(p.hand) ? p.hand : [],
          pos: p.pos ? {
            type: p.pos.type || 'start',
            r: typeof p.pos.r === 'number' ? p.pos.r : null,
            c: typeof p.pos.c === 'number' ? p.pos.c : null,
            id: p.pos.id || null
          } : { type: 'start', r: null, c: null, id: null }
        }))
      : [];
    if (s.activeSuggestion) {
      const rIdx = s.activeSuggestion.refuterIdx;
      s.activeSuggestion = Object.assign({}, s.activeSuggestion, {
        order: Array.isArray(s.activeSuggestion.order) ? s.activeSuggestion.order : [],
        currentMatches: Array.isArray(s.activeSuggestion.currentMatches) ? s.activeSuggestion.currentMatches : [],
        passedIndices: Array.isArray(s.activeSuggestion.passedIndices) ? s.activeSuggestion.passedIndices : [],
        refuterIdx: (typeof rIdx === 'number' && rIdx >= 0) ? rIdx : -1,
        shownCardId: s.activeSuggestion.shownCardId || '',
        lastEvent: s.activeSuggestion.lastEvent || null
      });
    } else {
      s.activeSuggestion = null;
    }
    const ai = {};
    if (s.aiMemory && typeof s.aiMemory === 'object') {
      Object.keys(s.aiMemory).forEach(k => {
        const m = s.aiMemory[k] || {};
        ai[k] = {
          diff: m.diff || 'normal',
          knownOwner: m.knownOwner || {},
          notOwned: m.notOwned || {},
          constraints: Array.isArray(m.constraints)
            ? m.constraints.map(c => ({ holderIdx: c.holderIdx, cards: Array.isArray(c.cards) ? c.cards : [] }))
            : [],
          shownCounts: m.shownCounts || {},
          shownTo: m.shownTo || {}
        };
      });
    }
    s.aiMemory = ai;
    return s;
  }

  function createController(opts) {
    const cb = opts || {};
    const onRoomUpdate = cb.onRoomUpdate || function () {};
    const onError = cb.onError || function () {};

    let dataRef = null;
    let isLocal = false;
    let myPlayerId = genId('pl');
    let isHost = false;
    let roomCode = null;
    let roomRef = null;
    let roomListener = null;
    let currentRoom = null;

    let driverTimer = null;
    let driverScheduledSeq = -1;
    let heartbeatTimer = null;
    let staleTimer = null;
    let lastDrivenSeq = -1;
    let lastRoomSig = '';

    function clearDriver() {
      if (driverTimer) { clearTimeout(driverTimer); driverTimer = null; }
      driverScheduledSeq = -1;
    }

    function clearOnlineTimers() {
      if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
      if (staleTimer) { clearInterval(staleTimer); staleTimer = null; }
    }

    function detach() {
      clearDriver();
      clearOnlineTimers();
      if (roomRef && roomListener) {
        try { roomRef.off('value', roomListener); } catch (_) {}
      }
      roomRef = null;
      roomListener = null;
      roomCode = null;
      currentRoom = null;
      isHost = false;
      isLocal = false;
      lastDrivenSeq = -1;
      lastRoomSig = '';
    }

    function buildRoomView(raw) {
      if (!raw) return null;
      const seats = normalizeSeats(raw.seats);
      const state = raw.state ? normalizeState(raw.state) : null;
      const mySeatIdx = seats.findIndex(s => s && s.id === myPlayerId);
      let myPlayerIdx = -1;
      if (state) {
        myPlayerIdx = state.players.findIndex(p => p.id === myPlayerId);
      }
      return {
        code: raw.code || roomCode || 'LOCAL',
        isLocal,
        isHost: raw.hostId === myPlayerId,
        hostId: raw.hostId,
        status: raw.status || 'lobby',
        mode: raw.mode === 'quick' ? 'quick' : 'classic',
        timerSec: typeof raw.timerSec === 'number' ? raw.timerSec : 45,
        pausePreset: raw.pausePreset || 'normal',
        myPlayerId,
        mySeatIdx: mySeatIdx >= 0 ? mySeatIdx : 0,
        myPlayerIdx,
        seats,
        state
      };
    }

    function emitRoom(raw) {
      currentRoom = raw;
      const view = buildRoomView(raw);
      isHost = !!(view && view.isHost);
      try {
        onRoomUpdate(view);
      } catch (err) {
        console.error('Heunglue UI render error:', err);
      }
      if (view && view.status === 'playing' && view.state) {
        scheduleDriver(view.state);
      } else {
        clearDriver();
      }
    }

    function scheduleDriver(state) {
      if (!state || state.status !== 'playing' || !dataRef) { clearDriver(); return; }
      if (!isHost) { clearDriver(); return; }
      const Engine = root.HeunglueEngine;
      if (!Engine) return;
      if (lastDrivenSeq === state.seq) return;
      if (driverTimer && driverScheduledSeq === state.seq) return;

      clearDriver();
      const targetSeq = state.seq;

      function runDriverDispatch(mutator) {
        driverTimer = null;
        driverScheduledSeq = -1;
        lastDrivenSeq = targetSeq;
        dispatchState(mutator).then(ok => {
          if (!ok && currentRoom && currentRoom.state && currentRoom.state.seq === targetSeq && currentRoom.state.status === 'playing') {
            lastDrivenSeq = -1;
            setTimeout(() => {
              if (currentRoom && currentRoom.state && currentRoom.state.seq === targetSeq) {
                scheduleDriver(normalizeState(currentRoom.state));
              }
            }, 600);
          }
        });
      }

      if (state.phase === 'PREP_PAUSE' || state.phase === 'REFUTE_STEP_PAUSE' || state.phase === 'ROUND_PAUSE') {
        const fallbackSec = state.phase === 'PREP_PAUSE' ? 20 : (state.phase === 'ROUND_PAUSE' ? 12 : 6);
        const durMs = (state.pauseDurationSec || fallbackSec) * 1000;
        const remain = state.pauseUntil ? Math.max(350, Math.min(durMs + 300, state.pauseUntil - Date.now())) : durMs;
        driverScheduledSeq = targetSeq;
        driverTimer = setTimeout(() => {
          runDriverDispatch(cur => Engine.advanceAfterPause(cur, dataRef));
        }, remain);
        return;
      }

      if (state.phase === 'REFUTE_WAIT' && state.activeSuggestion) {
        const cIdx = state.activeSuggestion.currentCheckerIdx;
        const checker = state.players[cIdx];
        if (checker && checker.isBot) {
          driverScheduledSeq = targetSeq;
          driverTimer = setTimeout(() => {
            const matches = state.activeSuggestion.currentMatches || [];
            if (matches.length > 0) {
              const cardId = Engine.chooseBotRefuteCard(state, cIdx);
              if (cardId) runDriverDispatch(cur => Engine.submitRefutationCard(cur, dataRef, cIdx, cardId));
            } else {
              runDriverDispatch(cur => Engine.submitRefutationPass(cur, dataRef, cIdx));
            }
          }, 950);
        }
        return;
      }

      const curP = state.players[state.turnIndex];
      if (!curP || !curP.isBot || curP.eliminated) return;

      const delayMap = {
        ROLL_OR_PORTAL: 1150,
        MOVE: 1350,
        SUGGEST: 1050,
        TURN_END: 800
      };
      const delay = delayMap[state.phase] || 950;
      driverScheduledSeq = targetSeq;
      driverTimer = setTimeout(() => {
        const act = Engine.computeBotAction(state, dataRef);
        if (!act) return;
        runDriverDispatch(cur => {
          if (act.type === 'ROLL') return Engine.rollDice(cur, dataRef);
          if (act.type === 'PORTAL') return Engine.usePortal(cur, dataRef);
          if (act.type === 'MOVE_ROOM') return Engine.moveToRoom(cur, dataRef, act.roomId);
          if (act.type === 'MOVE_TILE') return Engine.moveToTile(cur, dataRef, act.r, act.c);
          if (act.type === 'SUGGEST') return Engine.makeSuggestion(cur, dataRef, act.suspect, act.weapon);
          if (act.type === 'ACCUSE') return Engine.makeAccusation(cur, dataRef, act.suspect, act.weapon, act.room);
          return Engine.endTurn(cur, dataRef);
        });
      }, delay);
    }

    function skipPause() {
      if (!isHost || !currentRoom || !currentRoom.state || !dataRef) return Promise.resolve(false);
      const Engine = root.HeunglueEngine;
      const ph = currentRoom.state.phase;
      if (ph !== 'PREP_PAUSE' && ph !== 'REFUTE_STEP_PAUSE' && ph !== 'ROUND_PAUSE') return Promise.resolve(false);
      clearDriver();
      lastDrivenSeq = currentRoom.state.seq;
      return dispatchState(cur => Engine.advanceAfterPause(cur, dataRef));
    }

    function dispatchState(mutator) {
      if (isLocal) {
        if (!currentRoom || !currentRoom.state) return Promise.resolve(false);
        const cur = normalizeState(currentRoom.state);
        const next = mutator(cur);
        if (!next) return Promise.resolve(false);
        currentRoom = Object.assign({}, currentRoom, { state: next });
        emitRoom(currentRoom);
        return Promise.resolve(true);
      }

      if (roomRef) {
        return roomRef.child('state').transaction(raw => {
          if (!raw) return raw;
          const cur = normalizeState(raw);
          const next = mutator(cur);
          if (!next) return;
          return next;
        }).then(res => !!(res && res.committed)).catch(err => {
          console.error('State tx error:', err);
          onError('실시간 동기화 중 오류가 발생했습니다.');
          return false;
        });
      }
      return Promise.resolve(false);
    }

    function watchOnlineRoom(code) {
      const db = getDb();
      if (!db) { onError('실시간 서버에 연결할 수 없습니다.'); return; }
      roomCode = code;
      roomRef = db.ref(`${ROOMS_PATH}/${code}`);

      roomListener = snap => {
        const val = snap.val();
        if (!val) {
          detach();
          onRoomUpdate(null);
          onError('방장이 방을 닫았거나 시간 초과로 정리되었습니다.');
          return;
        }
        const sigObj = Object.assign({}, val);
        delete sigObj.hostActiveAt;
        const sig = JSON.stringify(sigObj);
        if (sig === lastRoomSig && currentRoom) {
          currentRoom.hostActiveAt = val.hostActiveAt;
          return;
        }
        lastRoomSig = sig;
        emitRoom(Object.assign({}, val, { code }));
      };
      roomRef.on('value', roomListener);

      clearOnlineTimers();
      heartbeatTimer = setInterval(() => {
        if (isHost && roomRef) roomRef.child('hostActiveAt').set(Date.now()).catch(() => {});
      }, 5000);
      staleTimer = setInterval(() => {
        if (!currentRoom || !roomRef || isHost) return;
        const last = Number(currentRoom.hostActiveAt || 0);
        if (last > 0 && Date.now() - last > HOST_STALE_MS) roomRef.remove().catch(() => {});
      }, 6500);
    }

    async function createRoom(data, optsCreate) {
      detach();
      dataRef = data;
      myPlayerId = genId('pl');
      isHost = true;

      const nick = (optsCreate.nickname || '').trim() || 'zl존흥진';
      const detId = optsCreate.detectiveId || data.detectives[2].id;
      const mode = optsCreate.mode === 'quick' ? 'quick' : 'classic';
      const timerSec = typeof optsCreate.timerSec === 'number' ? optsCreate.timerSec : 45;
      const pausePreset = optsCreate.pausePreset || 'normal';

      const freeDets = data.detectives.filter(d => d.id !== detId);
      const initialSeats = {
        0: { id: myPlayerId, name: nick, detectiveId: detId, isBot: false, botDiff: null, seatIndex: 0 },
        1: { id: genId('bot'), name: '초보 탐정 1', detectiveId: freeDets[0].id, isBot: true, botDiff: 'easy', seatIndex: 1 },
        3: { id: genId('bot'), name: '중급 탐정 2', detectiveId: freeDets[1].id, isBot: true, botDiff: 'normal', seatIndex: 3 },
        5: { id: genId('bot'), name: '명탐정 3', detectiveId: freeDets[2].id, isBot: true, botDiff: 'hard', seatIndex: 5 }
      };

      const db = getDb();
      if (db) {
        try {
          let code = genRoomCode();
          for (let tries = 0; tries < 6; tries++) {
            const snap = await db.ref(`${ROOMS_PATH}/${code}`).once('value');
            const ex = snap.val();
            if (!ex || (ex.hostActiveAt && Date.now() - ex.hostActiveAt > HOST_STALE_MS)) break;
            code = genRoomCode();
          }
          const payload = {
            code,
            status: 'lobby',
            mode,
            timerSec,
            pausePreset,
            hostId: myPlayerId,
            hostActiveAt: Date.now(),
            createdAt: Date.now(),
            seats: initialSeats,
            state: null
          };
          await db.ref(`${ROOMS_PATH}/${code}`).set(payload);
          isLocal = false;
          watchOnlineRoom(code);
          return code;
        } catch (e) {
          console.warn('Online room creation failed, fallback to local:', e);
        }
      }

      isLocal = true;
      roomCode = 'LOCAL';
      emitRoom({
        code: 'LOCAL',
        status: 'lobby',
        mode,
        timerSec,
        pausePreset,
        hostId: myPlayerId,
        seats: initialSeats,
        state: null
      });
      return 'LOCAL';
    }

    async function joinRoom(data, codeRaw, optsJoin) {
      const db = getDb();
      if (!db) { onError('네트워크 연결을 확인해 주세요.'); return false; }
      const code = String(codeRaw || '').replace(/\D/g, '').slice(0, 4);
      if (code.length !== 4) { onError('4자리 방 코드를 입력해 주세요.'); return false; }

      detach();
      dataRef = data;
      myPlayerId = genId('pl');
      isHost = false;
      isLocal = false;

      const ref = db.ref(`${ROOMS_PATH}/${code}`);
      const snap = await ref.once('value');
      const val = snap.val();
      if (!val) { onError(`방 코드 [${code}]를 찾을 수 없습니다.`); return false; }
      if (val.hostActiveAt && Date.now() - val.hostActiveAt > HOST_STALE_MS) {
        await ref.remove().catch(() => {});
        onError('이미 종료된 방입니다.');
        return false;
      }
      if (val.status !== 'lobby') { onError('이미 수사가 진행 중인 방입니다.'); return false; }

      const nick = (optsJoin.nickname || '').trim() || 'zl존흥진';
      const txRes = await ref.child('seats').transaction(rawSeats => {
        const list = normalizeSeats(rawSeats);
        let targetIdx = list.findIndex(s => !s);
        if (targetIdx < 0) {
          for (let i = 5; i >= 1; i--) {
            if (list[i] && list[i].isBot) { targetIdx = i; break; }
          }
        }
        if (targetIdx < 0) return;
        const usedDets = new Set(list.filter(Boolean).map(s => s.detectiveId));
        const freeDet = data.detectives.find(d => !usedDets.has(d.id)) || data.detectives[targetIdx];
        const out = {};
        list.forEach((s, i) => { if (s) out[i] = s; });
        out[targetIdx] = {
          id: myPlayerId,
          name: nick,
          detectiveId: freeDet.id,
          isBot: false,
          botDiff: null,
          seatIndex: targetIdx
        };
        return out;
      });

      if (!txRes || !txRes.committed) {
        onError('방이 가득 찼습니다. (최대 6인)');
        return false;
      }
      watchOnlineRoom(code);
      return true;
    }

    function mutateSeats(fn) {
      if (!currentRoom) return Promise.resolve(false);
      if (isLocal) {
        const list = normalizeSeats(currentRoom.seats);
        const updated = fn(list);
        if (!updated) return Promise.resolve(false);
        const out = {};
        updated.forEach((s, i) => { if (s) out[i] = s; });
        currentRoom = Object.assign({}, currentRoom, { seats: out });
        emitRoom(currentRoom);
        return Promise.resolve(true);
      }
      if (!roomRef) return Promise.resolve(false);
      return roomRef.child('seats').transaction(raw => {
        const list = normalizeSeats(raw);
        const updated = fn(list);
        if (!updated) return;
        const out = {};
        updated.forEach((s, i) => { if (s) out[i] = s; });
        return out;
      }).then(r => !!(r && r.committed)).catch(() => false);
    }

    function updateMyDetective(detectiveId) {
      return mutateSeats(list => {
        const idx = list.findIndex(s => s && s.id === myPlayerId);
        if (idx < 0) return null;
        list[idx] = Object.assign({}, list[idx], { detectiveId });
        return list;
      });
    }

    function setSeatBot(seatIdx, botDiff) {
      if (!isHost || !dataRef) return Promise.resolve(false);
      if (seatIdx < 0 || seatIdx >= 6) return Promise.resolve(false);
      const diff = botDiff || 'normal';
      const diffMeta = dataRef.botDifficulties.find(b => b.id === diff) || dataRef.botDifficulties[1];
      return mutateSeats(list => {
        const existing = list[seatIdx];
        if (existing && !existing.isBot) return null;
        const usedDets = new Set(list.filter((s, i) => s && i !== seatIdx).map(s => s.detectiveId));
        let detId = existing ? existing.detectiveId : null;
        if (!detId || usedDets.has(detId)) {
          const free = dataRef.detectives.find(d => !usedDets.has(d.id)) || dataRef.detectives[seatIdx];
          detId = free.id;
        }
        list[seatIdx] = {
          id: existing ? existing.id : genId('bot'),
          name: `${diffMeta.name} ${seatIdx}`,
          detectiveId: detId,
          isBot: true,
          botDiff: diff,
          seatIndex: seatIdx
        };
        return list;
      });
    }

    function clearSeat(seatIdx) {
      if (!isHost) return Promise.resolve(false);
      return mutateSeats(list => {
        const target = list[seatIdx];
        if (!target || target.id === myPlayerId) return null;
        list[seatIdx] = null;
        return list;
      });
    }

    function updateRoomConfig(patch) {
      if (!isHost || !currentRoom) return Promise.resolve(false);
      if (isLocal) {
        currentRoom = Object.assign({}, currentRoom, patch);
        emitRoom(currentRoom);
        return Promise.resolve(true);
      }
      if (!roomRef) return Promise.resolve(false);
      return roomRef.update(patch).then(() => true).catch(() => false);
    }

    async function startGame() {
      if (!isHost || !currentRoom || !dataRef) return false;
      const seats = normalizeSeats(currentRoom.seats);
      const seated = seats.filter(Boolean);
      if (seated.length < 4 || seated.length > 6) {
        onError('흥루는 4~6명이 앉아야 시작할 수 있습니다. 빈 좌석을 눌러 봇을 배치해 보세요!');
        return false;
      }
      lastDrivenSeq = -1;
      const Engine = root.HeunglueEngine;
      const st = Engine.createGameState(dataRef, {
        mode: currentRoom.mode,
        timerSec: currentRoom.timerSec,
        pausePreset: currentRoom.pausePreset || 'normal',
        players: seated
      });

      if (isLocal) {
        currentRoom = Object.assign({}, currentRoom, { status: 'playing', state: st });
        emitRoom(currentRoom);
        return true;
      }
      if (!roomRef) return false;
      await roomRef.update({ status: 'playing', hostActiveAt: Date.now(), state: st });
      return true;
    }

    async function returnToLobby() {
      if (!isHost || !currentRoom) return false;
      clearDriver();
      lastDrivenSeq = -1;
      if (isLocal) {
        currentRoom = Object.assign({}, currentRoom, { status: 'lobby', state: null });
        emitRoom(currentRoom);
        return true;
      }
      if (!roomRef) return false;
      await roomRef.update({ status: 'lobby', hostActiveAt: Date.now(), state: null });
      return true;
    }

    async function leaveRoom() {
      const ref = roomRef;
      const hostNow = isHost;
      const localNow = isLocal;
      const pid = myPlayerId;
      detach();
      onRoomUpdate(null);

      if (!localNow && ref) {
        if (hostNow) {
          await ref.remove().catch(() => {});
        } else {
          await ref.child('seats').transaction(raw => {
            const list = normalizeSeats(raw);
            const out = {};
            list.forEach((s, i) => { if (s && s.id !== pid) out[i] = s; });
            return out;
          }).catch(() => {});
        }
      }
    }

    return {
      createRoom,
      joinRoom,
      updateMyDetective,
      setSeatBot,
      clearSeat,
      updateRoomConfig,
      startGame,
      returnToLobby,
      dispatchState,
      skipPause,
      leaveRoom
    };
  }

  root.HeunglueNet = {
    createController,
    normalizeState,
    normalizeSeats
  };
}(typeof window !== 'undefined' ? window : this));

/* ============================================================================
 * 흥루 (Heung-Clue) — 게임 상태 전송·통신 레이어 (싱글 AI + Firebase 실시간 멀티)
 * - Firebase RTDB 경로: ssagwa_rankings/heunglue_rooms/{code}
 * - 방장 이탈 20초 유예 자동 정리 + 4~6인 로비 + 빈자리 개별 봇 난이도 선택
 * ============================================================================ */
(function (root) {
  'use strict';

  const DB_URL = 'https://jawblin-default-rtdb.asia-southeast1.firebasedatabase.app';
  const ROOMS_PATH = 'ssagwa_rankings/heunglue_rooms';
  const HOST_STALE_MS = 20000;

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

  // Firebase RTDB는 빈 배열/객체를 생략하므로 수신 시 항상 스키마 복원
  function normalizeState(raw) {
    if (!raw) return null;
    const s = Object.assign({}, raw);
    s.publicCards = Array.isArray(s.publicCards) ? s.publicCards : [];
    s.logs = Array.isArray(s.logs) ? s.logs : [];
    s.reachable = s.reachable || { tiles: [], rooms: [] };
    s.reachable.tiles = Array.isArray(s.reachable.tiles) ? s.reachable.tiles : [];
    s.reachable.rooms = Array.isArray(s.reachable.rooms) ? s.reachable.rooms : [];
    s.players = Array.isArray(s.players)
      ? s.players.map(p => Object.assign({}, p, { hand: Array.isArray(p.hand) ? p.hand : [] }))
      : [];
    if (s.activeSuggestion) {
      s.activeSuggestion = Object.assign({}, s.activeSuggestion, {
        passedIndices: Array.isArray(s.activeSuggestion.passedIndices) ? s.activeSuggestion.passedIndices : [],
        matchingCards: Array.isArray(s.activeSuggestion.matchingCards) ? s.activeSuggestion.matchingCards : []
      });
    }
    const ai = {};
    if (s.aiMemory && typeof s.aiMemory === 'object') {
      Object.keys(s.aiMemory).forEach(k => {
        const m = s.aiMemory[k] || {};
        ai[k] = {
          diff: m.diff || 'normal',
          knownOwner: m.knownOwner || {},
          notOwned: m.notOwned || {},
          constraints: Array.isArray(m.constraints) ? m.constraints : [],
          shownCounts: m.shownCounts || {},
          shownTo: m.shownTo || {}
        };
      });
    }
    s.aiMemory = ai;
    return s;
  }

  function createController(opts) {
    const callbacks = opts || {};
    const onState = callbacks.onState || function () {};
    const onRoom = callbacks.onRoom || function () {};
    const onError = callbacks.onError || function () {};

    let dataRef = null;
    let transportMode = 'idle'; // 'idle' | 'single' | 'online'
    let myPlayerId = genId('pl');
    let myPlayerIdx = 0;
    let isHost = false;
    let roomCode = null;
    let roomRef = null;
    let roomListener = null;
    let localState = null;
    let currentRoom = null;

    let botTimer = null;
    let heartbeatTimer = null;
    let staleCheckTimer = null;
    let lastBotSeq = -1;

    function clearBotTimer() {
      if (botTimer) {
        clearTimeout(botTimer);
        botTimer = null;
      }
    }

    function clearOnlineTimers() {
      if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
      if (staleCheckTimer) { clearInterval(staleCheckTimer); staleCheckTimer = null; }
    }

    function detachRoom() {
      clearBotTimer();
      clearOnlineTimers();
      if (roomRef && roomListener) {
        try { roomRef.off('value', roomListener); } catch (_) {}
      }
      roomRef = null;
      roomListener = null;
      roomCode = null;
      currentRoom = null;
      isHost = false;
    }

    /* ================= 봇 자동 실행 드라이버 ================= */
    function scheduleBotIfNeeded(state) {
      clearBotTimer();
      if (!state || state.status !== 'playing' || !dataRef) return;
      if (transportMode === 'online' && !isHost) return; // 멀티는 방장만 봇 실행

      const Engine = root.HeunglueEngine;
      if (!Engine) return;

      // 1) 반박 단계에서 반박자가 봇이면 자동 반박
      if (state.phase === 'REFUTE' && state.activeSuggestion) {
        const refIdx = state.activeSuggestion.refuterIdx;
        const refP = state.players[refIdx];
        if (refP && refP.isBot) {
          if (lastBotSeq === state.seq) return;
          botTimer = setTimeout(() => {
            lastBotSeq = state.seq;
            const chosen = Engine.chooseBotRefuteCard(state, refIdx);
            if (!chosen) return;
            dispatchTransition(cur => Engine.submitRefutation(cur, dataRef, refIdx, chosen));
          }, 560);
        }
        return;
      }

      // 2) 현재 턴이 봇이면 단계별 자동 진행
      const curP = state.players[state.turnIndex];
      if (!curP || !curP.isBot || curP.eliminated) return;
      if (state.phase === 'REFUTE_REVEAL') return; // 사람 확인 대기

      if (lastBotSeq === state.seq) return;
      const delay = state.phase === 'TURN_END' ? 520 : 680;
      botTimer = setTimeout(() => {
        lastBotSeq = state.seq;
        const act = Engine.computeBotAction(state, dataRef);
        if (!act) return;
        dispatchTransition(cur => {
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

    /* ================= 상태 전이 디스패치 (싱글 / Firebase 원자 트랜잭션) ================= */
    function dispatchTransition(mutator) {
      if (transportMode === 'single') {
        if (!localState) return Promise.resolve(false);
        const next = mutator(localState);
        if (!next) return Promise.resolve(false);
        localState = normalizeState(next);
        onState(localState, { mode: 'single', myPlayerIdx, isHost: true, roomCode: null });
        scheduleBotIfNeeded(localState);
        return Promise.resolve(true);
      }

      if (transportMode === 'online' && roomRef) {
        return roomRef.child('state').transaction(raw => {
          if (!raw) return raw;
          const cur = normalizeState(raw);
          const next = mutator(cur);
          if (!next) return; // abort
          return next;
        }).then(res => !!(res && res.committed)).catch(err => {
          console.error('Online state tx error:', err);
          onError('동기화 중 오류가 발생했습니다. 다시 시도해 주세요.');
          return false;
        });
      }

      return Promise.resolve(false);
    }

    /* ================= 싱글 플레이 시작 ================= */
    function startSingle(data, config) {
      detachRoom();
      dataRef = data;
      transportMode = 'single';
      isHost = true;
      myPlayerIdx = 0;
      lastBotSeq = -1;

      const Engine = root.HeunglueEngine;
      localState = normalizeState(Engine.createGameState(data, config));
      onState(localState, { mode: 'single', myPlayerIdx: 0, isHost: true, roomCode: null });
      scheduleBotIfNeeded(localState);
      return localState;
    }

    /* ================= 온라인 방 생성 / 입장 / 로비 관리 ================= */
    function startRoomWatch(code) {
      const db = getDb();
      if (!db) {
        onError('실시간 서버에 연결할 수 없습니다.');
        return;
      }
      roomCode = code;
      roomRef = db.ref(`${ROOMS_PATH}/${code}`);

      roomListener = snap => {
        const val = snap.val();
        if (!val) {
          detachRoom();
          transportMode = 'idle';
          onRoom(null);
          onError('방장이 방을 종료했거나 시간 초과로 정리되었습니다.');
          return;
        }
        currentRoom = val;
        const slots = Array.isArray(val.slots) ? val.slots : [];
        isHost = val.hostId === myPlayerId;
        const idx = slots.findIndex(s => s && s.id === myPlayerId);
        if (idx >= 0) myPlayerIdx = idx;

        onRoom(Object.assign({}, val, { code, slots, isHost, myPlayerId, myPlayerIdx }));

        if (val.status === 'playing' && val.state) {
          const st = normalizeState(val.state);
          localState = st;
          const pIdx = st.players.findIndex(p => p.id === myPlayerId);
          if (pIdx >= 0) myPlayerIdx = pIdx;
          onState(st, { mode: 'online', myPlayerIdx, isHost, roomCode: code });
          scheduleBotIfNeeded(st);
        }
      };

      roomRef.on('value', roomListener);

      // 방장 활동 하트비트 (5초마다) + 방장 20초 미응답 시 자동 정리
      clearOnlineTimers();
      heartbeatTimer = setInterval(() => {
        if (isHost && roomRef) {
          roomRef.child('hostActiveAt').set(Date.now()).catch(() => {});
        }
      }, 5000);

      staleCheckTimer = setInterval(() => {
        if (!currentRoom || !roomRef || isHost) return;
        const last = Number(currentRoom.hostActiveAt || 0);
        if (last > 0 && Date.now() - last > HOST_STALE_MS) {
          roomRef.remove().catch(() => {});
        }
      }, 6000);
    }

    async function createOnlineRoom(data, optsCreate) {
      const db = getDb();
      if (!db) {
        onError('네트워크 연결을 확인해 주세요.');
        return null;
      }
      detachRoom();
      dataRef = data;
      transportMode = 'online';
      myPlayerId = genId('pl');
      isHost = true;
      lastBotSeq = -1;

      // 4자리 고유 코드 탐색
      let code = genRoomCode();
      for (let tries = 0; tries < 8; tries++) {
        const snap = await db.ref(`${ROOMS_PATH}/${code}`).once('value');
        const ex = snap.val();
        if (!ex || (ex.hostActiveAt && Date.now() - ex.hostActiveAt > HOST_STALE_MS)) break;
        code = genRoomCode();
      }

      const mode = optsCreate.mode === 'quick' ? 'quick' : 'classic';
      const timerSec = typeof optsCreate.timerSec === 'number' ? optsCreate.timerSec : (mode === 'quick' ? 30 : 45);
      const roomPayload = {
        code,
        status: 'lobby',
        mode,
        timerSec,
        hostId: myPlayerId,
        hostActiveAt: Date.now(),
        createdAt: Date.now(),
        slots: [
          {
            id: myPlayerId,
            name: optsCreate.nickname || 'zl존흥진',
            detectiveId: optsCreate.detectiveId || data.detectives[0].id,
            isBot: false,
            botDiff: null
          }
        ],
        state: null
      };

      await db.ref(`${ROOMS_PATH}/${code}`).set(roomPayload);
      startRoomWatch(code);
      return code;
    }

    async function joinOnlineRoom(data, codeRaw, optsJoin) {
      const db = getDb();
      if (!db) {
        onError('네트워크 연결을 확인해 주세요.');
        return false;
      }
      const code = String(codeRaw || '').replace(/\D/g, '').slice(0, 4);
      if (code.length !== 4) {
        onError('4자리 방 코드를 입력해 주세요.');
        return false;
      }
      detachRoom();
      dataRef = data;
      transportMode = 'online';
      myPlayerId = genId('pl');
      isHost = false;
      lastBotSeq = -1;

      const ref = db.ref(`${ROOMS_PATH}/${code}`);
      const snap = await ref.once('value');
      const val = snap.val();
      if (!val) {
        transportMode = 'idle';
        onError(`방 코드 [${code}]를 찾을 수 없습니다.`);
        return false;
      }
      if (val.hostActiveAt && Date.now() - val.hostActiveAt > HOST_STALE_MS) {
        await ref.remove().catch(() => {});
        transportMode = 'idle';
        onError('이미 종료된 방입니다.');
        return false;
      }
      if (val.status !== 'lobby') {
        transportMode = 'idle';
        onError('이미 수사가 진행 중인 방입니다.');
        return false;
      }

      const txRes = await ref.child('slots').transaction(slots => {
        const list = Array.isArray(slots) ? slots.slice() : [];
        if (list.length >= 6) return; // 방 가득 참
        const usedDets = new Set(list.map(s => s.detectiveId));
        let detId = optsJoin.detectiveId || data.detectives[0].id;
        if (usedDets.has(detId)) {
          const free = data.detectives.find(d => !usedDets.has(d.id));
          if (free) detId = free.id;
        }
        list.push({
          id: myPlayerId,
          name: optsJoin.nickname || '탐정',
          detectiveId: detId,
          isBot: false,
          botDiff: null
        });
        return list;
      });

      if (!txRes || !txRes.committed) {
        transportMode = 'idle';
        onError('방이 가득 찼습니다. (최대 6인)');
        return false;
      }

      startRoomWatch(code);
      return true;
    }

    function updateLobbyConfig(patch) {
      if (!isHost || !roomRef) return Promise.resolve(false);
      return roomRef.update(patch).then(() => true).catch(() => false);
    }

    function updateMyDetective(detectiveId) {
      if (!roomRef) return Promise.resolve(false);
      return roomRef.child('slots').transaction(slots => {
        const list = Array.isArray(slots) ? slots.slice() : [];
        const idx = list.findIndex(s => s && s.id === myPlayerId);
        if (idx < 0) return;
        list[idx] = Object.assign({}, list[idx], { detectiveId });
        return list;
      }).then(r => !!(r && r.committed)).catch(() => false);
    }

    function addBotSlot(botDiff) {
      if (!isHost || !roomRef || !dataRef) return Promise.resolve(false);
      const diff = botDiff || 'normal';
      const diffMeta = dataRef.botDifficulties.find(b => b.id === diff) || dataRef.botDifficulties[1];
      return roomRef.child('slots').transaction(slots => {
        const list = Array.isArray(slots) ? slots.slice() : [];
        if (list.length >= 6) return;
        const usedDets = new Set(list.map(s => s.detectiveId));
        const freeDet = dataRef.detectives.find(d => !usedDets.has(d.id)) || dataRef.detectives[list.length % dataRef.detectives.length];
        const botNum = list.filter(s => s.isBot).length + 1;
        list.push({
          id: genId('bot'),
          name: `${diffMeta.name} ${botNum}`,
          detectiveId: freeDet.id,
          isBot: true,
          botDiff: diff
        });
        return list;
      }).then(r => !!(r && r.committed)).catch(() => false);
    }

    function updateBotSlotDiff(slotId, botDiff) {
      if (!isHost || !roomRef || !dataRef) return Promise.resolve(false);
      const diffMeta = dataRef.botDifficulties.find(b => b.id === botDiff) || dataRef.botDifficulties[1];
      return roomRef.child('slots').transaction(slots => {
        const list = Array.isArray(slots) ? slots.slice() : [];
        const idx = list.findIndex(s => s && s.id === slotId && s.isBot);
        if (idx < 0) return;
        const numMatch = String(list[idx].name).match(/\d+$/);
        const suffix = numMatch ? ` ${numMatch[0]}` : '';
        list[idx] = Object.assign({}, list[idx], {
          botDiff,
          name: `${diffMeta.name}${suffix}`
        });
        return list;
      }).then(r => !!(r && r.committed)).catch(() => false);
    }

    function removeSlot(slotId) {
      if (!isHost || !roomRef) return Promise.resolve(false);
      return roomRef.child('slots').transaction(slots => {
        const list = Array.isArray(slots) ? slots.slice() : [];
        return list.filter(s => s && (s.id !== slotId || s.id === myPlayerId));
      }).then(r => !!(r && r.committed)).catch(() => false);
    }

    async function startOnlineGame() {
      if (!isHost || !roomRef || !currentRoom || !dataRef) return false;
      const slots = Array.isArray(currentRoom.slots) ? currentRoom.slots : [];
      if (slots.length < 4 || slots.length > 6) {
        onError('흥루는 4~6명이 모여야 시작할 수 있습니다. 빈자리에 탐정 봇을 추가해 보세요!');
        return false;
      }
      const Engine = root.HeunglueEngine;
      const st = Engine.createGameState(dataRef, {
        mode: currentRoom.mode,
        timerSec: currentRoom.timerSec,
        players: slots
      });
      await roomRef.update({
        status: 'playing',
        hostActiveAt: Date.now(),
        state: st
      });
      return true;
    }

    async function leaveRoom() {
      const ref = roomRef;
      const hostNow = isHost;
      const pid = myPlayerId;
      detachRoom();
      transportMode = 'idle';
      localState = null;

      if (ref) {
        if (hostNow) {
          await ref.remove().catch(() => {});
        } else {
          await ref.child('slots').transaction(slots => {
            if (!Array.isArray(slots)) return slots;
            return slots.filter(s => s && s.id !== pid);
          }).catch(() => {});
        }
      }
    }

    return {
      startSingle,
      createOnlineRoom,
      joinOnlineRoom,
      updateLobbyConfig,
      updateMyDetective,
      addBotSlot,
      updateBotSlotDiff,
      removeSlot,
      startOnlineGame,
      dispatchTransition,
      leaveRoom,
      getMeta: () => ({ mode: transportMode, myPlayerId, myPlayerIdx, isHost, roomCode }),
      getState: () => localState
    };
  }

  root.HeunglueNet = {
    createController,
    normalizeState
  };
}(typeof window !== 'undefined' ? window : this));

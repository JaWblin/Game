/* ============================================================================
 * 흥루 (Heung-Clue) — 순수 게임 규칙 엔진 + 3단계 추론 AI (초보/중급/명탐정)
 * - UI(DOM) 및 통신(Firebase)과 100% 분리된 순수 모듈
 * - 브라우저(window.HeunglueEngine) & Node.js(module.exports) 공용 지원
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HeunglueEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ================= 기본 유틸 ================= */
  function shuffle(arr, rng) {
    const rand = rng || Math.random;
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function pick(arr, rng) {
    const rand = rng || Math.random;
    return arr[Math.floor(rand() * arr.length)];
  }

  function cloneDeep(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /* ================= 데이터 레지스트리 ================= */
  function buildRegistry(data, mode) {
    const activeRooms = mode === 'quick'
      ? data.rooms.filter(r => r.quick)
      : data.rooms.slice();

    const cardsById = {};
    const suspects = data.suspects.slice();
    const weapons = data.weapons.slice();
    const rooms = activeRooms;

    for (const c of suspects) cardsById[c.id] = c;
    for (const c of weapons) cardsById[c.id] = c;
    for (const c of rooms) cardsById[c.id] = c;

    const detectivesById = {};
    for (const d of data.detectives) detectivesById[d.id] = d;

    const roomsById = {};
    for (const r of rooms) roomsById[r.id] = r;

    // Classic map corridor & entry lookup
    const size = data.classicMap.size;
    const corrRows = new Set(data.classicMap.corridorRows);
    const corrCols = new Set(data.classicMap.corridorCols);
    const entryToRooms = {};
    for (const rm of rooms) {
      if (!rm.entries) continue;
      for (const [er, ec] of rm.entries) {
        const key = `${er},${ec}`;
        if (!entryToRooms[key]) entryToRooms[key] = [];
        entryToRooms[key].push(rm.id);
      }
    }

    return {
      mode,
      size,
      corrRows,
      corrCols,
      entryToRooms,
      suspects,
      weapons,
      rooms,
      cardsById,
      detectivesById,
      roomsById,
      allCardIds: [...suspects.map(s => s.id), ...weapons.map(w => w.id), ...rooms.map(r => r.id)]
    };
  }

  function isCorridorTile(reg, r, c) {
    if (r < 0 || r >= reg.size || c < 0 || c >= reg.size) return false;
    return reg.corrRows.has(r) || reg.corrCols.has(c);
  }

  /* ================= 이동 가능 대상 계산 (일반 BFS / 퀵 즉시 배치) ================= */
  function canUsePortal(data, state, playerIdx) {
    if (state.mode !== 'classic') return null;
    const p = state.players[playerIdx];
    if (!p || !p.pos || p.pos.type !== 'room') return null;
    const reg = buildRegistry(data, state.mode);
    const rm = reg.roomsById[p.pos.id];
    if (!rm || !rm.portalTo || !reg.roomsById[rm.portalTo]) return null;
    return rm.portalTo;
  }

  function getReachableTargets(data, state, playerIdx, diceValue) {
    const reg = buildRegistry(data, state.mode);
    const p = state.players[playerIdx];
    if (!p) return { tiles: [], rooms: [] };

    // 퀵 모드: 주사위 없이 원하는 방 즉시 배치 (현재 있는 방 제외, 첫 턴은 전체 6개 방)
    if (state.mode === 'quick') {
      const curRoomId = p.pos && p.pos.type === 'room' ? p.pos.id : null;
      const rooms = reg.rooms
        .map(r => r.id)
        .filter(id => id !== curRoomId);
      return { tiles: [], rooms };
    }

    // 일반 모드: 주사위 값만큼 복도 BFS 탐색 + 입구 인접 방 진입 허용
    const steps = Number(diceValue) || 0;
    if (steps <= 0) return { tiles: [], rooms: [] };

    const occupiedTiles = new Set();
    state.players.forEach((other, idx) => {
      if (idx === playerIdx) return;
      if (other.pos && other.pos.type === 'corridor') {
        occupiedTiles.add(`${other.pos.r},${other.pos.c}`);
      }
    });

    const visitedDist = new Map();
    const queue = [];
    const reachableRooms = new Set();
    const startRoomId = p.pos && p.pos.type === 'room' ? p.pos.id : null;

    if (startRoomId) {
      const rm = reg.roomsById[startRoomId];
      if (rm && rm.entries) {
        for (const [er, ec] of rm.entries) {
          const k = `${er},${ec}`;
          if (!visitedDist.has(k) || visitedDist.get(k) > 1) {
            visitedDist.set(k, 1);
            queue.push([er, ec, 1]);
          }
        }
      }
    } else if (p.pos && p.pos.type === 'corridor') {
      const k = `${p.pos.r},${p.pos.c}`;
      visitedDist.set(k, 0);
      queue.push([p.pos.r, p.pos.c, 0]);
    }

    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let head = 0;
    while (head < queue.length) {
      const [r, c, d] = queue[head++];
      // 현재 복도 칸이 어떤 방 입구이고 남은 이동력이 1 이상이면 그 방 진입 가능!
      if (d < steps) {
        const adjRooms = reg.entryToRooms[`${r},${c}`];
        if (adjRooms) {
          for (const rmId of adjRooms) {
            if (rmId !== startRoomId) reachableRooms.add(rmId);
          }
        }
        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (!isCorridorTile(reg, nr, nc)) continue;
          const nk = `${nr},${nc}`;
          const nd = d + 1;
          if (!visitedDist.has(nk) || visitedDist.get(nk) > nd) {
            visitedDist.set(nk, nd);
            queue.push([nr, nc, nd]);
          }
        }
      }
    }

    const tiles = [];
    for (const [k, d] of visitedDist.entries()) {
      if (d === 0) continue; // 제자리 제외
      if (occupiedTiles.has(k)) continue; // 다른 말이 서 있는 복도 칸은 착지 불가
      const [r, c] = k.split(',').map(Number);
      tiles.push([r, c]);
    }

    return {
      tiles,
      rooms: Array.from(reachableRooms)
    };
  }

  /* ================= AI 지식 메모리 초기화 & 제약 조건 전파 ================= */
  function createAIMemory(reg, players, publicCards) {
    const mem = {};
    players.forEach((p, idx) => {
      if (!p.isBot) return;
      const knownOwner = {};
      for (const cid of publicCards) knownOwner[cid] = -2; // -2 = 전체 공개 카드
      for (const cid of p.hand) knownOwner[cid] = idx;
      mem[idx] = {
        diff: p.botDiff || 'normal',
        knownOwner,      // cardId -> ownerIdx (-2 = public, 0..N-1 = player)
        notOwned: {},    // cardId -> [playerIdx, ...]
        constraints: [], // [{ holderIdx, cards: [c1, c2, c3] }] (명탐정 전용)
        shownCounts: {}, // cardId -> total times this bot showed cardId
        shownTo: {}      // `${askerIdx}:${cardId}` -> count
      };
    });
    return mem;
  }

  function markNotOwned(botMem, cardId, pIdx) {
    if (!botMem.notOwned[cardId]) botMem.notOwned[cardId] = [];
    if (!botMem.notOwned[cardId].includes(pIdx)) {
      botMem.notOwned[cardId].push(pIdx);
    }
  }

  function propagateConstraints(botMem, playerCount) {
    if (!botMem || botMem.diff !== 'hard') return;
    let changed = true;
    let guard = 0;
    while (changed && guard++ < 25) {
      changed = false;
      const remaining = [];
      for (const con of botMem.constraints) {
        const h = con.holderIdx;
        // 이미 holder가 가진 카드 중 하나라면 이 제약은 해소됨
        if (con.cards.some(cid => botMem.knownOwner[cid] === h)) {
          continue;
        }
        // holder가 가질 수 없는 카드 제거 (다른 사람 소유, 공개 카드, 또는 notOwned)
        const possible = con.cards.filter(cid => {
          const owner = botMem.knownOwner[cid];
          if (owner !== undefined && owner !== h) return false;
          if (botMem.notOwned[cid] && botMem.notOwned[cid].includes(h)) return false;
          return true;
        });
        if (possible.length === 1) {
          const deduced = possible[0];
          if (botMem.knownOwner[deduced] === undefined) {
            botMem.knownOwner[deduced] = h;
            changed = true;
          }
        } else if (possible.length > 1) {
          remaining.push({ holderIdx: h, cards: possible });
        }
      }
      botMem.constraints = remaining;

      // 모든 다른 플레이어가 안 가지고 있는 카드(단, 본인도 안 가지고 공개도 아님)는 자동으로 정답 확정 가능 (간접 표기는 getBotCandidates에서 처리)
      void playerCount;
    }
  }

  function getBotUnknownCandidates(reg, botMem) {
    const unknownSuspects = reg.suspects.map(x => x.id).filter(id => botMem.knownOwner[id] === undefined);
    const unknownWeapons = reg.weapons.map(x => x.id).filter(id => botMem.knownOwner[id] === undefined);
    const unknownRooms = reg.rooms.map(x => x.id).filter(id => botMem.knownOwner[id] === undefined);
    return { unknownSuspects, unknownWeapons, unknownRooms };
  }

  /* ================= 새 게임 생성 (4~6인 균등 분배 + 남는 카드 전체 공개) ================= */
  function createGameState(data, config, rng) {
    const mode = config.mode === 'quick' ? 'quick' : 'classic';
    const reg = buildRegistry(data, mode);
    const rawPlayers = config.players || [];
    if (rawPlayers.length < 4 || rawPlayers.length > 6) {
      throw new Error(`흥루는 4~6인 게임입니다. (현재 ${rawPlayers.length}명)`);
    }

    // 1. 정답 봉투(범인 1 + 도구 1 + 장소 1) 비밀 선정
    const solSuspect = pick(reg.suspects, rng).id;
    const solWeapon = pick(reg.weapons, rng).id;
    const solRoom = pick(reg.rooms, rng).id;
    const solution = { suspect: solSuspect, weapon: solWeapon, room: solRoom };

    // 2. 나머지 카드 셔플 -> 모든 플레이어 동일 장수 균등 분배 + 남는 카드 전체 공개!
    const remaining = shuffle(
      reg.allCardIds.filter(id => id !== solSuspect && id !== solWeapon && id !== solRoom),
      rng
    );
    const pCount = rawPlayers.length;
    const perPlayer = Math.floor(remaining.length / pCount);
    const publicCards = remaining.slice(perPlayer * pCount);

    const startTiles = data.classicMap.startTiles;
    const players = rawPlayers.map((rp, idx) => {
      const hand = remaining.slice(idx * perPlayer, (idx + 1) * perPlayer);
      const st = startTiles[idx % startTiles.length];
      return {
        id: rp.id || `p_${idx}`,
        name: rp.name || `탐정 ${idx + 1}`,
        detectiveId: rp.detectiveId || data.detectives[idx % data.detectives.length].id,
        isBot: !!rp.isBot,
        botDiff: rp.isBot ? (rp.botDiff || 'normal') : null,
        status: idx === 0 ? 'active' : 'waiting',
        eliminated: false,
        pos: mode === 'classic'
          ? { type: 'corridor', r: st[0], c: st[1], id: null }
          : { type: 'start', r: null, c: null, id: null },
        hand
      };
    });

    const firstDet = reg.detectivesById[players[0].detectiveId];
    const logs = [
      {
        turn: 1,
        type: 'system',
        text: `🍮 사건 발생! ${pCount}명에게 각 ${perPlayer}장씩 분배 완료${publicCards.length ? ` (공개 증거 ${publicCards.length}장)` : ' (공개 증거 없음)'}`
      },
      {
        turn: 1,
        type: 'turn',
        text: `${firstDet ? firstDet.icon : '🔎'} ${players[0].name}님의 차례가 시작되었습니다.`
      }
    ];

    const state = {
      mode,
      timerSec: typeof config.timerSec === 'number' ? config.timerSec : (mode === 'quick' ? 30 : 45),
      status: 'playing',
      phase: mode === 'classic' ? 'ROLL_OR_PORTAL' : 'MOVE',
      turnNumber: 1,
      turnIndex: 0,
      diceValue: null,
      dicePair: null,
      reachable: mode === 'quick'
        ? { tiles: [], rooms: reg.rooms.map(r => r.id) }
        : { tiles: [], rooms: [] },
      solution,
      perPlayerCards: perPlayer,
      publicCards,
      players,
      activeSuggestion: null,
      winnerIdx: -1,
      winReason: '',
      logs,
      aiMemory: createAIMemory(reg, players, publicCards),
      seq: 1
    };

    return state;
  }

  /* ================= 로그 추가 헬퍼 ================= */
  function appendLog(state, type, text) {
    state.logs.push({ turn: state.turnNumber, type, text });
    if (state.logs.length > 80) state.logs.shift();
  }

  /* ================= 주사위 굴리기 (일반 모드) ================= */
  function rollDice(state, data, rng) {
    if (state.status !== 'playing' || state.mode !== 'classic' || state.phase !== 'ROLL_OR_PORTAL') {
      return null;
    }
    const rand = rng || Math.random;
    const d1 = Math.floor(rand() * 6) + 1;
    const d2 = Math.floor(rand() * 6) + 1;
    const total = d1 + d2;

    const next = cloneDeep(state);
    next.dicePair = [d1, d2];
    next.diceValue = total;
    next.reachable = getReachableTargets(data, next, next.turnIndex, total);
    next.phase = (next.reachable.tiles.length > 0 || next.reachable.rooms.length > 0) ? 'MOVE' : 'TURN_END';
    next.seq++;

    const p = next.players[next.turnIndex];
    const reg = buildRegistry(data, next.mode);
    const det = reg.detectivesById[p.detectiveId];
    appendLog(next, 'dice', `${det ? det.icon : '🎲'} ${p.name} — 주사위 ${d1}+${d2} = ${total}`);
    return next;
  }

  /* ================= 포탈 이동 (일반 모드, 주사위 없이 즉시 이동) ================= */
  function usePortal(state, data) {
    if (state.status !== 'playing' || state.mode !== 'classic' || state.phase !== 'ROLL_OR_PORTAL') {
      return null;
    }
    const destId = canUsePortal(data, state, state.turnIndex);
    if (!destId) return null;

    const next = cloneDeep(state);
    const reg = buildRegistry(data, next.mode);
    const p = next.players[next.turnIndex];
    const destRm = reg.roomsById[destId];
    p.pos = { type: 'room', id: destId, r: null, c: null };
    next.diceValue = null;
    next.dicePair = null;
    next.reachable = { tiles: [], rooms: [] };
    next.phase = 'SUGGEST';
    next.seq++;

    const det = reg.detectivesById[p.detectiveId];
    appendLog(next, 'move', `🌀 ${det ? det.icon : ''} ${p.name} — 포탈로 [${destRm.name}] 즉시 이동!`);
    return next;
  }

  /* ================= 복도 칸 이동 (일반 모드, 즉시 배치) ================= */
  function moveToTile(state, data, r, c) {
    if (state.status !== 'playing' || state.mode !== 'classic' || state.phase !== 'MOVE') return null;
    const ok = state.reachable && state.reachable.tiles.some(([tr, tc]) => tr === r && tc === c);
    if (!ok) return null;

    const next = cloneDeep(state);
    const reg = buildRegistry(data, next.mode);
    const p = next.players[next.turnIndex];
    p.pos = { type: 'corridor', r, c, id: null };
    next.reachable = { tiles: [], rooms: [] };
    next.phase = 'TURN_END';
    next.seq++;

    const det = reg.detectivesById[p.detectiveId];
    appendLog(next, 'move', `${det ? det.icon : ''} ${p.name} — 복도 칸으로 이동`);
    return next;
  }

  /* ================= 방 이동 (일반/퀵 공용, 즉시 배치 -> 추리 단계) ================= */
  function moveToRoom(state, data, roomId) {
    if (state.status !== 'playing' || state.phase !== 'MOVE') return null;
    const ok = state.reachable && state.reachable.rooms.includes(roomId);
    if (!ok) return null;

    const next = cloneDeep(state);
    const reg = buildRegistry(data, next.mode);
    const rm = reg.roomsById[roomId];
    if (!rm) return null;

    const p = next.players[next.turnIndex];
    p.pos = { type: 'room', id: roomId, r: null, c: null };
    next.reachable = { tiles: [], rooms: [] };
    next.phase = 'SUGGEST';
    next.seq++;

    const det = reg.detectivesById[p.detectiveId];
    appendLog(next, 'move', `${det ? det.icon : ''} ${p.name} — ${rm.icon} [${rm.name}] 진입`);
    return next;
  }

  /* ================= 추리(질문) 제시 & 시계 방향 반박 탐색 ================= */
  function makeSuggestion(state, data, suspectId, weaponId) {
    if (state.status !== 'playing' || state.phase !== 'SUGGEST') return null;
    const reg = buildRegistry(data, state.mode);
    const p = state.players[state.turnIndex];
    if (!p || !p.pos || p.pos.type !== 'room') return null;

    const roomId = p.pos.id;
    if (!reg.cardsById[suspectId] || reg.cardsById[suspectId].category !== 'suspect') return null;
    if (!reg.cardsById[weaponId] || reg.cardsById[weaponId].category !== 'weapon') return null;
    if (!reg.cardsById[roomId] || reg.cardsById[roomId].category !== 'room') return null;

    const next = cloneDeep(state);
    const askerIdx = next.turnIndex;
    const pCount = next.players.length;
    const trio = [suspectId, weaponId, roomId];

    const det = reg.detectivesById[p.detectiveId];
    const sCard = reg.cardsById[suspectId];
    const wCard = reg.cardsById[weaponId];
    const rCard = reg.cardsById[roomId];
    appendLog(
      next,
      'suggest',
      `${det ? det.icon : ''} ${p.name} 추리: [${sCard.shortName} · ${wCard.shortName} · ${rCard.shortName}]`
    );

    const passedIndices = [];
    let refuterIdx = null;
    let matchingCards = [];

    for (let step = 1; step < pCount; step++) {
      const checkIdx = (askerIdx + step) % pCount;
      const checker = next.players[checkIdx];
      const matches = trio.filter(cid => checker.hand.includes(cid));
      if (matches.length > 0) {
        refuterIdx = checkIdx;
        matchingCards = matches;
        break;
      } else {
        passedIndices.push(checkIdx);
        // 중급/명탐정 AI는 반박 불가(패스) 기록을 즉시 소거 메모리에 반영!
        for (const [bKey, bMem] of Object.entries(next.aiMemory)) {
          if (bMem.diff === 'easy') continue;
          for (const cid of trio) markNotOwned(bMem, cid, checkIdx);
          if (bMem.diff === 'hard') propagateConstraints(bMem, pCount);
        }
      }
    }

    if (passedIndices.length > 0) {
      const passNames = passedIndices.map(i => next.players[i].name).join(', ');
      appendLog(next, 'pass', `↳ 반박 불가(패스): ${passNames}`);
    }

    next.activeSuggestion = {
      askerIdx,
      suspect: suspectId,
      weapon: weaponId,
      room: roomId,
      passedIndices,
      refuterIdx,
      matchingCards,
      shownCardId: null
    };

    if (refuterIdx === null) {
      appendLog(next, 'norefute', `❗ 아무도 반박하지 못했습니다!`);
      next.phase = 'TURN_END';
    } else {
      next.phase = 'REFUTE';
    }
    next.seq++;
    return next;
  }

  /* ================= 봇 반박 카드 선택 전략 (초보 / 중급 / 명탐정) ================= */
  function chooseBotRefuteCard(state, refuterIdx, rng) {
    const sug = state.activeSuggestion;
    if (!sug || sug.refuterIdx !== refuterIdx || !sug.matchingCards.length) return null;
    const matches = sug.matchingCards;
    if (matches.length === 1) return matches[0];

    const rand = rng || Math.random;
    const bot = state.players[refuterIdx];
    const diff = bot.botDiff || 'normal';
    const bMem = state.aiMemory[refuterIdx] || { shownCounts: {}, shownTo: {} };
    const askerIdx = sug.askerIdx;

    if (diff === 'easy') {
      // ★ 초보 탐정: 되도록이면 아직 한 번도 안 보여줬던(가장 적게 보여준) 카드를 선택해 퍼줌!
      let minShown = Infinity;
      for (const cid of matches) {
        const cnt = bMem.shownCounts[cid] || 0;
        if (cnt < minShown) minShown = cnt;
      }
      const leastShown = matches.filter(cid => (bMem.shownCounts[cid] || 0) === minShown);
      return pick(leastShown, rand);
    }

    if (diff === 'hard') {
      // ★ 명탐정: 이미 이 질문자에게 보여줬던 카드 최우선 -> 그다음 남에게라도 보여준 카드 재사용!
      const alreadyToAsker = matches.filter(cid => (bMem.shownTo[`${askerIdx}:${cid}`] || 0) > 0);
      if (alreadyToAsker.length > 0) return pick(alreadyToAsker, rand);
      let maxShown = -1;
      for (const cid of matches) {
        const cnt = bMem.shownCounts[cid] || 0;
        if (cnt > maxShown) maxShown = cnt;
      }
      const mostShown = matches.filter(cid => (bMem.shownCounts[cid] || 0) === maxShown);
      return pick(mostShown, rand);
    }

    // ★ 중급 탐정: 이미 보여줬던 카드가 있으면 65% 확률로 재활용, 아니면 랜덤
    const alreadyShown = matches.filter(cid => (bMem.shownCounts[cid] || 0) > 0);
    if (alreadyShown.length > 0 && rand() < 0.65) {
      return pick(alreadyShown, rand);
    }
    return pick(matches, rand);
  }

  /* ================= 반박 카드 제출 ================= */
  function submitRefutation(state, data, refuterIdx, cardId) {
    if (state.status !== 'playing' || state.phase !== 'REFUTE' || !state.activeSuggestion) return null;
    const sug = state.activeSuggestion;
    if (sug.refuterIdx !== refuterIdx) return null;
    if (!sug.matchingCards.includes(cardId)) return null;

    const next = cloneDeep(state);
    const nsug = next.activeSuggestion;
    nsug.shownCardId = cardId;

    const askerIdx = nsug.askerIdx;
    const trio = [nsug.suspect, nsug.weapon, nsug.room];
    const pCount = next.players.length;

    // 봇의 보여준 카드 이력 갱신
    if (next.aiMemory[refuterIdx]) {
      const rMem = next.aiMemory[refuterIdx];
      rMem.shownCounts[cardId] = (rMem.shownCounts[cardId] || 0) + 1;
      const pairKey = `${askerIdx}:${cardId}`;
      rMem.shownTo[pairKey] = (rMem.shownTo[pairKey] || 0) + 1;
    }

    // 질문자 봇은 직접 본 카드 소유자를 즉시 기억!
    if (next.aiMemory[askerIdx]) {
      next.aiMemory[askerIdx].knownOwner[cardId] = refuterIdx;
      if (next.aiMemory[askerIdx].diff === 'hard') {
        propagateConstraints(next.aiMemory[askerIdx], pCount);
      }
    }

    // 다른 명탐정(hard) 봇들은 간접 제약 조건 { holderIdx, cards } 추가 후 역추론!
    for (const [bKey, bMem] of Object.entries(next.aiMemory)) {
      const bIdx = Number(bKey);
      if (bIdx === askerIdx || bIdx === refuterIdx) continue;
      if (bMem.diff === 'hard') {
        bMem.constraints.push({ holderIdx: refuterIdx, cards: trio.slice() });
        propagateConstraints(bMem, pCount);
      }
    }

    const refuter = next.players[refuterIdx];
    const asker = next.players[askerIdx];
    appendLog(next, 'refute', `🃏 ${refuter.name}님이 ${asker.name}님에게 반박 카드 1장을 보여줬습니다.`);

    // 질문자가 사람이라면 카드 뒤집기 빛 연출 팝업을 위해 REFUTE_REVEAL 단계 거침
    next.phase = asker.isBot ? 'TURN_END' : 'REFUTE_REVEAL';
    next.seq++;
    return next;
  }

  function acknowledgeRefutation(state) {
    if (state.status !== 'playing' || state.phase !== 'REFUTE_REVEAL') return null;
    const next = cloneDeep(state);
    next.phase = 'TURN_END';
    next.seq++;
    return next;
  }

  function skipSuggestion(state) {
    if (state.status !== 'playing' || state.phase !== 'SUGGEST') return null;
    const next = cloneDeep(state);
    next.phase = 'TURN_END';
    next.seq++;
    return next;
  }

  /* ================= 최종 지목 (Accusation) ================= */
  function makeAccusation(state, data, suspectId, weaponId, roomId) {
    if (state.status !== 'playing') return null;
    const reg = buildRegistry(data, state.mode);
    const next = cloneDeep(state);
    const pIdx = next.turnIndex;
    const p = next.players[pIdx];
    if (!p || p.eliminated) return null;

    const sCard = reg.cardsById[suspectId];
    const wCard = reg.cardsById[weaponId];
    const rCard = reg.cardsById[roomId];
    if (!sCard || !wCard || !rCard) return null;

    const isCorrect = (
      suspectId === next.solution.suspect &&
      weaponId === next.solution.weapon &&
      roomId === next.solution.room
    );

    appendLog(
      next,
      'accuse',
      `⚖️ ${p.name} 최종 지목: [${sCard.shortName} · ${wCard.shortName} · ${rCard.shortName}]`
    );

    if (isCorrect) {
      next.status = 'finished';
      next.winnerIdx = pIdx;
      next.winReason = `진범(${sCard.name}) · 도구(${wCard.name}) · 장소(${rCard.name}) 완벽 적중!`;
      next.activeSuggestion = null;
      appendLog(next, 'win', `🏆 ${p.name} 사건 해결! 황금 도토리 푸딩을 되찾았습니다!`);
      next.seq++;
      return next;
    }

    // 오답 -> 탈락 처리 (반박 카드 제시는 계속 참여!)
    p.eliminated = true;
    p.status = 'eliminated';
    next.activeSuggestion = null;
    appendLog(next, 'elim', `❌ 추리 실패! ${p.name}님은 수사에서 탈락했습니다. (반박은 계속 참여)`);

    const aliveIndices = next.players
      .map((pl, idx) => (!pl.eliminated ? idx : -1))
      .filter(idx => idx >= 0);

    if (aliveIndices.length === 1) {
      const survivorIdx = aliveIndices[0];
      next.status = 'finished';
      next.winnerIdx = survivorIdx;
      next.winReason = `다른 탐정들이 모두 탈락하여 ${next.players[survivorIdx].name}님이 최후 승리!`;
      appendLog(next, 'win', `🏆 최후의 탐정 ${next.players[survivorIdx].name} 승리!`);
      next.seq++;
      return next;
    }

    if (aliveIndices.length === 0) {
      next.status = 'finished';
      next.winnerIdx = -1;
      next.winReason = '모든 탐정이 탈락해 범인이 푸딩을 들고 도망쳤습니다!';
      next.seq++;
      return next;
    }

    return advanceToNextTurn(next, data);
  }

  /* ================= 턴 종료 & 다음 활성 플레이어 전환 ================= */
  function advanceToNextTurn(state, data) {
    const next = cloneDeep(state);
    const pCount = next.players.length;
    const reg = buildRegistry(data, next.mode);

    // 이전 턴 플레이어는 탈락이 아니라면 'waiting' 상태로 전환
    const prevP = next.players[next.turnIndex];
    if (prevP && !prevP.eliminated) prevP.status = 'waiting';

    let nextIdx = next.turnIndex;
    for (let step = 1; step <= pCount; step++) {
      const cand = (next.turnIndex + step) % pCount;
      if (!next.players[cand].eliminated) {
        nextIdx = cand;
        break;
      }
    }

    next.turnIndex = nextIdx;
    next.turnNumber = (next.turnNumber || 1) + 1;
    next.players[nextIdx].status = 'active';
    next.diceValue = null;
    next.dicePair = null;
    next.activeSuggestion = null;

    if (next.mode === 'quick') {
      next.phase = 'MOVE';
      next.reachable = getReachableTargets(data, next, nextIdx, 1);
    } else {
      next.phase = 'ROLL_OR_PORTAL';
      next.reachable = { tiles: [], rooms: [] };
    }

    const cur = next.players[nextIdx];
    const det = reg.detectivesById[cur.detectiveId];
    appendLog(next, 'turn', `${det ? det.icon : '🔎'} ${cur.name}님의 차례입니다.`);
    next.seq++;
    return next;
  }

  function endTurn(state, data) {
    if (state.status !== 'playing') return null;
    if (state.phase !== 'TURN_END' && state.phase !== 'SUGGEST' && state.phase !== 'MOVE' && state.phase !== 'ROLL_OR_PORTAL') {
      return null;
    }
    return advanceToNextTurn(state, data);
  }

  /* ================= 3단계 봇 AI 턴 의사결정 ================= */
  function computeBotAction(state, data, rng) {
    if (state.status !== 'playing') return null;
    const rand = rng || Math.random;
    const pIdx = state.turnIndex;
    const p = state.players[pIdx];
    if (!p || !p.isBot || p.eliminated) return null;

    const reg = buildRegistry(data, state.mode);
    const bMem = state.aiMemory[pIdx] || { diff: p.botDiff || 'normal', knownOwner: {}, notOwned: {}, constraints: [] };
    if (bMem.diff === 'hard') propagateConstraints(bMem, state.players.length);

    const { unknownSuspects, unknownWeapons, unknownRooms } = getBotUnknownCandidates(reg, bMem);
    const totalCombos = unknownSuspects.length * unknownWeapons.length * unknownRooms.length;

    // 1. 정답 확정 시 최종 지목! (초보 봇은 가끔 2개 남았을 때 성급하게 지목할 수도 있음)
    if (totalCombos === 1) {
      return {
        type: 'ACCUSE',
        suspect: unknownSuspects[0],
        weapon: unknownWeapons[0],
        room: unknownRooms[0]
      };
    }
    if (bMem.diff === 'easy' && totalCombos === 2 && rand() < 0.25) {
      return {
        type: 'ACCUSE',
        suspect: pick(unknownSuspects, rand),
        weapon: pick(unknownWeapons, rand),
        room: pick(unknownRooms, rand)
      };
    }

    // 2. 일반 모드 ROLL_OR_PORTAL 단계
    if (state.phase === 'ROLL_OR_PORTAL') {
      const portalDest = canUsePortal(data, state, pIdx);
      if (portalDest) {
        const wantPortal = unknownRooms.includes(portalDest)
          ? (bMem.diff === 'easy' ? rand() < 0.55 : rand() < 0.88)
          : (bMem.diff === 'hard' && rand() < 0.15);
        if (wantPortal) return { type: 'PORTAL' };
      }
      return { type: 'ROLL' };
    }

    // 3. MOVE 단계 (방 또는 복도 선택)
    if (state.phase === 'MOVE') {
      const reach = state.reachable || { tiles: [], rooms: [] };
      if (reach.rooms.length > 0) {
        const wantedRooms = reach.rooms.filter(id => unknownRooms.includes(id));
        if (wantedRooms.length > 0) {
          return { type: 'MOVE_ROOM', roomId: pick(wantedRooms, rand) };
        }
        // 미확인 방이 도달 범위에 없어도, 퀵 모드거나 일반 모드에서 방에 들어가 추리하면 용의자/도구를 좁힐 수 있음!
        if (state.mode === 'quick' || bMem.diff !== 'easy' || rand() < 0.7) {
          return { type: 'MOVE_ROOM', roomId: pick(reach.rooms, rand) };
        }
      }
      // 복도 이동: 목표(미확인 방 입구)에 가장 가까운 칸으로 이동!
      if (reach.tiles.length > 0) {
        const targetRoomIds = unknownRooms.length > 0 ? unknownRooms : reg.rooms.map(r => r.id);
        const targetEntries = [];
        for (const rid of targetRoomIds) {
          const rm = reg.roomsById[rid];
          if (rm && rm.entries) {
            for (const ent of rm.entries) targetEntries.push(ent);
          }
        }
        let bestTile = reach.tiles[0];
        let bestDist = Infinity;
        for (const [tr, tc] of reach.tiles) {
          let minD = Infinity;
          for (const [er, ec] of targetEntries) {
            const d = Math.abs(tr - er) + Math.abs(tc - ec);
            if (d < minD) minD = d;
          }
          const jitter = bMem.diff === 'easy' ? rand() * 5 : (bMem.diff === 'normal' ? rand() * 1.5 : rand() * 0.25);
          if (minD + jitter < bestDist) {
            bestDist = minD + jitter;
            bestTile = [tr, tc];
          }
        }
        return { type: 'MOVE_TILE', r: bestTile[0], c: bestTile[1] };
      }
      return { type: 'END_TURN' };
    }

    // 4. SUGGEST 단계 (현재 방에서 용의자 + 도구 조합)
    if (state.phase === 'SUGGEST') {
      const allS = reg.suspects.map(x => x.id);
      const allW = reg.weapons.map(x => x.id);

      let chosenS;
      let chosenW;

      if (bMem.diff === 'hard') {
        // 명탐정: 미확인 카드 우선 + 이미 확정된 카테고리는 내 손패 카드로 블러핑해 남은 미확인 1장을 정확히 핀포인트!
        if (unknownSuspects.length > 1) {
          chosenS = pick(unknownSuspects, rand);
        } else {
          const ownS = p.hand.filter(id => reg.cardsById[id] && reg.cardsById[id].category === 'suspect');
          chosenS = (ownS.length > 0 && rand() < 0.7) ? pick(ownS, rand) : pick(unknownSuspects.length ? unknownSuspects : allS, rand);
        }
        if (unknownWeapons.length > 1) {
          chosenW = pick(unknownWeapons, rand);
        } else {
          const ownW = p.hand.filter(id => reg.cardsById[id] && reg.cardsById[id].category === 'weapon');
          chosenW = (ownW.length > 0 && rand() < 0.7) ? pick(ownW, rand) : pick(unknownWeapons.length ? unknownWeapons : allW, rand);
        }
      } else if (bMem.diff === 'normal') {
        chosenS = pick(unknownSuspects.length ? unknownSuspects : allS, rand);
        chosenW = pick(unknownWeapons.length ? unknownWeapons : allW, rand);
      } else {
        // 초보 탐정: 가끔(25%) 이미 아는 카드를 또 물어보는 허당 플레이
        chosenS = (unknownSuspects.length && rand() > 0.25) ? pick(unknownSuspects, rand) : pick(allS, rand);
        chosenW = (unknownWeapons.length && rand() > 0.25) ? pick(unknownWeapons, rand) : pick(allW, rand);
      }

      return { type: 'SUGGEST', suspect: chosenS, weapon: chosenW };
    }

    // 5. TURN_END
    return { type: 'END_TURN' };
  }

  return {
    buildRegistry,
    isCorridorTile,
    canUsePortal,
    getReachableTargets,
    createGameState,
    rollDice,
    usePortal,
    moveToTile,
    moveToRoom,
    makeSuggestion,
    chooseBotRefuteCard,
    submitRefutation,
    acknowledgeRefutation,
    skipSuggestion,
    makeAccusation,
    endTurn,
    computeBotAction,
    getBotUnknownCandidates,
    propagateConstraints
  };
}));

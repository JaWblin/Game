/* ============================================================================
 * 흥루 (Heung-Clue) v3 — 순수 게임 규칙 엔진 + 3단계 추론 AI
 * - 반시계 방향 1명씩 순차 반박(카드 제시 / 없음 직접 패스)
 * - 초기 브리핑(PREP_PAUSE) + 응답마다 정리(REFUTE_STEP_PAUSE) + 추리 후 정리(ROUND_PAUSE)
 * - 4~6인 균등 분배 + 남는 카드 전체 공개 + 포탈 이동 + 3단계 AI(초보/중급/명탐정)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HeunglueEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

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

  function resolvePauseSec(data, presetId) {
    const presets = (data && data.pausePresets) || [
      { id: 'fast', stepSec: 4, roundSec: 7, prepSec: 15 },
      { id: 'normal', stepSec: 6, roundSec: 12, prepSec: 20 },
      { id: 'relaxed', stepSec: 10, roundSec: 18, prepSec: 25 },
      { id: 'leisure', stepSec: 15, roundSec: 25, prepSec: 30 }
    ];
    const found = presets.find(p => p.id === presetId) || presets[1] || { id: 'normal', stepSec: 6, roundSec: 12, prepSec: 20 };
    return {
      stepSec: found.stepSec || 6,
      roundSec: found.roundSec || 12,
      prepSec: found.prepSec || 20,
      presetId: found.id
    };
  }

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

    if (state.mode === 'quick') {
      const curRoomId = p.pos && p.pos.type === 'room' ? p.pos.id : null;
      const rooms = reg.rooms.map(r => r.id).filter(id => id !== curRoomId);
      return { tiles: [], rooms };
    }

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
      if (d === 0) continue;
      if (occupiedTiles.has(k)) continue;
      const [r, c] = k.split(',').map(Number);
      tiles.push([r, c]);
    }

    return { tiles, rooms: Array.from(reachableRooms) };
  }

  function createAIMemory(reg, players, publicCards) {
    const mem = {};
    players.forEach((p, idx) => {
      if (!p.isBot) return;
      const knownOwner = {};
      for (const cid of publicCards) knownOwner[cid] = -2;
      for (const cid of p.hand) knownOwner[cid] = idx;
      mem[idx] = {
        diff: p.botDiff || 'normal',
        knownOwner,
        notOwned: {},
        constraints: [],
        shownCounts: {},
        shownTo: {}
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

  function propagateConstraints(botMem) {
    if (!botMem || botMem.diff !== 'hard') return;
    let changed = true;
    let guard = 0;
    while (changed && guard++ < 25) {
      changed = false;
      const remaining = [];
      for (const con of botMem.constraints) {
        const h = con.holderIdx;
        if (con.cards.some(cid => botMem.knownOwner[cid] === h)) continue;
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
    }
  }

  function getBotUnknownCandidates(reg, botMem) {
    const unknownSuspects = reg.suspects.map(x => x.id).filter(id => botMem.knownOwner[id] === undefined);
    const unknownWeapons = reg.weapons.map(x => x.id).filter(id => botMem.knownOwner[id] === undefined);
    const unknownRooms = reg.rooms.map(x => x.id).filter(id => botMem.knownOwner[id] === undefined);
    return { unknownSuspects, unknownWeapons, unknownRooms };
  }

  function appendLog(state, type, text, cards) {
    const entry = { turn: state.turnNumber, type, text };
    if (Array.isArray(cards) && cards.length) entry.cards = cards.slice();
    state.logs.push(entry);
    if (state.logs.length > 90) state.logs.shift();
  }

  function createGameState(data, config, rng) {
    const mode = config.mode === 'quick' ? 'quick' : 'classic';
    const reg = buildRegistry(data, mode);
    const rawPlayers = (config.players || []).slice().sort((a, b) => {
      const sa = typeof a.seatIndex === 'number' ? a.seatIndex : 99;
      const sb = typeof b.seatIndex === 'number' ? b.seatIndex : 99;
      return sa - sb;
    });
    if (rawPlayers.length < 4 || rawPlayers.length > 6) {
      throw new Error(`흥루는 4~6인 게임입니다. (현재 ${rawPlayers.length}명)`);
    }

    const pause = resolvePauseSec(data, config.pausePreset || 'normal');
    const now = typeof config.nowMs === 'number' ? config.nowMs : Date.now();
    const skipPrep = !!config.skipPrep;
    const solSuspect = pick(reg.suspects, rng).id;
    const solWeapon = pick(reg.weapons, rng).id;
    const solRoom = pick(reg.rooms, rng).id;
    const solution = { suspect: solSuspect, weapon: solWeapon, room: solRoom };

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
        seatIndex: typeof rp.seatIndex === 'number' ? rp.seatIndex : idx,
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
        text: `🍮 사건 발생! ${pCount}명에게 각 ${perPlayer}장씩 균등 분배${publicCards.length ? ` · 공개 증거 ${publicCards.length}장` : ''} (반시계 방향 진행)`,
        cards: publicCards.slice()
      }
    ];
    if (skipPrep) {
      logs.push({
        turn: 1,
        type: 'turn',
        text: `${firstDet ? firstDet.icon : '🔎'} ${players[0].name}님의 차례가 시작되었습니다.`
      });
    }

    return {
      mode,
      timerSec: typeof config.timerSec === 'number' ? config.timerSec : (mode === 'quick' ? 30 : 45),
      pausePreset: pause.presetId,
      pauseStepSec: pause.stepSec,
      pauseRoundSec: pause.roundSec,
      pausePrepSec: pause.prepSec,
      pauseUntil: skipPrep ? 0 : (now + pause.prepSec * 1000),
      pauseDurationSec: skipPrep ? 0 : pause.prepSec,
      status: 'playing',
      phase: skipPrep ? (mode === 'classic' ? 'ROLL_OR_PORTAL' : 'MOVE') : 'PREP_PAUSE',
      turnNumber: 1,
      turnIndex: 0,
      diceValue: 0,
      dicePair: [],
      reachable: (skipPrep && mode === 'quick')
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
  }

  function rollDice(state, data, rng) {
    if (state.status !== 'playing' || state.mode !== 'classic' || state.phase !== 'ROLL_OR_PORTAL') return null;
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
    appendLog(next, 'dice', `🎲 ${p.name} — 주사위 ${d1} + ${d2} = ${total}`);
    return next;
  }

  function usePortal(state, data) {
    if (state.status !== 'playing' || state.mode !== 'classic' || state.phase !== 'ROLL_OR_PORTAL') return null;
    const destId = canUsePortal(data, state, state.turnIndex);
    if (!destId) return null;

    const next = cloneDeep(state);
    const reg = buildRegistry(data, next.mode);
    const p = next.players[next.turnIndex];
    const destRm = reg.roomsById[destId];
    p.pos = { type: 'room', id: destId, r: null, c: null };
    next.diceValue = 0;
    next.dicePair = [];
    next.reachable = { tiles: [], rooms: [] };
    next.phase = 'SUGGEST';
    next.seq++;

    appendLog(next, 'move', `🌀 ${p.name} — 포탈로 [${destRm.name}] 즉시 이동!`, [destId]);
    return next;
  }

  function moveToTile(state, data, r, c) {
    if (state.status !== 'playing' || state.mode !== 'classic' || state.phase !== 'MOVE') return null;
    const ok = state.reachable && state.reachable.tiles.some(([tr, tc]) => tr === r && tc === c);
    if (!ok) return null;

    const next = cloneDeep(state);
    const p = next.players[next.turnIndex];
    p.pos = { type: 'corridor', r, c, id: null };
    next.reachable = { tiles: [], rooms: [] };
    next.phase = 'TURN_END';
    next.seq++;

    appendLog(next, 'move', `👣 ${p.name} — 복도로 이동`);
    return next;
  }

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

    appendLog(next, 'move', `🚪 ${p.name} — [${rm.name}] 진입`, [roomId]);
    return next;
  }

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

    const sCard = reg.cardsById[suspectId];
    const wCard = reg.cardsById[weaponId];
    const rCard = reg.cardsById[roomId];
    appendLog(
      next,
      'suggest',
      `💬 ${p.name} 추리: ${sCard.shortName} · ${wCard.shortName} · ${rCard.shortName}`,
      trio
    );

    const order = [];
    for (let step = 1; step < pCount; step++) {
      order.push((askerIdx + step) % pCount);
    }
    const firstChecker = order[0];
    const firstMatches = trio.filter(cid => next.players[firstChecker].hand.includes(cid));

    next.activeSuggestion = {
      askerIdx,
      suspect: suspectId,
      weapon: weaponId,
      room: roomId,
      order,
      checkPos: 0,
      currentCheckerIdx: firstChecker,
      currentMatches: firstMatches,
      passedIndices: [],
      refuterIdx: -1,
      shownCardId: '',
      lastEvent: null
    };
    next.phase = 'REFUTE_WAIT';
    next.pauseUntil = 0;
    next.pauseDurationSec = 0;
    next.seq++;
    return next;
  }

  function chooseBotRefuteCard(state, checkerIdx, rng) {
    const sug = state.activeSuggestion;
    if (!sug || sug.currentCheckerIdx !== checkerIdx) return null;
    const matches = sug.currentMatches || [];
    if (!matches.length) return null;
    if (matches.length === 1) return matches[0];

    const rand = rng || Math.random;
    const bot = state.players[checkerIdx];
    const diff = bot.botDiff || 'normal';
    const bMem = state.aiMemory[checkerIdx] || { shownCounts: {}, shownTo: {} };
    const askerIdx = sug.askerIdx;

    if (diff === 'easy') {
      let minShown = Infinity;
      for (const cid of matches) {
        const cnt = bMem.shownCounts[cid] || 0;
        if (cnt < minShown) minShown = cnt;
      }
      const leastShown = matches.filter(cid => (bMem.shownCounts[cid] || 0) === minShown);
      return pick(leastShown, rand);
    }

    if (diff === 'hard') {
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

    const alreadyShown = matches.filter(cid => (bMem.shownCounts[cid] || 0) > 0);
    if (alreadyShown.length > 0 && rand() < 0.65) {
      return pick(alreadyShown, rand);
    }
    return pick(matches, rand);
  }

  function submitRefutationPass(state, data, checkerIdx, nowMs) {
    if (state.status !== 'playing' || state.phase !== 'REFUTE_WAIT' || !state.activeSuggestion) return null;
    const sug = state.activeSuggestion;
    if (sug.currentCheckerIdx !== checkerIdx) return null;
    if (sug.currentMatches && sug.currentMatches.length > 0) return null;

    const next = cloneDeep(state);
    const nsug = next.activeSuggestion;
    const trio = [nsug.suspect, nsug.weapon, nsug.room];
    const now = typeof nowMs === 'number' ? nowMs : Date.now();

    nsug.passedIndices.push(checkerIdx);

    for (const bMem of Object.values(next.aiMemory)) {
      if (bMem.diff === 'easy') continue;
      for (const cid of trio) markNotOwned(bMem, cid, checkerIdx);
      if (bMem.diff === 'hard') propagateConstraints(bMem);
    }

    const checker = next.players[checkerIdx];
    appendLog(next, 'pass', `↳ ${checker.name}님: 제출할 카드 없음 (패스)`);

    const hasNext = (nsug.checkPos + 1) < nsug.order.length;
    if (hasNext) {
      nsug.lastEvent = { type: 'pass', actorIdx: checkerIdx };
      next.phase = 'REFUTE_STEP_PAUSE';
      next.pauseDurationSec = next.pauseStepSec || 6;
      next.pauseUntil = now + next.pauseDurationSec * 1000;
    } else {
      appendLog(next, 'norefute', `❗ 아무도 반박하지 못했습니다!`, trio);
      nsug.lastEvent = { type: 'norefute', actorIdx: checkerIdx };
      next.phase = 'ROUND_PAUSE';
      next.pauseDurationSec = next.pauseRoundSec || 12;
      next.pauseUntil = now + next.pauseDurationSec * 1000;
    }
    next.seq++;
    return next;
  }

  function submitRefutationCard(state, data, checkerIdx, cardId, nowMs) {
    if (state.status !== 'playing' || state.phase !== 'REFUTE_WAIT' || !state.activeSuggestion) return null;
    const sug = state.activeSuggestion;
    if (sug.currentCheckerIdx !== checkerIdx) return null;
    if (!sug.currentMatches || !sug.currentMatches.includes(cardId)) return null;

    const next = cloneDeep(state);
    const nsug = next.activeSuggestion;
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const askerIdx = nsug.askerIdx;
    const trio = [nsug.suspect, nsug.weapon, nsug.room];

    nsug.refuterIdx = checkerIdx;
    nsug.shownCardId = cardId;
    nsug.lastEvent = { type: 'refute', actorIdx: checkerIdx };

    if (next.aiMemory[checkerIdx]) {
      const rMem = next.aiMemory[checkerIdx];
      rMem.shownCounts[cardId] = (rMem.shownCounts[cardId] || 0) + 1;
      const pk = `${askerIdx}:${cardId}`;
      rMem.shownTo[pk] = (rMem.shownTo[pk] || 0) + 1;
    }
    if (next.aiMemory[askerIdx]) {
      next.aiMemory[askerIdx].knownOwner[cardId] = checkerIdx;
      if (next.aiMemory[askerIdx].diff === 'hard') propagateConstraints(next.aiMemory[askerIdx]);
    }
    for (const [bKey, bMem] of Object.entries(next.aiMemory)) {
      const bIdx = Number(bKey);
      if (bIdx === askerIdx || bIdx === checkerIdx) continue;
      if (bMem.diff === 'hard') {
        bMem.constraints.push({ holderIdx: checkerIdx, cards: trio.slice() });
        propagateConstraints(bMem);
      }
    }

    const refuter = next.players[checkerIdx];
    const asker = next.players[askerIdx];
    appendLog(next, 'refute', `✨ ${refuter.name}님이 ${asker.name}님에게 3장 중 1장을 제시했습니다!`, trio);

    next.phase = 'ROUND_PAUSE';
    next.pauseDurationSec = next.pauseRoundSec || 12;
    next.pauseUntil = now + next.pauseDurationSec * 1000;
    next.seq++;
    return next;
  }

  function advanceAfterPause(state, data) {
    if (state.status !== 'playing') return null;

    if (state.phase === 'PREP_PAUSE') {
      const next = cloneDeep(state);
      const reg = buildRegistry(data, next.mode);
      next.pauseUntil = 0;
      next.pauseDurationSec = 0;
      if (next.mode === 'quick') {
        next.phase = 'MOVE';
        next.reachable = { tiles: [], rooms: reg.rooms.map(r => r.id) };
      } else {
        next.phase = 'ROLL_OR_PORTAL';
        next.reachable = { tiles: [], rooms: [] };
      }
      const firstP = next.players[next.turnIndex];
      const firstDet = firstP ? reg.detectivesById[firstP.detectiveId] : null;
      appendLog(next, 'turn', `${firstDet ? firstDet.icon : '🔎'} ${firstP ? firstP.name : ''}님의 1턴이 시작되었습니다!`);
      next.seq++;
      return next;
    }

    if (state.phase === 'REFUTE_STEP_PAUSE' && state.activeSuggestion) {
      const next = cloneDeep(state);
      const nsug = next.activeSuggestion;
      const nextPos = nsug.checkPos + 1;
      if (nextPos >= nsug.order.length) {
        return advanceToNextTurn(next, data);
      }
      const nextChecker = nsug.order[nextPos];
      const trio = [nsug.suspect, nsug.weapon, nsug.room];
      nsug.checkPos = nextPos;
      nsug.currentCheckerIdx = nextChecker;
      nsug.currentMatches = trio.filter(cid => next.players[nextChecker].hand.includes(cid));
      next.phase = 'REFUTE_WAIT';
      next.pauseUntil = 0;
      next.pauseDurationSec = 0;
      next.seq++;
      return next;
    }

    if (state.phase === 'ROUND_PAUSE') {
      return advanceToNextTurn(state, data);
    }

    return null;
  }

  function skipSuggestion(state) {
    if (state.status !== 'playing' || state.phase !== 'SUGGEST') return null;
    const next = cloneDeep(state);
    next.phase = 'TURN_END';
    next.seq++;
    return next;
  }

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
      `⚖️ ${p.name} 최종 지목: ${sCard.shortName} · ${wCard.shortName} · ${rCard.shortName}`,
      [suspectId, weaponId, roomId]
    );

    if (isCorrect) {
      next.status = 'finished';
      next.winnerIdx = pIdx;
      next.winReason = `진범(${sCard.name}) · 도구(${wCard.name}) · 장소(${rCard.name}) 완벽 적중!`;
      next.activeSuggestion = null;
      next.pauseUntil = 0;
      appendLog(next, 'win', `🏆 ${p.name} 사건 해결! 황금 도토리 푸딩을 되찾았습니다!`);
      next.seq++;
      return next;
    }

    p.eliminated = true;
    p.status = 'eliminated';
    next.activeSuggestion = null;
    next.pauseUntil = 0;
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

  function advanceToNextTurn(state, data) {
    const next = cloneDeep(state);
    const pCount = next.players.length;
    const reg = buildRegistry(data, next.mode);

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
    next.diceValue = 0;
    next.dicePair = [];
    next.activeSuggestion = null;
    next.pauseUntil = 0;
    next.pauseDurationSec = 0;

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
    return advanceToNextTurn(state, data);
  }

  function computeBotAction(state, data, rng) {
    if (state.status !== 'playing') return null;
    const rand = rng || Math.random;
    const pIdx = state.turnIndex;
    const p = state.players[pIdx];
    if (!p || !p.isBot || p.eliminated) return null;

    const reg = buildRegistry(data, state.mode);
    const bMem = state.aiMemory[pIdx] || { diff: p.botDiff || 'normal', knownOwner: {}, notOwned: {}, constraints: [] };
    if (bMem.diff === 'hard') propagateConstraints(bMem);

    const { unknownSuspects, unknownWeapons, unknownRooms } = getBotUnknownCandidates(reg, bMem);
    const totalCombos = unknownSuspects.length * unknownWeapons.length * unknownRooms.length;

    if (totalCombos === 1) {
      return { type: 'ACCUSE', suspect: unknownSuspects[0], weapon: unknownWeapons[0], room: unknownRooms[0] };
    }
    if (bMem.diff === 'easy' && totalCombos === 2 && rand() < 0.25) {
      return { type: 'ACCUSE', suspect: pick(unknownSuspects, rand), weapon: pick(unknownWeapons, rand), room: pick(unknownRooms, rand) };
    }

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

    if (state.phase === 'MOVE') {
      const reach = state.reachable || { tiles: [], rooms: [] };
      if (reach.rooms.length > 0) {
        const wantedRooms = reach.rooms.filter(id => unknownRooms.includes(id));
        if (wantedRooms.length > 0) return { type: 'MOVE_ROOM', roomId: pick(wantedRooms, rand) };
        if (state.mode === 'quick' || bMem.diff !== 'easy' || rand() < 0.7) {
          return { type: 'MOVE_ROOM', roomId: pick(reach.rooms, rand) };
        }
      }
      if (reach.tiles.length > 0) {
        const targetRoomIds = unknownRooms.length > 0 ? unknownRooms : reg.rooms.map(r => r.id);
        const targetEntries = [];
        for (const rid of targetRoomIds) {
          const rm = reg.roomsById[rid];
          if (rm && rm.entries) for (const ent of rm.entries) targetEntries.push(ent);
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

    if (state.phase === 'SUGGEST') {
      const allS = reg.suspects.map(x => x.id);
      const allW = reg.weapons.map(x => x.id);
      let chosenS, chosenW;

      if (bMem.diff === 'hard') {
        if (unknownSuspects.length > 1) chosenS = pick(unknownSuspects, rand);
        else {
          const ownS = p.hand.filter(id => reg.cardsById[id] && reg.cardsById[id].category === 'suspect');
          chosenS = (ownS.length > 0 && rand() < 0.7) ? pick(ownS, rand) : pick(unknownSuspects.length ? unknownSuspects : allS, rand);
        }
        if (unknownWeapons.length > 1) chosenW = pick(unknownWeapons, rand);
        else {
          const ownW = p.hand.filter(id => reg.cardsById[id] && reg.cardsById[id].category === 'weapon');
          chosenW = (ownW.length > 0 && rand() < 0.7) ? pick(ownW, rand) : pick(unknownWeapons.length ? unknownWeapons : allW, rand);
        }
      } else if (bMem.diff === 'normal') {
        chosenS = pick(unknownSuspects.length ? unknownSuspects : allS, rand);
        chosenW = pick(unknownWeapons.length ? unknownWeapons : allW, rand);
      } else {
        chosenS = (unknownSuspects.length && rand() > 0.25) ? pick(unknownSuspects, rand) : pick(allS, rand);
        chosenW = (unknownWeapons.length && rand() > 0.25) ? pick(unknownWeapons, rand) : pick(allW, rand);
      }
      return { type: 'SUGGEST', suspect: chosenS, weapon: chosenW };
    }

    return { type: 'END_TURN' };
  }

  return {
    resolvePauseSec,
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
    submitRefutationPass,
    submitRefutationCard,
    submitRefutation: submitRefutationCard,
    advanceAfterPause,
    skipCurrentPause: advanceAfterPause,
    skipSuggestion,
    makeAccusation,
    endTurn,
    computeBotAction,
    getBotUnknownCandidates,
    propagateConstraints
  };
}));

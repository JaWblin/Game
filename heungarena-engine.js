/* ==========================================================================
   흥 아레나 (HEUNG ARENA) - 클래식(2~4인) & 듀얼(2인) 공식 룰 엔진
   - 순수 상태 기반 설계 (멀티플레이 Firebase 직렬화 / AI 시뮬레이션 / 고정 시드 튜토리얼 완벽 호환)
   ========================================================================== */
(function (global) {
  'use strict';

  const Data = global.HeungArenaData;
  const ELEMENTS = Data.ELEMENTS;
  const ALL_CORES = ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism', 'sun'];

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function shuffle(arr, rng) {
    const a = arr.slice();
    const rand = rng || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function emptyCoreMap() {
    return { frost: 0, mystic: 0, nature: 0, flame: 0, shadow: 0, prism: 0, sun: 0 };
  }

  function getPlayerBonuses(player) {
    const b = { frost: 0, mystic: 0, nature: 0, flame: 0, shadow: 0 };
    (player.cards || []).forEach(c => {
      const col = c.bonus === 'wild' ? c.assignedBonus : c.bonus;
      if (col && b[col] !== undefined) {
        b[col] += (c.bonusCount || 1);
      }
    });
    return b;
  }

  function getTotalColorBonuses(player) {
    const b = getPlayerBonuses(player);
    return ELEMENTS.reduce((s, el) => s + b[el], 0);
  }

  function getPlayerPoints(player) {
    let pts = 0;
    (player.cards || []).forEach(c => { pts += (c.points || 0); });
    (player.guardians || []).forEach(g => { pts += (g.points || 0); });
    return pts;
  }

  function getPlayerCrowns(player) {
    let cr = 0;
    (player.cards || []).forEach(c => { cr += (c.crowns || 0); });
    return cr;
  }

  function getColorPointsMap(player) {
    const m = { frost: 0, mystic: 0, nature: 0, flame: 0, shadow: 0 };
    (player.cards || []).forEach(c => {
      const col = c.bonus === 'wild' ? c.assignedBonus : c.bonus;
      if (col && m[col] !== undefined) {
        m[col] += (c.points || 0);
      }
    });
    return m;
  }

  function getMaxSingleColorPoints(player) {
    const m = getColorPointsMap(player);
    return Math.max(0, ...ELEMENTS.map(el => m[el]));
  }

  function getTotalCores(player) {
    const c = player.cores || {};
    return ALL_CORES.reduce((s, k) => s + (c[k] || 0), 0);
  }

  function getNonSunCoreTotal(player) {
    const c = player.cores || {};
    return ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism'].reduce((s, k) => s + (c[k] || 0), 0);
  }

  // 카드 제작 비용 계산 (공식 룰: 속성 동조 카드는 보유 색깔 보너스 0개 시 구매 불가!)
  function calcPayment(player, card) {
    if (!card) return { canBuy: false, reason: '카드가 없습니다.' };
    if (card.ability === 'wild' && getTotalColorBonuses(player) <= 0) {
      return { canBuy: false, reason: '보유한 속성 보너스가 1개 이상 있어야 속성 동조 카드를 제작할 수 있습니다.' };
    }

    const bonuses = getPlayerBonuses(player);
    const cores = player.cores || emptyCoreMap();
    const pay = emptyCoreMap();
    let sunNeeded = 0;

    for (const key of ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism']) {
      const req = (card.cost && card.cost[key]) || 0;
      if (req <= 0) continue;
      const disc = key === 'prism' ? 0 : (bonuses[key] || 0);
      const afterDisc = Math.max(0, req - disc);
      const have = cores[key] || 0;
      if (have >= afterDisc) {
        pay[key] = afterDisc;
      } else {
        pay[key] = have;
        sunNeeded += (afterDisc - have);
      }
    }

    if (sunNeeded > (cores.sun || 0)) {
      return { canBuy: false, pay, sunNeeded, reason: '코어가 부족합니다.' };
    }
    pay.sun = sunNeeded;
    return { canBuy: true, pay, sunNeeded };
  }

  function pushLog(state, text, tag) {
    state.logs = state.logs || [];
    state.logs.push({
      id: (state.logSeq = (state.logSeq || 0) + 1),
      text,
      tag: tag || 'info',
      ts: Date.now()
    });
    if (state.logs.length > 40) state.logs = state.logs.slice(-40);
  }

  function addEvent(state, type, payload) {
    state.eventSeq = (state.eventSeq || 0) + 1;
    state.lastEvent = Object.assign({ seq: state.eventSeq, type, ts: Date.now() }, payload || {});
  }

  // =========================================================================
  // 1) 초기 게임 상태 생성 (클래식 2~4인 / 듀얼 2인)
  // =========================================================================
  function createInitialGameState(opts) {
    const mode = opts.mode === 'duel' ? 'duel' : 'classic';
    const timeLimit = typeof opts.timeLimit === 'number' ? opts.timeLimit : 60;
    const rawPlayers = opts.players || [];
    const players = rawPlayers.map((p, idx) => ({
      idx,
      uid: p.uid || `p${idx}`,
      name: p.name || `플레이어 ${idx + 1}`,
      avatarId: typeof p.avatarId === 'number' ? p.avatarId : idx,
      isBot: !!p.isBot,
      botLevel: p.botLevel || 'normal',
      cores: emptyCoreMap(),
      cards: [],
      reserved: [], // { card, hidden: boolean }
      guardians: [],
      privileges: 0,
      guardiansClaimed: 0
    }));

    const state = {
      mode,
      phase: 'playing',
      round: 1,
      turnIndex: 0,
      turnSeq: 1,
      turnStartedAt: Date.now(),
      timeLimit,
      players,
      decks: { 1: [], 2: [], 3: [] },
      market: { 1: [], 2: [], 3: [] },
      guardians: [],
      bank: emptyCoreMap(),
      // 듀얼 전용
      grid: [],           // 길이 25 (null 또는 코어 키 문자열)
      bag: [],            // 듀얼 리필용 코어 주머니
      privilegesPool: 0,
      mainActionDone: false,
      extraTurn: false,
      // 공통
      finalRound: false,
      winnerIndices: [],
      winReason: '',
      pendingQueue: [],
      logs: [],
      logSeq: 0,
      eventSeq: 0,
      lastEvent: null
    };

    if (mode === 'classic') {
      const n = players.length;
      const baseCnt = n === 2 ? 4 : (n === 3 ? 5 : 7);
      ELEMENTS.forEach(el => { state.bank[el] = baseCnt; });
      state.bank.sun = 5;
      state.bank.prism = 0;

      const allCards = Data.buildClassicCards();
      [1, 2, 3].forEach(t => {
        const tierDeck = shuffle(allCards.filter(c => c.tier === t));
        state.market[t] = tierDeck.splice(0, 4);
        state.decks[t] = tierDeck;
      });
      state.guardians = shuffle(Data.CLASSIC_GUARDIANS).slice(0, n + 1).map(g => clone(g));
      pushLog(state, `⚔️ 클래식 모드 시작! (${n}인 대전 · 목표 15점)`, 'system');
    } else {
      // 듀얼 모드 (2인 전용)
      const allCards = Data.buildDuelCards();
      const visibleCounts = { 1: 5, 2: 4, 3: 3 };
      [1, 2, 3].forEach(t => {
        const tierDeck = shuffle(allCards.filter(c => c.tier === t));
        state.market[t] = tierDeck.splice(0, visibleCounts[t]);
        state.decks[t] = tierDeck;
      });
      state.guardians = Data.DUEL_GUARDIANS.map(g => clone(g));

      // 25개 코어 5×5 나선형 초기 배치
      const initialCores = [];
      ELEMENTS.forEach(el => { for (let k = 0; k < 4; k++) initialCores.push(el); });
      initialCores.push('prism', 'prism', 'sun', 'sun', 'sun');
      const shuffledCores = shuffle(initialCores);
      state.grid = new Array(25).fill(null);
      Data.DUEL_SPIRAL_COORDS.forEach(([r, c], idx) => {
        state.grid[r * 5 + c] = shuffledCores[idx] || null;
      });
      state.bag = [];

      // 축복 인장 총 3개 고정: 후공(players[1])에게 1개 지급, 공용 풀 2개
      state.privilegesPool = 2;
      if (state.players[1]) state.players[1].privileges = 1;
      pushLog(state, `⚔️ 듀얼 모드 시작! 후공 ${state.players[1] ? state.players[1].name : ''}에게 축복 인장 1개 지급`, 'system');
    }

    return state;
  }

  // =========================================================================
  // 2) 듀얼 5×5 그리드 직선 인접 1~3개 유효성 판정
  // =========================================================================
  function isValidDuelGridSelection(grid, indices) {
    if (!Array.isArray(indices) || indices.length < 1 || indices.length > 3) return false;
    const uniq = Array.from(new Set(indices));
    if (uniq.length !== indices.length) return false;

    for (const idx of uniq) {
      if (idx < 0 || idx >= 25) return false;
      const core = grid[idx];
      if (!core || core === 'sun') return false; // 빈칸·태양 코어 불가!
    }
    if (uniq.length === 1) return true;

    const coords = uniq.map(i => ({ i, r: Math.floor(i / 5), c: i % 5 }));
    coords.sort((a, b) => (a.r - b.r) || (a.c - b.c));

    const dr = coords[1].r - coords[0].r;
    const dc = coords[1].c - coords[0].c;
    // 인접 1칸 조건: |dr| <= 1, |dc| <= 1, 둘 다 0은 불가
    if (Math.abs(dr) > 1 || Math.abs(dc) > 1 || (dr === 0 && dc === 0)) return false;

    if (coords.length === 3) {
      const dr2 = coords[2].r - coords[1].r;
      const dc2 = coords[2].c - coords[1].c;
      if (dr2 !== dr || dc2 !== dc) return false;
    }
    return true;
  }

  // 현재 선택한 그리드 칸들 기준으로 다음에 추가 클릭 가능한 유효 칸 목록 반환 (UI 하이라이트용)
  function getNextValidDuelCells(grid, selectedIndices) {
    const sel = Array.isArray(selectedIndices) ? selectedIndices : [];
    const valid = [];
    if (sel.length >= 3) return valid;
    for (let i = 0; i < 25; i++) {
      if (sel.includes(i)) continue;
      if (!grid[i] || grid[i] === 'sun') continue;
      if (isValidDuelGridSelection(grid, sel.concat(i))) {
        valid.push(i);
      }
    }
    return valid;
  }

  function getAllValidDuelGridLines(grid) {
    const results = [];
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let i = 0; i < 25; i++) {
      if (!grid[i] || grid[i] === 'sun') continue;
      results.push([i]);
      const r0 = Math.floor(i / 5), c0 = i % 5;
      for (const [dr, dc] of dirs) {
        const r1 = r0 + dr, c1 = c0 + dc;
        if (r1 >= 0 && r1 < 5 && c1 >= 0 && c1 < 5) {
          const i1 = r1 * 5 + c1;
          if (grid[i1] && grid[i1] !== 'sun') {
            results.push([i, i1]);
            const r2 = r1 + dr, c2 = c1 + dc;
            if (r2 >= 0 && r2 < 5 && c2 >= 0 && c2 < 5) {
              const i2 = r2 * 5 + c2;
              if (grid[i2] && grid[i2] !== 'sun') {
                results.push([i, i1, i2]);
              }
            }
          }
        }
      }
    }
    return results;
  }

  // =========================================================================
  // 3) 듀얼 축복 인장 지급 (전체 3개 고정, 풀 비면 상대에게 탈취!)
  // =========================================================================
  function grantPrivilege(state, receiverIdx, reasonText) {
    if (state.mode !== 'duel') return false;
    const oppIdx = 1 - receiverIdx;
    const recv = state.players[receiverIdx];
    const opp = state.players[oppIdx];
    if (!recv) return false;

    if (state.privilegesPool > 0) {
      state.privilegesPool -= 1;
      recv.privileges += 1;
      pushLog(state, `📜 ${recv.name}님이 축복 인장 1개를 획득했습니다!${reasonText ? ' (' + reasonText + ')' : ''}`, 'privilege');
      addEvent(state, 'privilege', { toIdx: receiverIdx, from: 'pool' });
      return true;
    } else if (opp && opp.privileges > 0) {
      opp.privileges -= 1;
      recv.privileges += 1;
      pushLog(state, `📜 ${recv.name}님이 ${opp.name}님의 축복 인장 1개를 탈취했습니다!${reasonText ? ' (' + reasonText + ')' : ''}`, 'privilege');
      addEvent(state, 'privilege', { toIdx: receiverIdx, from: oppIdx });
      return true;
    }
    return false;
  }

  function refillMarketSlot(state, tier, slotIdx) {
    const deck = state.decks[tier];
    if (deck && deck.length > 0) {
      state.market[tier][slotIdx] = deck.shift();
    } else {
      state.market[tier][slotIdx] = null;
    }
  }

  // =========================================================================
  // 4) 턴 마무리 체크 (초과 코어 버리기 · 수호 정령 · 승패 · 턴 교대)
  // =========================================================================
  function checkPostActionAndFinish(state) {
    const pIdx = state.turnIndex;
    const player = state.players[pIdx];

    // 이미 처리할 대기 팝업(속성 동조 / 코어 회수 / 코어 강탈 등)이 남아있으면 대기
    if (state.pendingQueue.length > 0) {
      return state;
    }

    // 1) 보유 코어 10개 초과 시 버리기 단계
    const totalCores = getTotalCores(player);
    if (totalCores > 10) {
      state.pendingQueue.push({ type: 'discard', playerIdx: pIdx, count: totalCores - 10 });
      return state;
    }

    // 2) 수호 정령 판정
    if (state.mode === 'classic') {
      if (!state._classicGuardianChecked) {
        state._classicGuardianChecked = true;
        const bonuses = getPlayerBonuses(player);
        const eligible = state.guardians.filter(g =>
          Object.keys(g.req).every(el => (bonuses[el] || 0) >= g.req[el])
        );
        if (eligible.length === 1) {
          const g = eligible[0];
          state.guardians = state.guardians.filter(x => x.id !== g.id);
          player.guardians.push(g);
          pushLog(state, `✨ ${g.name}이(가) ${player.name}님을 방문했습니다! (+3점)`, 'guardian');
          addEvent(state, 'guardian', { playerIdx: pIdx, guardian: g });
        } else if (eligible.length > 1) {
          state.pendingQueue.push({
            type: 'choose_guardian',
            playerIdx: pIdx,
            options: eligible.map(g => g.id)
          });
          return state;
        }
      }
    } else {
      // 듀얼 모드: 왕관 3개 / 6개 도달 시 수호 정령 선택!
      const crowns = getPlayerCrowns(player);
      const targetClaim = crowns >= 6 ? 2 : (crowns >= 3 ? 1 : 0);
      if (player.guardiansClaimed < targetClaim && state.guardians.length > 0) {
        state.pendingQueue.push({
          type: 'choose_duel_guardian',
          playerIdx: pIdx
        });
        return state;
      }
    }

    // 3) 승리 판정
    if (state.mode === 'duel') {
      const pts = getPlayerPoints(player);
      const cr = getPlayerCrowns(player);
      const single = getMaxSingleColorPoints(player);
      let reason = '';
      if (pts >= 20) reason = `점수 ${pts}점 달성! (목표 20점)`;
      else if (cr >= 10) reason = `왕관 ${cr}개 달성! (목표 10개)`;
      else if (single >= 10) reason = `단일 속성 점수 ${single}점 달성! (목표 10점)`;

      if (reason) {
        state.phase = 'finished';
        state.winnerIndices = [pIdx];
        state.winReason = `${player.name}님 즉시 승리 — ${reason}`;
        pushLog(state, `🏆 ${state.winReason}`, 'win');
        addEvent(state, 'win', { winnerIndices: [pIdx], reason: state.winReason });
        return state;
      }

      // 추가 행동 체크!
      if (state.extraTurn) {
        state.extraTurn = false;
        state.mainActionDone = false;
        state.turnSeq += 1;
        state.turnStartedAt = Date.now();
        pushLog(state, `⚡ ${player.name}님의 추가 행동 턴!`, 'ability');
        addEvent(state, 'extra_turn', { playerIdx: pIdx });
        return state;
      }

      // 다음 플레이어로 턴 교대
      const nextIdx = (pIdx + 1) % state.players.length;
      if (nextIdx === 0) state.round += 1;
      state.turnIndex = nextIdx;
      state.mainActionDone = false;
      state.turnSeq += 1;
      state.turnStartedAt = Date.now();
      return state;
    } else {
      // 클래식 모드: 15점 달성 시 마지막 라운드 발동 → 마지막 플레이어 턴 종료 후 최종 정산!
      delete state._classicGuardianChecked;
      if (getPlayerPoints(player) >= 15 && !state.finalRound) {
        state.finalRound = true;
        pushLog(state, `🔔 ${player.name}님이 15점을 돌파했습니다! 이번 라운드가 마지막입니다!`, 'system');
      }

      const isLastPlayer = (pIdx === state.players.length - 1);
      if (state.finalRound && isLastPlayer) {
        // 최고 점수자 (동점 시 제작 카드 수가 적은 쪽 승리!)
        let bestPts = -1;
        let bestCards = Infinity;
        let winners = [];
        state.players.forEach(pl => {
          const pts = getPlayerPoints(pl);
          const cnt = pl.cards.length;
          if (pts > bestPts || (pts === bestPts && cnt < bestCards)) {
            bestPts = pts;
            bestCards = cnt;
            winners = [pl.idx];
          } else if (pts === bestPts && cnt === bestCards) {
            winners.push(pl.idx);
          }
        });
        state.phase = 'finished';
        state.winnerIndices = winners;
        const winNames = winners.map(i => state.players[i].name).join(', ');
        state.winReason = winners.length > 1
          ? `공동 승리 (${winNames}) — ${bestPts}점`
          : `${winNames}님 승리! (${bestPts}점 · 카드 ${bestCards}장)`;
        pushLog(state, `🏆 ${state.winReason}`, 'win');
        addEvent(state, 'win', { winnerIndices: winners, reason: state.winReason });
        return state;
      }

      const nextIdx = (pIdx + 1) % state.players.length;
      if (nextIdx === 0) state.round += 1;
      state.turnIndex = nextIdx;
      state.turnSeq += 1;
      state.turnStartedAt = Date.now();
      return state;
    }
  }

  // =========================================================================
  // 5) 메인 액션 실행기 (applyAction)
  // =========================================================================
  function applyAction(rawState, action) {
    const state = clone(rawState);
    if (state.phase !== 'playing') return { ok: false, error: '이미 종료된 경기입니다.', state };

    const pIdx = state.turnIndex;
    const player = state.players[pIdx];
    const oppIdx = state.players.length === 2 ? (1 - pIdx) : -1;

    // -----------------------------------------------------------------------
    // A) 대기 중인 후속 선택 처리 (pendingQueue)
    // -----------------------------------------------------------------------
    if (state.pendingQueue.length > 0) {
      const pend = state.pendingQueue[0];

      if (pend.type === 'discard' && action.type === 'discard_cores') {
        const drop = action.cores || {};
        let totalDrop = 0;
        for (const k of ALL_CORES) {
          const q = drop[k] || 0;
          if (q < 0 || q > (player.cores[k] || 0)) {
            return { ok: false, error: '보유한 코어보다 많이 버릴 수 없습니다.', state: rawState };
          }
          totalDrop += q;
        }
        if (totalDrop !== pend.count) {
          return { ok: false, error: `정확히 ${pend.count}개의 코어를 버려야 합니다.`, state: rawState };
        }
        for (const k of ALL_CORES) {
          const q = drop[k] || 0;
          if (q > 0) {
            player.cores[k] -= q;
            if (state.mode === 'classic') state.bank[k] += q;
            else for (let n = 0; n < q; n++) state.bag.push(k);
          }
        }
        state.pendingQueue.shift();
        pushLog(state, `🗑️ ${player.name}님이 초과 코어 ${totalDrop}개를 반환했습니다.`, 'info');
        return { ok: true, state: checkPostActionAndFinish(state) };
      }

      if (pend.type === 'choose_guardian' && action.type === 'choose_guardian') {
        const g = state.guardians.find(x => x.id === action.guardianId && pend.options.includes(x.id));
        if (!g) return { ok: false, error: '선택할 수 없는 수호 정령입니다.', state: rawState };
        state.guardians = state.guardians.filter(x => x.id !== g.id);
        player.guardians.push(g);
        state.pendingQueue.shift();
        pushLog(state, `✨ ${player.name}님이 ${g.name}을(를) 선택했습니다! (+3점)`, 'guardian');
        addEvent(state, 'guardian', { playerIdx: pIdx, guardian: g });
        return { ok: true, state: checkPostActionAndFinish(state) };
      }

      if (pend.type === 'choose_duel_guardian' && action.type === 'choose_duel_guardian') {
        const g = state.guardians.find(x => x.id === action.guardianId);
        if (!g) return { ok: false, error: '수호 정령을 찾을 수 없습니다.', state: rawState };
        state.guardians = state.guardians.filter(x => x.id !== g.id);
        player.guardians.push(g);
        player.guardiansClaimed += 1;
        state.pendingQueue.shift();
        pushLog(state, `👑 ${player.name}님이 ${g.name} (+${g.points}점)을 영입했습니다!`, 'guardian');
        addEvent(state, 'guardian', { playerIdx: pIdx, guardian: g });

        // 듀얼 수호 정령 공식 고유 능력 즉시 발동!
        if (g.ability === 'extra_turn') {
          state.extraTurn = true;
        } else if (g.ability === 'privilege') {
          grantPrivilege(state, pIdx, g.name);
        } else if (g.ability === 'steal' && oppIdx >= 0 && getNonSunCoreTotal(state.players[oppIdx]) > 0) {
          state.pendingQueue.unshift({ type: 'steal_core', playerIdx: pIdx });
        }
        return { ok: true, state: checkPostActionAndFinish(state) };
      }

      if (pend.type === 'choose_wild_color' && action.type === 'choose_wild_color') {
        const color = action.color;
        const bonuses = getPlayerBonuses(player);
        if (!ELEMENTS.includes(color) || bonuses[color] <= 0) {
          return { ok: false, error: '이미 보유한 원소 보너스 색상 중 하나를 선택해야 합니다.', state: rawState };
        }
        const card = player.cards.find(c => c.id === pend.cardId);
        if (card) card.assignedBonus = color;
        state.pendingQueue.shift();
        pushLog(state, `✨ ${player.name}님이 속성 동조를 [${Data.CORE_META[color].short}]에 연결했습니다!`, 'ability');
        return { ok: true, state: checkPostActionAndFinish(state) };
      }

      if (pend.type === 'take_same_color' && action.type === 'take_same_color') {
        const idx = action.gridIndex;
        if (idx < 0 || idx >= 25 || state.grid[idx] !== pend.color) {
          return { ok: false, error: `${Data.CORE_META[pend.color].name}을(를) 선택해 주세요.`, state: rawState };
        }
        state.grid[idx] = null;
        player.cores[pend.color] += 1;
        state.pendingQueue.shift();
        pushLog(state, `🧲 ${player.name}님이 코어 회수로 ${Data.CORE_META[pend.color].name} 1개를 가져왔습니다!`, 'ability');
        addEvent(state, 'take_cores', { playerIdx: pIdx, cores: [pend.color] });
        return { ok: true, state: checkPostActionAndFinish(state) };
      }

      if (pend.type === 'steal_core' && action.type === 'steal_core') {
        const opp = state.players[oppIdx];
        const color = action.color;
        if (!opp || color === 'sun' || !ALL_CORES.includes(color) || (opp.cores[color] || 0) <= 0) {
          return { ok: false, error: '상대가 보유한(태양 제외) 코어를 선택하세요.', state: rawState };
        }
        opp.cores[color] -= 1;
        player.cores[color] += 1;
        state.pendingQueue.shift();
        pushLog(state, `🧤 ${player.name}님이 ${opp.name}님의 ${Data.CORE_META[color].name} 1개를 강탈했습니다!`, 'ability');
        addEvent(state, 'steal', { fromIdx: oppIdx, toIdx: pIdx, color });
        return { ok: true, state: checkPostActionAndFinish(state) };
      }

      return { ok: false, error: '먼저 진행 중인 선택을 완료해 주세요.', state: rawState };
    }

    // -----------------------------------------------------------------------
    // B) 듀얼 선택 행동 (필수 행동 전에 원하는 만큼 실행 가능!)
    // -----------------------------------------------------------------------
    if (state.mode === 'duel' && !state.mainActionDone) {
      if (action.type === 'use_privilege') {
        if (player.privileges <= 0) {
          return { ok: false, error: '보유한 축복 인장이 없습니다.', state: rawState };
        }
        const idx = action.gridIndex;
        const core = (idx >= 0 && idx < 25) ? state.grid[idx] : null;
        if (!core || core === 'sun') {
          return { ok: false, error: '그리드에서 태양을 제외한 코어 1개를 선택하세요.', state: rawState };
        }
        player.privileges -= 1;
        state.privilegesPool += 1;
        state.grid[idx] = null;
        player.cores[core] += 1;
        pushLog(state, `📜 ${player.name}님이 축복 인장으로 ${Data.CORE_META[core].name} 1개를 획득했습니다!`, 'privilege');
        addEvent(state, 'take_cores', { playerIdx: pIdx, cores: [core], byPrivilege: true });
        return { ok: true, state };
      }

      if (action.type === 'refill_grid') {
        const emptyCount = state.grid.filter(x => x === null).length;
        if (emptyCount === 0 || state.bag.length === 0) {
          return { ok: false, error: '주머니에 채울 코어가 없거나 보드가 이미 가득 찼습니다.', state: rawState };
        }
        const shuffledBag = shuffle(state.bag);
        state.bag = [];
        let filled = 0;
        for (const [r, c] of Data.DUEL_SPIRAL_COORDS) {
          const idx = r * 5 + c;
          if (state.grid[idx] === null && shuffledBag.length > 0) {
            state.grid[idx] = shuffledBag.shift();
            filled += 1;
          }
        }
        state.bag = shuffledBag;
        pushLog(state, `🔄 ${player.name}님이 코어 그리드를 리필했습니다 (${filled}개 보충).`, 'refill');
        addEvent(state, 'refill', { playerIdx: pIdx, filled });
        grantPrivilege(state, oppIdx, '리필 보상');
        return { ok: true, state };
      }
    }

    // -----------------------------------------------------------------------
    // C) 필수 행동 1: 코어 획득 (클래식 공급처 / 듀얼 5×5 그리드)
    // -----------------------------------------------------------------------
    if (action.type === 'take_cores' && state.mode === 'classic') {
      const picks = Array.isArray(action.colors) ? action.colors : [];
      if (picks.length < 1 || picks.length > 3) {
        return { ok: false, error: '코어 선택이 올바르지 않습니다.', state: rawState };
      }
      if (picks.some(c => !ELEMENTS.includes(c))) {
        return { ok: false, error: '기본 5종 원소 코어만 획득할 수 있습니다.', state: rawState };
      }
      if (picks.length === 2 && picks[0] === picks[1]) {
        const col = picks[0];
        if ((state.bank[col] || 0) < 4) {
          return { ok: false, error: '같은 색 2개 획득은 공급처에 4개 이상 남아있을 때만 가능합니다.', state: rawState };
        }
        state.bank[col] -= 2;
        player.cores[col] += 2;
        pushLog(state, `💎 ${player.name}님이 ${Data.CORE_META[col].name} 2개를 획득했습니다.`, 'core');
        addEvent(state, 'take_cores', { playerIdx: pIdx, cores: [col, col] });
        return { ok: true, state: checkPostActionAndFinish(state) };
      }
      // 서로 다른 색 1~3개
      const uniq = Array.from(new Set(picks));
      if (uniq.length !== picks.length) {
        return { ok: false, error: '서로 다른 색상을 선택하거나 같은 색 2개를 선택하세요.', state: rawState };
      }
      const availColors = ELEMENTS.filter(el => (state.bank[el] || 0) > 0);
      if (uniq.length < Math.min(3, availColors.length)) {
        return { ok: false, error: '가능한 경우 서로 다른 색 3개를 선택해야 합니다.', state: rawState };
      }
      for (const col of uniq) {
        if ((state.bank[col] || 0) <= 0) return { ok: false, error: `${Data.CORE_META[col].name}가 부족합니다.`, state: rawState };
      }
      uniq.forEach(col => {
        state.bank[col] -= 1;
        player.cores[col] += 1;
      });
      const names = uniq.map(c => Data.CORE_META[c].short).join('·');
      pushLog(state, `💎 ${player.name}님이 [${names}] 코어를 획득했습니다.`, 'core');
      addEvent(state, 'take_cores', { playerIdx: pIdx, cores: uniq });
      return { ok: true, state: checkPostActionAndFinish(state) };
    }

    if (action.type === 'take_grid_cores' && state.mode === 'duel') {
      const indices = Array.isArray(action.indices) ? action.indices : [];
      if (!isValidDuelGridSelection(state.grid, indices)) {
        return { ok: false, error: '가로·세로·대각선으로 빈칸 없이 인접한 1~3개(태양 제외)를 선택하세요.', state: rawState };
      }
      const taken = [];
      indices.forEach(idx => {
        const col = state.grid[idx];
        state.grid[idx] = null;
        player.cores[col] += 1;
        taken.push(col);
      });
      state.mainActionDone = true;
      const names = taken.map(c => Data.CORE_META[c].short).join('·');
      pushLog(state, `💎 ${player.name}님이 그리드에서 [${names}] 코어를 획득했습니다.`, 'core');
      addEvent(state, 'take_cores', { playerIdx: pIdx, cores: taken });

      // 공식 듀얼 인장 지급 판정: 같은 색 3개 OR 프리즘 2개!
      const isThreeSame = taken.length === 3 && taken[0] === taken[1] && taken[1] === taken[2];
      const prismCnt = taken.filter(c => c === 'prism').length;
      if (isThreeSame) {
        grantPrivilege(state, oppIdx, '같은 색 3개 획득');
      } else if (prismCnt >= 2) {
        grantPrivilege(state, oppIdx, '프리즘 2개 획득');
      }
      return { ok: true, state: checkPostActionAndFinish(state) };
    }

    // -----------------------------------------------------------------------
    // D) 필수 행동 2: 카드 예약 (찜)
    // -----------------------------------------------------------------------
    if (action.type === 'reserve_card') {
      if (player.reserved.length >= 3) {
        return { ok: false, error: '예약 카드는 최대 3장까지 보관할 수 있습니다.', state: rawState };
      }
      const tier = action.tier;
      const fromDeck = !!action.fromDeck;
      let card = null;
      let slotIdx = -1;

      if (fromDeck) {
        if (!state.decks[tier] || state.decks[tier].length === 0) {
          return { ok: false, error: `${tier}성 덱에 남은 카드가 없습니다.`, state: rawState };
        }
      } else {
        slotIdx = action.slotIdx;
        card = state.market[tier] && state.market[tier][slotIdx];
        if (!card) return { ok: false, error: '해당 위치에 카드가 없습니다.', state: rawState };
      }

      if (state.mode === 'duel') {
        // 공식 듀얼 룰: 5×5 그리드에 태양 코어가 존재해야만 예약 가능!
        const sunIdx = typeof action.sunGridIndex === 'number'
          ? action.sunGridIndex
          : state.grid.findIndex(c => c === 'sun');
        if (sunIdx < 0 || sunIdx >= 25 || state.grid[sunIdx] !== 'sun') {
          return { ok: false, error: '듀얼 모드에서는 코어 그리드에 태양 코어가 있을 때만 예약할 수 있습니다.', state: rawState };
        }
        state.grid[sunIdx] = null;
        player.cores.sun += 1;
      } else {
        // 클래식 모드: 태양 코어가 남았으면 1개 획득 (0개여도 예약 가능)
        if (state.bank.sun > 0) {
          state.bank.sun -= 1;
          player.cores.sun += 1;
        }
      }

      if (fromDeck) {
        card = state.decks[tier].shift();
        player.reserved.push({ card, hidden: true });
        pushLog(state, `🔖 ${player.name}님이 ${tier}성 덱 맨 위 카드를 비공개 예약했습니다.`, 'reserve');
      } else {
        player.reserved.push({ card, hidden: false });
        refillMarketSlot(state, tier, slotIdx);
        pushLog(state, `🔖 ${player.name}님이 [${card.title}] 카드를 예약했습니다.`, 'reserve');
      }
      state.mainActionDone = true;
      addEvent(state, 'reserve', { playerIdx: pIdx, tier, hidden: fromDeck });
      return { ok: true, state: checkPostActionAndFinish(state) };
    }

    // -----------------------------------------------------------------------
    // E) 필수 행동 3: 정령 카드 제작 (구매)
    // -----------------------------------------------------------------------
    if (action.type === 'buy_card') {
      const fromReserved = !!action.fromReserved;
      let card = null;
      let tier = action.tier;
      let slotIdx = action.slotIdx;
      let resIdx = action.reservedIdx;

      if (fromReserved) {
        const entry = player.reserved[resIdx];
        if (!entry) return { ok: false, error: '예약 카드를 찾을 수 없습니다.', state: rawState };
        card = entry.card;
      } else {
        card = state.market[tier] && state.market[tier][slotIdx];
        if (!card) return { ok: false, error: '제작할 카드를 찾을 수 없습니다.', state: rawState };
      }

      const check = calcPayment(player, card);
      if (!check.canBuy) {
        return { ok: false, error: check.reason || '코어가 부족합니다.', state: rawState };
      }

      // 코어 지불
      for (const k of ALL_CORES) {
        const q = check.pay[k] || 0;
        if (q > 0) {
          player.cores[k] -= q;
          if (state.mode === 'classic') state.bank[k] += q;
          else for (let n = 0; n < q; n++) state.bag.push(k);
        }
      }

      if (fromReserved) {
        player.reserved.splice(resIdx, 1);
      } else {
        refillMarketSlot(state, tier, slotIdx);
      }

      const boughtCard = clone(card);
      player.cards.push(boughtCard);
      state.mainActionDone = true;

      pushLog(state, `🛠️ ${player.name}님이 [${boughtCard.title}] (${boughtCard.points}점) 카드를 제작했습니다!`, 'buy');
      addEvent(state, 'buy', { playerIdx: pIdx, card: boughtCard });

      // 듀얼 모드 특수 능력 즉시 발동!
      if (state.mode === 'duel' && boughtCard.ability) {
        if (boughtCard.ability === 'extra_turn') {
          state.extraTurn = true;
        } else if (boughtCard.ability === 'privilege') {
          grantPrivilege(state, pIdx, boughtCard.title);
        } else if (boughtCard.ability === 'wild') {
          const ownedColors = ELEMENTS.filter(el => getPlayerBonuses(player)[el] > 0);
          if (ownedColors.length === 1) {
            boughtCard.assignedBonus = ownedColors[0];
            pushLog(state, `✨ 속성 동조가 [${Data.CORE_META[ownedColors[0]].short}]에 자동 연결되었습니다.`, 'ability');
          } else if (ownedColors.length > 1) {
            state.pendingQueue.push({ type: 'choose_wild_color', playerIdx: pIdx, cardId: boughtCard.id });
          }
        } else if (boughtCard.ability === 'take_same') {
          const targetColor = boughtCard.bonus;
          const matches = [];
          state.grid.forEach((c, i) => { if (c === targetColor) matches.push(i); });
          if (matches.length === 1) {
            state.grid[matches[0]] = null;
            player.cores[targetColor] += 1;
            pushLog(state, `🧲 코어 회수 발동! ${Data.CORE_META[targetColor].name} 1개를 자동 획득했습니다.`, 'ability');
          } else if (matches.length > 1) {
            state.pendingQueue.push({ type: 'take_same_color', playerIdx: pIdx, color: targetColor });
          }
        } else if (boughtCard.ability === 'steal' && oppIdx >= 0) {
          const opp = state.players[oppIdx];
          const stealable = ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism'].filter(k => (opp.cores[k] || 0) > 0);
          if (stealable.length === 1) {
            const col = stealable[0];
            opp.cores[col] -= 1;
            player.cores[col] += 1;
            pushLog(state, `🧤 코어 강탈 발동! ${opp.name}님의 ${Data.CORE_META[col].name} 1개를 빼앗았습니다!`, 'ability');
          } else if (stealable.length > 1) {
            state.pendingQueue.push({ type: 'steal_core', playerIdx: pIdx });
          }
        }
      }

      return { ok: true, state: checkPostActionAndFinish(state) };
    }

    return { ok: false, error: '지원하지 않는 행동입니다.', state: rawState };
  }

  // =========================================================================
  // 6) 타이머 초과 시 랜덤 유효 행동 자동 실행 (절대 막히지 않음!)
  // =========================================================================
  function getRandomValidAction(state) {
    const pIdx = state.turnIndex;
    const player = state.players[pIdx];
    const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];

    if (state.pendingQueue.length > 0) {
      const pend = state.pendingQueue[0];
      if (pend.type === 'discard') {
        const pool = [];
        ALL_CORES.forEach(k => { for (let i = 0; i < (player.cores[k] || 0); i++) pool.push(k); });
        const chosen = shuffle(pool).slice(0, pend.count);
        const drop = emptyCoreMap();
        chosen.forEach(k => { drop[k] += 1; });
        return { type: 'discard_cores', cores: drop };
      }
      if (pend.type === 'choose_guardian') {
        return { type: 'choose_guardian', guardianId: pickOne(pend.options) };
      }
      if (pend.type === 'choose_duel_guardian') {
        return { type: 'choose_duel_guardian', guardianId: pickOne(state.guardians).id };
      }
      if (pend.type === 'choose_wild_color') {
        const b = getPlayerBonuses(player);
        const owned = ELEMENTS.filter(el => b[el] > 0);
        return { type: 'choose_wild_color', color: pickOne(owned) };
      }
      if (pend.type === 'take_same_color') {
        const idxs = [];
        state.grid.forEach((c, i) => { if (c === pend.color) idxs.push(i); });
        return { type: 'take_same_color', gridIndex: pickOne(idxs) };
      }
      if (pend.type === 'steal_core') {
        const opp = state.players[1 - pIdx];
        const cols = ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism'].filter(k => (opp.cores[k] || 0) > 0);
        return { type: 'steal_core', color: pickOne(cols) };
      }
    }

    const candidates = [];

    // 제작 가능 카드 후보
    player.reserved.forEach((entry, rIdx) => {
      if (calcPayment(player, entry.card).canBuy) {
        candidates.push({ type: 'buy_card', fromReserved: true, reservedIdx: rIdx });
      }
    });
    [1, 2, 3].forEach(tier => {
      (state.market[tier] || []).forEach((c, slotIdx) => {
        if (c && calcPayment(player, c).canBuy) {
          candidates.push({ type: 'buy_card', fromReserved: false, tier, slotIdx });
        }
      });
    });

    if (state.mode === 'classic') {
      const avail = ELEMENTS.filter(el => (state.bank[el] || 0) > 0);
      if (avail.length > 0) {
        const take = shuffle(avail).slice(0, Math.min(3, avail.length));
        candidates.push({ type: 'take_cores', colors: take });
      }
      ELEMENTS.filter(el => (state.bank[el] || 0) >= 4).forEach(el => {
        candidates.push({ type: 'take_cores', colors: [el, el] });
      });
      if (player.reserved.length < 3) {
        [1, 2, 3].forEach(tier => {
          (state.market[tier] || []).forEach((c, slotIdx) => {
            if (c) candidates.push({ type: 'reserve_card', tier, slotIdx, fromDeck: false });
          });
        });
      }
    } else {
      const lines = getAllValidDuelGridLines(state.grid);
      if (lines.length > 0) {
        const longLines = lines.filter(l => l.length === 3);
        const pool = longLines.length > 0 ? longLines : lines;
        candidates.push({ type: 'take_grid_cores', indices: pickOne(pool) });
      }
      const sunIdx = state.grid.findIndex(c => c === 'sun');
      if (sunIdx >= 0 && player.reserved.length < 3) {
        for (const tier of [1, 2, 3]) {
          const slotIdx = (state.market[tier] || []).findIndex(Boolean);
          if (slotIdx >= 0) {
            candidates.push({ type: 'reserve_card', tier, slotIdx, fromDeck: false, sunGridIndex: sunIdx });
            break;
          }
        }
      }
      if (candidates.length === 0 && state.bag.length > 0 && state.grid.some(c => c === null)) {
        return { type: 'refill_grid' };
      }
    }

    if (candidates.length > 0) return pickOne(candidates);
    return null;
  }

  function executeRandomValidAction(rawState) {
    let cur = clone(rawState);
    let safety = 8;
    const startSeq = cur.turnSeq;
    while (cur.phase === 'playing' && cur.turnSeq === startSeq && safety-- > 0) {
      const act = getRandomValidAction(cur);
      if (!act) break;
      const res = applyAction(cur, act);
      if (!res.ok) break;
      cur = res.state;
    }
    return cur;
  }

  global.HeungArenaEngine = {
    ALL_CORES,
    emptyCoreMap,
    getPlayerBonuses,
    getTotalColorBonuses,
    getPlayerPoints,
    getPlayerCrowns,
    getColorPointsMap,
    getMaxSingleColorPoints,
    getTotalCores,
    getNonSunCoreTotal,
    calcPayment,
    createInitialGameState,
    isValidDuelGridSelection,
    getNextValidDuelCells,
    getAllValidDuelGridLines,
    applyAction,
    getRandomValidAction,
    executeRandomValidAction
  };
})(window);

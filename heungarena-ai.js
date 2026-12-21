/* ==========================================================================
   흥 아레나 (HEUNG ARENA) - 클래식 & 듀얼 3단계 AI 봇 (초급 / 중급 / 고급)
   - 상황별 9종 감정표현(이모티콘) 자동 반응 지원
   ========================================================================== */
(function (global) {
  'use strict';

  const Data = global.HeungArenaData;
  const Engine = global.HeungArenaEngine;
  const ELEMENTS = Data.ELEMENTS;

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function cardDeficit(player, card) {
    if (!card) return 99;
    const bonuses = Engine.getPlayerBonuses(player);
    const cores = player.cores || {};
    let miss = 0;
    for (const k of ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism']) {
      const req = (card.cost && card.cost[k]) || 0;
      const disc = k === 'prism' ? 0 : (bonuses[k] || 0);
      const need = Math.max(0, req - disc);
      miss += Math.max(0, need - (cores[k] || 0));
    }
    return Math.max(0, miss - (cores.sun || 0));
  }

  function evaluateCardValue(state, player, card, level) {
    if (!card) return -999;
    let score = (card.points || 0) * 18;
    const bonuses = Engine.getPlayerBonuses(player);
    const curPts = Engine.getPlayerPoints(player);
    const curCrowns = Engine.getPlayerCrowns(player);

    if (state.mode === 'classic') {
      if (curPts + (card.points || 0) >= 15) score += 200;
      // 엔진 보너스 가치 (초반에 클수록 높음)
      const cardCount = player.cards.length;
      score += Math.max(4, 15 - cardCount) * 1.1;
      // 수호 정령 시너지
      if (card.bonus && bonuses[card.bonus] !== undefined) {
        state.guardians.forEach(g => {
          const req = g.req[card.bonus] || 0;
          if (req > 0 && bonuses[card.bonus] < req) {
            score += level === 'hard' ? 14 : 7;
          }
        });
      }
    } else {
      // 듀얼: 3종 즉시 승리 경로 가중치!
      if (curPts + (card.points || 0) >= 20) score += 300;
      if (curCrowns + (card.crowns || 0) >= 10) score += 300;
      score += (card.crowns || 0) * (level === 'hard' ? 16 : 11);
      if (curCrowns < 3 && curCrowns + (card.crowns || 0) >= 3) score += 28;
      if (curCrowns < 6 && curCrowns + (card.crowns || 0) >= 6) score += 32;
      if (card.bonus && card.bonus !== 'wild') {
        const colPts = Engine.getColorPointsMap(player)[card.bonus] || 0;
        if (colPts + (card.points || 0) >= 10) score += 300;
        score += (card.bonusCount || 1) * 9;
      }
      if (card.ability === 'extra_turn') score += 24;
      else if (card.ability === 'steal') score += 14;
      else if (card.ability === 'take_same') score += 12;
      else if (card.ability === 'privilege') score += 10;
      else if (card.ability === 'wild') score += 15;
    }

    if (level === 'easy') score += (Math.random() - 0.5) * 28;
    else if (level === 'normal') score += (Math.random() - 0.5) * 8;
    return score;
  }

  function findDesiredCoreWeights(state, player, level) {
    const weights = { frost: 1, mystic: 1, nature: 1, flame: 1, shadow: 1, prism: 2.5 };
    const targets = [];
    player.reserved.forEach(e => targets.push({ card: e.card, boost: 2.2 }));
    [1, 2, 3].forEach(t => {
      (state.market[t] || []).forEach(c => {
        if (c) targets.push({ card: c, boost: 1.0 });
      });
    });

    targets.sort((a, b) => {
      const da = cardDeficit(player, a.card);
      const db = cardDeficit(player, b.card);
      const va = evaluateCardValue(state, player, a.card, level) * a.boost - da * 10;
      const vb = evaluateCardValue(state, player, b.card, level) * b.boost - db * 10;
      return vb - va;
    });

    const bonuses = Engine.getPlayerBonuses(player);
    const cores = player.cores || {};
    targets.slice(0, 3).forEach((t, idx) => {
      const factor = idx === 0 ? 5 : (idx === 1 ? 2.5 : 1.2);
      for (const k of ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism']) {
        const req = (t.card.cost && t.card.cost[k]) || 0;
        const disc = k === 'prism' ? 0 : (bonuses[k] || 0);
        const need = Math.max(0, req - disc - (cores[k] || 0));
        if (need > 0) weights[k] += need * factor;
      }
    });
    return weights;
  }

  function chooseAction(state, level) {
    const lvl = level || 'normal';
    const pIdx = state.turnIndex;
    const player = state.players[pIdx];

    // 1) Pending 선택 우선 처리
    if (state.pendingQueue.length > 0) {
      const pend = state.pendingQueue[0];
      const weights = findDesiredCoreWeights(state, player, lvl);

      if (pend.type === 'discard') {
        // 가중치 낮은 코어(태양은 마지막)부터 버리기
        const pool = [];
        ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism', 'sun'].forEach(k => {
          const w = k === 'sun' ? 99 : (weights[k] || 1);
          for (let i = 0; i < (player.cores[k] || 0); i++) {
            pool.push({ k, w: w + (lvl === 'easy' ? Math.random() * 20 : Math.random() * 0.5) });
          }
        });
        pool.sort((a, b) => a.w - b.w);
        const drop = Engine.emptyCoreMap();
        pool.slice(0, pend.count).forEach(x => { drop[x.k] += 1; });
        return { type: 'discard_cores', cores: drop };
      }

      if (pend.type === 'choose_guardian') {
        return { type: 'choose_guardian', guardianId: pend.options[0] };
      }

      if (pend.type === 'choose_duel_guardian') {
        const sorted = state.guardians.slice().sort((a, b) => {
          const va = (a.points * 12) + (a.ability === 'extra_turn' ? 25 : (a.ability === 'steal' ? 14 : 10));
          const vb = (b.points * 12) + (b.ability === 'extra_turn' ? 25 : (b.ability === 'steal' ? 14 : 10));
          return vb - va;
        });
        return { type: 'choose_duel_guardian', guardianId: (lvl === 'easy' ? pickRandom(state.guardians) : sorted[0]).id };
      }

      if (pend.type === 'choose_wild_color') {
        const b = Engine.getPlayerBonuses(player);
        const owned = ELEMENTS.filter(el => b[el] > 0);
        const colPts = Engine.getColorPointsMap(player);
        owned.sort((a, c) => (colPts[c] - colPts[a]) || (b[c] - b[a]));
        return { type: 'choose_wild_color', color: owned[0] };
      }

      if (pend.type === 'take_same_color') {
        const idxs = [];
        state.grid.forEach((c, i) => { if (c === pend.color) idxs.push(i); });
        return { type: 'take_same_color', gridIndex: pickRandom(idxs) };
      }

      if (pend.type === 'steal_core') {
        const opp = state.players[1 - pIdx];
        const cols = ['prism', 'frost', 'mystic', 'nature', 'flame', 'shadow'].filter(k => (opp.cores[k] || 0) > 0);
        cols.sort((a, b) => (weights[b] || 1) - (weights[a] || 1));
        return { type: 'steal_core', color: lvl === 'easy' ? pickRandom(cols) : cols[0] };
      }
    }

    // 2) 구매 가능한 카드 탐색
    const buyables = [];
    player.reserved.forEach((entry, rIdx) => {
      if (Engine.calcPayment(player, entry.card).canBuy) {
        buyables.push({
          action: { type: 'buy_card', fromReserved: true, reservedIdx: rIdx },
          val: evaluateCardValue(state, player, entry.card, lvl) + 6
        });
      }
    });
    [1, 2, 3].forEach(tier => {
      (state.market[tier] || []).forEach((c, slotIdx) => {
        if (c && Engine.calcPayment(player, c).canBuy) {
          buyables.push({
            action: { type: 'buy_card', fromReserved: false, tier, slotIdx },
            val: evaluateCardValue(state, player, c, lvl)
          });
        }
      });
    });

    if (buyables.length > 0) {
      buyables.sort((a, b) => b.val - a.val);
      return buyables[0].action;
    }

    // 3) 듀얼 선택 행동: 축복 인장 사용으로 즉시 구매 가능해지거나 프리즘 확보
    const weights = findDesiredCoreWeights(state, player, lvl);
    if (state.mode === 'duel' && !state.mainActionDone && player.privileges > 0 && lvl !== 'easy') {
      let bestIdx = -1;
      let bestW = -1;
      state.grid.forEach((c, i) => {
        if (c && c !== 'sun') {
          const w = (weights[c] || 1) + (c === 'prism' ? 4 : 0);
          if (w > bestW) { bestW = w; bestIdx = i; }
        }
      });
      if (bestIdx >= 0 && bestW >= 6 && Engine.getTotalCores(player) <= 8) {
        return { type: 'use_privilege', gridIndex: bestIdx };
      }
    }

    // 4) 클래식 모드 코어 획득 vs 예약
    if (state.mode === 'classic') {
      const avail = ELEMENTS.filter(el => (state.bank[el] || 0) > 0);
      const totalC = Engine.getTotalCores(player);

      // 고급 봇: 3성/2성 고득점 카드 선점 예약 고려
      if (lvl === 'hard' && player.reserved.length < 2 && state.bank.sun > 0 && totalC >= 7) {
        let bestRes = null;
        let bestScore = -1;
        [3, 2].forEach(tier => {
          (state.market[tier] || []).forEach((c, slotIdx) => {
            if (!c) return;
            const d = cardDeficit(player, c);
            if (d <= 3) {
              const s = (c.points || 0) * 10 - d * 3;
              if (s > bestScore) { bestScore = s; bestRes = { type: 'reserve_card', tier, slotIdx, fromDeck: false }; }
            }
          });
        });
        if (bestRes) return bestRes;
      }

      if (avail.length > 0) {
        // 같은 색 2개 vs 서로 다른 색 3개 비교
        const sorted = avail.slice().sort((a, b) => (weights[b] - weights[a]) + (lvl === 'easy' ? (Math.random() - 0.5) * 10 : 0));
        const top3 = sorted.slice(0, Math.min(3, sorted.length));
        const top3Val = top3.reduce((s, el) => s + weights[el], 0);

        let bestPair = null;
        let bestPairVal = -1;
        avail.filter(el => (state.bank[el] || 0) >= 4).forEach(el => {
          const v = weights[el] * 1.95;
          if (v > bestPairVal) { bestPairVal = v; bestPair = el; }
        });

        if (bestPair && bestPairVal > top3Val * 1.05) {
          return { type: 'take_cores', colors: [bestPair, bestPair] };
        }
        return { type: 'take_cores', colors: top3 };
      }
    } else {
      // 5) 듀얼 모드: 5×5 그리드 직선 1~3개 vs 예약 vs 리필
      const lines = Engine.getAllValidDuelGridLines(state.grid);
      if (lines.length === 0 && state.bag.length > 0 && !state.mainActionDone) {
        return { type: 'refill_grid' };
      }

      if (lines.length > 0) {
        let bestLine = lines[0];
        let bestScore = -999;
        lines.forEach(line => {
          const taken = line.map(i => state.grid[i]);
          let s = taken.reduce((acc, c) => acc + (weights[c] || 1), 0) + line.length * 1.6;
          // 상대에게 축복 인장 주는 경우 페널티 (중/고급)
          const same3 = taken.length === 3 && taken[0] === taken[1] && taken[1] === taken[2];
          const prism2 = taken.filter(c => c === 'prism').length >= 2;
          if ((same3 || prism2) && lvl !== 'easy') {
            s -= (lvl === 'hard' ? 6.5 : 3.5);
          }
          if (lvl === 'easy') s += (Math.random() - 0.5) * 12;
          if (s > bestScore) { bestScore = s; bestLine = line; }
        });

        // 만약 그리드에 코어가 너무 적으면(<= 2개) 리필 고려
        const nonSunCount = state.grid.filter(c => c && c !== 'sun').length;
        if (nonSunCount <= 2 && state.bag.length >= 6 && !state.mainActionDone && lvl !== 'easy') {
          return { type: 'refill_grid' };
        }
        return { type: 'take_grid_cores', indices: bestLine };
      }
    }

    return Engine.getRandomValidAction(state);
  }

  function pickBotReactionEmote(eventType) {
    // 0:안녕 1:최고 2:엉엉 3:? 4:쒸익 5:포항항 6:ㅋ 7:하트 8:신나
    if (eventType === 'guardian_got' || eventType === 'big_buy') return pickRandom([1, 5, 8]);
    if (eventType === 'stolen' || eventType === 'opp_guardian') return pickRandom([2, 3, 4]);
    if (eventType === 'privilege') return pickRandom([5, 6, 7]);
    return pickRandom([0, 1, 6, 8]);
  }

  global.HeungArenaAI = {
    chooseAction,
    pickBotReactionEmote
  };
})(window);

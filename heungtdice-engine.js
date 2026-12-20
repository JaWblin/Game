/* ============================================================================
 * 흥트 다이스 (Heung-T Dice) — 스위치판 표준 요트 다이스 규칙 엔진 + 공정 3단계 AI
 * - 확률 개입 0%: 모든 주사위는 순수 3D 물리 결과만 사용
 * - AI 난이도(초보/중급/고급)는 오직 Keep 판단과 점수표 선택 전략으로만 구분
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HeungtdiceEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const UPPER_IDS = ['aces', 'deuces', 'threes', 'fours', 'fives', 'sixes'];
  const LOWER_IDS = ['choice', 'fourKind', 'fullHouse', 'sStraight', 'lStraight', 'yacht'];
  const ALL_CATEGORIES = [
    { id: 'aces',      group: 'upper', face: 1, name: '에이스 (1)',     short: '1의 눈',  desc: '1이 나온 주사위 눈의 합' },
    { id: 'deuces',    group: 'upper', face: 2, name: '듀스 (2)',       short: '2의 눈',  desc: '2가 나온 주사위 눈의 합' },
    { id: 'threes',    group: 'upper', face: 3, name: '쓰리 (3)',       short: '3의 눈',  desc: '3이 나온 주사위 눈의 합' },
    { id: 'fours',     group: 'upper', face: 4, name: '포 (4)',         short: '4의 눈',  desc: '4가 나온 주사위 눈의 합' },
    { id: 'fives',     group: 'upper', face: 5, name: '파이브 (5)',     short: '5의 눈',  desc: '5가 나온 주사위 눈의 합' },
    { id: 'sixes',     group: 'upper', face: 6, name: '식스 (6)',       short: '6의 눈',  desc: '6이 나온 주사위 눈의 합' },
    { id: 'choice',    group: 'lower', face: 0, name: '초이스',         short: '초이스',  desc: '주사위 5개 눈의 총합' },
    { id: 'fourKind',  group: 'lower', face: 0, name: '포카드',         short: '포카드',  desc: '같은 눈 4개 이상 시, 5개 눈의 총합' },
    { id: 'fullHouse', group: 'lower', face: 0, name: '풀하우스',       short: '풀하우스', desc: '같은 눈 3개+2개(또는 5개 동일) 시, 5개 총합' },
    { id: 'sStraight', group: 'lower', face: 0, name: '스몰 스트레이트', short: 'S.스트레이트', desc: '4개 연속 숫자 (15점 고정)' },
    { id: 'lStraight', group: 'lower', face: 0, name: '라지 스트레이트', short: 'L.스트레이트', desc: '5개 연속 숫자 (30점 고정)' },
    { id: 'yacht',     group: 'lower', face: 0, name: '요트',           short: '요트',    desc: '같은 눈 5개 (50점 고정!)' }
  ];

  const CATEGORY_MAP = {};
  ALL_CATEGORIES.forEach(c => { CATEGORY_MAP[c.id] = c; });

  const UPPER_BONUS_THRESHOLD = 63;
  const UPPER_BONUS_POINTS = 35;

  const EMOTES = [
    { id: 'taunt', icon: '😏', label: '도발', text: '이 정도는 쉽지~' },
    { id: 'sweat', icon: '😅', label: '땀',   text: '어… 이거 큰일인데?' },
    { id: 'clap',  icon: '👏', label: '박수', text: '오~ 잘 던졌다!' },
    { id: 'gasp',  icon: '😱', label: '탄식', text: '으악! 안 돼!!' },
    { id: 'cheer', icon: '🥳', label: '환호', text: '가즈아!! 대박!' }
  ];

  function countFaces(dice) {
    const cnt = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < dice.length; i++) {
      const v = dice[i];
      if (v >= 1 && v <= 6) cnt[v]++;
    }
    return cnt;
  }

  function sumDice(dice) {
    let s = 0;
    for (let i = 0; i < dice.length; i++) s += dice[i];
    return s;
  }

  function hasSmallStraight(cnt) {
    return (cnt[1] && cnt[2] && cnt[3] && cnt[4]) ||
           (cnt[2] && cnt[3] && cnt[4] && cnt[5]) ||
           (cnt[3] && cnt[4] && cnt[5] && cnt[6]);
  }

  function hasLargeStraight(cnt) {
    return (cnt[1] && cnt[2] && cnt[3] && cnt[4] && cnt[5]) ||
           (cnt[2] && cnt[3] && cnt[4] && cnt[5] && cnt[6]);
  }

  /* ================= 12개 항목 정확 점수 계산 (스위치판 표준 룰) ================= */
  function scoreCategory(dice, catId) {
    if (!Array.isArray(dice) || dice.length !== 5) return 0;
    const cnt = countFaces(dice);
    const total = sumDice(dice);

    if (catId === 'aces')   return cnt[1] * 1;
    if (catId === 'deuces') return cnt[2] * 2;
    if (catId === 'threes') return cnt[3] * 3;
    if (catId === 'fours')  return cnt[4] * 4;
    if (catId === 'fives')  return cnt[5] * 5;
    if (catId === 'sixes')  return cnt[6] * 6;
    if (catId === 'choice') return total;

    const maxCnt = Math.max(cnt[1], cnt[2], cnt[3], cnt[4], cnt[5], cnt[6]);
    if (catId === 'fourKind') return maxCnt >= 4 ? total : 0;
    if (catId === 'fullHouse') {
      if (maxCnt === 5) return total; // 스위치판: 5개 모두 동일 시 풀하우스 인정
      let has3 = false, has2 = false;
      for (let f = 1; f <= 6; f++) {
        if (cnt[f] === 3) has3 = true;
        else if (cnt[f] === 2) has2 = true;
      }
      return (has3 && has2) ? total : 0;
    }
    if (catId === 'sStraight') return hasSmallStraight(cnt) ? 15 : 0;
    if (catId === 'lStraight') return hasLargeStraight(cnt) ? 30 : 0;
    if (catId === 'yacht') return maxCnt === 5 ? 50 : 0;
    return 0;
  }

  /* ================= 호버/미리보기 시 노란 테두리로 강조할 주사위 인덱스 반환 ================= */
  function getMatchingIndices(dice, catId) {
    if (!Array.isArray(dice) || dice.length !== 5) return [];
    const sc = scoreCategory(dice, catId);
    if (sc <= 0) return [];

    const meta = CATEGORY_MAP[catId];
    if (meta && meta.group === 'upper') {
      const out = [];
      dice.forEach((v, i) => { if (v === meta.face) out.push(i); });
      return out;
    }
    if (catId === 'choice' || catId === 'fullHouse' || catId === 'lStraight' || catId === 'yacht') {
      return [0, 1, 2, 3, 4];
    }
    if (catId === 'fourKind') {
      const cnt = countFaces(dice);
      let targetFace = 0;
      for (let f = 1; f <= 6; f++) if (cnt[f] >= 4) targetFace = f;
      const out = [];
      dice.forEach((v, i) => { if (v === targetFace) out.push(i); });
      return out;
    }
    if (catId === 'sStraight') {
      const cnt = countFaces(dice);
      let seq = null;
      if (cnt[3] && cnt[4] && cnt[5] && cnt[6]) seq = [3, 4, 5, 6];
      else if (cnt[2] && cnt[3] && cnt[4] && cnt[5]) seq = [2, 3, 4, 5];
      else if (cnt[1] && cnt[2] && cnt[3] && cnt[4]) seq = [1, 2, 3, 4];
      if (!seq) return [];
      const used = new Set();
      const out = [];
      for (const need of seq) {
        for (let i = 0; i < 5; i++) {
          if (dice[i] === need && !used.has(i)) { used.add(i); out.push(i); break; }
        }
      }
      return out;
    }
    return [];
  }

  /* ================= 족보 달성 감지 (축하 이펙트용) ================= */
  function detectSpecialCombo(dice, chosenCatId) {
    if (chosenCatId) {
      if (chosenCatId === 'yacht' && scoreCategory(dice, 'yacht') === 50) return 'yacht';
      if (chosenCatId === 'lStraight' && scoreCategory(dice, 'lStraight') === 30) return 'lStraight';
      if (chosenCatId === 'sStraight' && scoreCategory(dice, 'sStraight') === 15) return 'sStraight';
      if (chosenCatId === 'fullHouse' && scoreCategory(dice, 'fullHouse') > 0) return 'fullHouse';
      if (chosenCatId === 'fourKind' && scoreCategory(dice, 'fourKind') > 0) return 'fourKind';
      return null;
    }
    if (scoreCategory(dice, 'yacht') === 50) return 'yacht';
    if (scoreCategory(dice, 'lStraight') === 30) return 'lStraight';
    if (scoreCategory(dice, 'fullHouse') > 0) return 'fullHouse';
    if (scoreCategory(dice, 'fourKind') > 0) return 'fourKind';
    if (scoreCategory(dice, 'sStraight') > 0) return 'sStraight';
    return null;
  }

  /* ================= 점수표 합계 계산 ================= */
  function computeTotals(scores) {
    const sc = scores || {};
    let upperSum = 0;
    let upperFilled = 0;
    for (const id of UPPER_IDS) {
      if (typeof sc[id] === 'number') {
        upperSum += sc[id];
        upperFilled++;
      }
    }
    const bonus = upperSum >= UPPER_BONUS_THRESHOLD ? UPPER_BONUS_POINTS : 0;
    let lowerSum = 0;
    let lowerFilled = 0;
    for (const id of LOWER_IDS) {
      if (typeof sc[id] === 'number') {
        lowerSum += sc[id];
        lowerFilled++;
      }
    }
    return {
      upperSum,
      upperFilled,
      bonus,
      lowerSum,
      lowerFilled,
      filledCount: upperFilled + lowerFilled,
      total: upperSum + bonus + lowerSum
    };
  }

  function getEmptyCategories(scores) {
    const sc = scores || {};
    return ALL_CATEGORIES.filter(c => typeof sc[c.id] !== 'number').map(c => c.id);
  }

  function createEmptyScores() {
    const sc = {};
    ALL_CATEGORIES.forEach(c => { sc[c.id] = null; });
    return sc;
  }

  /* ================= 시간 초과 시 자동 최고점 빈칸 선택 ================= */
  function chooseBestAutoCategory(dice, scores) {
    const empty = getEmptyCategories(scores);
    if (!empty.length) return null;
    let bestId = empty[0];
    let bestScore = -1;
    for (const id of empty) {
      const s = scoreCategory(dice, id);
      if (s > bestScore) {
        bestScore = s;
        bestId = id;
      }
    }
    return bestId;
  }

  /* ================= 초기 게임 상태 생성 ================= */
  function createInitialGameState(config) {
    const cfg = config || {};
    const p1 = cfg.p1 || { id: 'p1', name: 'zl존흥진', isBot: false, botDiff: null };
    const p2 = cfg.p2 || { id: 'p2', name: '중급 봇', isBot: true, botDiff: 'normal' };
    return {
      status: 'playing',
      mode: cfg.mode || 'ai', // 'online' | 'ai' | 'local2p'
      timerSec: typeof cfg.timerSec === 'number' ? cfg.timerSec : 60,
      round: 1,               // 1..12
      turnIdx: 0,             // 0 or 1
      rollsUsed: 0,           // 0, 1, 2, 3
      phase: 'WAIT_ROLL',     // 'WAIT_ROLL' | 'ROLLING' | 'DECIDE' | 'FINISHED'
      dice: [1, 2, 3, 4, 5],
      kept: [false, false, false, false, false],
      players: [
        { id: p1.id, name: p1.name, isBot: !!p1.isBot, botDiff: p1.botDiff || null, scores: createEmptyScores() },
        { id: p2.id, name: p2.name, isBot: !!p2.isBot, botDiff: p2.botDiff || null, scores: createEmptyScores() }
      ],
      lastAction: null,
      winnerIdx: -1,          // 0, 1, or 2 (draw)
      winReason: '',
      turnStartedAt: Date.now(),
      seq: 1
    };
  }

  function applyScoreSelection(state, catId) {
    if (!state || state.status !== 'playing') return null;
    if (state.rollsUsed < 1) return null;
    const p = state.players[state.turnIdx];
    if (!p || typeof p.scores[catId] === 'number') return null;

    const next = JSON.parse(JSON.stringify(state));
    const np = next.players[next.turnIdx];
    const pts = scoreCategory(next.dice, catId);
    np.scores[catId] = pts;
    const combo = detectSpecialCombo(next.dice, catId);
    next.lastAction = {
      type: 'score',
      playerIdx: next.turnIdx,
      catId,
      points: pts,
      combo,
      dice: next.dice.slice()
    };

    // 모든 칸 완료 체크 (12턴 × 2명 = 24칸)
    const t0 = computeTotals(next.players[0].scores);
    const t1 = computeTotals(next.players[1].scores);
    if (t0.filledCount >= 12 && t1.filledCount >= 12) {
      next.status = 'finished';
      next.phase = 'FINISHED';
      if (t0.total > t1.total) {
        next.winnerIdx = 0;
        next.winReason = `${next.players[0].name} 승리! (${t0.total}점 vs ${t1.total}점)`;
      } else if (t1.total > t0.total) {
        next.winnerIdx = 1;
        next.winReason = `${next.players[1].name} 승리! (${t1.total}점 vs ${t0.total}점)`;
      } else {
        next.winnerIdx = 2;
        next.winReason = `무승부! (동점 ${t0.total}점)`;
      }
      next.seq++;
      return next;
    }

    // 다음 턴 전환
    if (next.turnIdx === 1) {
      next.turnIdx = 0;
      next.round = Math.min(12, (next.round || 1) + 1);
    } else {
      next.turnIdx = 1;
    }
    next.rollsUsed = 0;
    next.phase = 'WAIT_ROLL';
    next.kept = [false, false, false, false, false];
    next.turnStartedAt = Date.now();
    next.seq++;
    return next;
  }

  /* ============================================================================
   * 공정 3단계 AI 전략 엔진 (초보 / 중급 / 고급)
   * - 주사위 확률 개입 절대 없음! 오직 Keep 마스크 & 점수 칸 선택 판단만 수행
   * ============================================================================ */

  // 칸별 기준 기대 점수 (기회비용 평가용)
  const BASELINE_VALUE = {
    aces: 2.6, deuces: 5.5, threes: 8.5, fours: 11.5, fives: 14.5, sixes: 17.5,
    choice: 22.0, fourKind: 20.5, fullHouse: 21.0, sStraight: 14.2, lStraight: 24.0, yacht: 22.0
  };

  function evaluateTerminalScoreChoice(dice, scores, oppScores, diff) {
    const empty = getEmptyCategories(scores);
    if (!empty.length) return { catId: null, value: 0 };

    const myTot = computeTotals(scores);
    const oppTot = computeTotals(oppScores || {});
    const scoreDiff = myTot.total - oppTot.total;
    const turnsLeft = empty.length;
    const needUpper = Math.max(0, UPPER_BONUS_THRESHOLD - myTot.upperSum);
    const openUppers = UPPER_IDS.filter(id => typeof scores[id] !== 'number');
    const maxPossibleUpper = openUppers.reduce((acc, id) => acc + CATEGORY_MAP[id].face * 5, 0);
    const bonusReachable = needUpper > 0 && maxPossibleUpper >= needUpper;

    // 초보 봇: 단순 최고 점수 직관 매칭
    if (diff === 'easy') {
      let best = empty[0], bestVal = -999;
      for (const id of empty) {
        const s = scoreCategory(dice, id);
        // 약간의 단순 우선순위: 요트/스트레이트 나오면 바로 선택, 아니면 가장 큰 숫자
        const jitter = (id === 'choice' && s < 16) ? -3 : 0;
        const v = s + jitter;
        if (v > bestVal) { bestVal = v; best = id; }
      }
      return { catId: best, value: bestVal };
    }

    // 중급 & 고급 봇: 기회비용 + 상단 63점 보너스 가치 + 상대 점수 차 전략 반영
    let best = empty[0];
    let bestVal = -1e9;

    for (const id of empty) {
      const pts = scoreCategory(dice, id);
      const base = BASELINE_VALUE[id] || 15;
      let val = pts - base * (diff === 'hard' ? 0.88 : 0.62);

      // 상단 63점 보너스 정밀 평가
      const meta = CATEGORY_MAP[id];
      if (meta.group === 'upper') {
        const par = meta.face * 3; // 각 눈 3개 = 정확히 63점 페이스!
        if (bonusReachable) {
          const bonusWeight = diff === 'hard' ? 1.45 : 1.05;
          if (pts >= par) {
            val += (pts - par) * 1.15 + 6.5 * bonusWeight;
          } else {
            // 페이스 미달이면 보너스 손실 페널티 (단, 에이스/듀스는 버리는 칸으로 허용)
            const deficit = par - pts;
            val -= deficit * (meta.face >= 4 ? 1.3 : 0.45) * bonusWeight;
          }
          if (myTot.upperSum + pts >= UPPER_BONUS_THRESHOLD) {
            val += UPPER_BONUS_POINTS * (diff === 'hard' ? 0.95 : 0.75);
          }
        }
      }

      // 0점 버리기(덤프) 우선순위: 고급일수록 요트→에이스→라지→포카드 순으로 희생 최소화
      if (pts === 0) {
        const dumpPenalty = {
          aces: 1.5, deuces: 4.5, yacht: 7.0, lStraight: 11.0,
          fourKind: 13.5, threes: 10.5, sStraight: 14.5, fullHouse: 16.5,
          fours: 18.0, fives: 22.0, sixes: 25.0, choice: 24.0
        };
        val = -(dumpPenalty[id] || 15);
        // 고급 봇: 후반에 크게 지고 있으면 요트를 끝까지 아껴둠
        if (diff === 'hard' && id === 'yacht' && scoreDiff < -25 && turnsLeft <= 5) {
          val -= 12;
        }
      } else {
        // 높은 족보 확정 보너스
        if (id === 'yacht' && pts === 50) val += 36;
        if (id === 'lStraight' && pts === 30) val += 16;
        if (id === 'sStraight' && pts === 15) val += 7;
        if (id === 'choice' && turnsLeft > 4 && pts < 22) val -= (22 - pts) * 0.9;
      }

      // 고급 봇: 상대 점수 격차에 따른 안전/역전 조정
      if (diff === 'hard' && turnsLeft <= 4) {
        if (scoreDiff > 20 && pts > 0) val += pts * 0.15; // 리드 중이면 확실한 점수 확보
        if (scoreDiff < -20 && id === 'yacht' && pts === 50) val += 25;
      }

      if (val > bestVal) {
        bestVal = val;
        best = id;
      }
    }

    return { catId: best, value: bestVal };
  }

  /* ================= 고급 봇: 조합 기반 기댓값 계산 (32가지 Keep 마스크 평가) ================= */
  // 남은 주사위 k개를 다시 굴릴 때의 대표 결과 분포 샘플링/전수 계산
  function enumerateDiceOutcomes(k) {
    // k=0: 1, k=1: 6, k=2: 21, k=3: 56, k=4: 126, k=5: 252 (멀티셋 조합 + 정확한 다항 계수 가중치!)
    // 전수 멀티셋은 최대 252개뿐이므로 1ms 미만으로 100% 정확한 기댓값 계산 가능!
    const fact = [1, 1, 2, 6, 24, 120];
    const results = [];
    const cur = [];
    function rec(startFace, rem) {
      if (rem === 0) {
        const cnt = [0, 0, 0, 0, 0, 0, 0];
        for (let i = 0; i < cur.length; i++) cnt[cur[i]]++;
        let denom = 1;
        for (let f = 1; f <= 6; f++) denom *= fact[cnt[f]];
        const ways = fact[k] / denom;
        results.push({ rolled: cur.slice(), ways });
        return;
      }
      for (let f = startFace; f <= 6; f++) {
        cur.push(f);
        rec(f, rem - 1);
        cur.pop();
      }
    }
    rec(1, k);
    return { outcomes: results, totalWays: Math.pow(6, k) };
  }

  const OUTCOME_CACHE = [0, 1, 2, 3, 4, 5].map(k => enumerateDiceOutcomes(k));

  function decideBotKeep(dice, scores, oppScores, rollsLeft, diff) {
    if (rollsLeft <= 0) return { keep: [true, true, true, true, true], stopEarly: true };

    const empty = getEmptyCategories(scores);
    const cnt = countFaces(dice);

    // 이미 요트가 나왔고 요트 칸이 비어 있으면 무조건 즉시 확정!
    if (empty.includes('yacht') && scoreCategory(dice, 'yacht') === 50) {
      return { keep: [true, true, true, true, true], stopEarly: true };
    }
    // 이미 라지 스트레이트가 나왔고 비어 있으면 즉시 확정!
    if (empty.includes('lStraight') && scoreCategory(dice, 'lStraight') === 30) {
      return { keep: [true, true, true, true, true], stopEarly: true };
    }

    // 1) 초보 봇: 확률 계산 없이 눈앞의 가장 많은 눈만 단순 킵
    if (diff === 'easy') {
      if (empty.includes('fullHouse') && scoreCategory(dice, 'fullHouse') > 0) {
        return { keep: [true, true, true, true, true], stopEarly: true };
      }
      let bestFace = 1, maxC = 0;
      for (let f = 1; f <= 6; f++) {
        if (cnt[f] >= maxC) { maxC = cnt[f]; bestFace = f; }
      }
      if (maxC >= 2) {
        return { keep: dice.map(v => v === bestFace), stopEarly: false };
      }
      // 짝이 없으면 5·6만 킵
      return { keep: dice.map(v => v >= 5), stopEarly: false };
    }

    // 2) 중급 / 고급 봇: 32가지 Keep 마스크 전체에 대해 정확한 다항 분포 기댓값 계산!
    // 중복 마스크(같은 값 집합)는 한 번만 계산해 초고속 처리
    const seenSig = new Set();
    let bestMask = 31; // all keep
    let bestEV = -1e9;
    let keepAllEV = -1e9;

    const evalDiff = diff === 'hard' ? 'hard' : 'normal';
    const myTot = computeTotals(scores);
    const oppTot = computeTotals(oppScores || {});
    const desperateTrailing = (diff === 'hard' && empty.length <= 4 && (myTot.total - oppTot.total) < -22);

    for (let mask = 0; mask < 32; mask++) {
      const keptVals = [];
      for (let i = 0; i < 5; i++) if (mask & (1 << i)) keptVals.push(dice[i]);
      keptVals.sort((a, b) => a - b);
      const sig = keptVals.join(',');
      if (seenSig.has(sig)) continue;
      seenSig.add(sig);

      const rerollCount = 5 - keptVals.length;
      const { outcomes, totalWays } = OUTCOME_CACHE[rerollCount];

      let evSum = 0;
      for (let oi = 0; oi < outcomes.length; oi++) {
        const o = outcomes[oi];
        const full5 = keptVals.concat(o.rolled);
        const res = evaluateTerminalScoreChoice(full5, scores, oppScores, evalDiff);
        let v = res.value;
        // 2회 굴림이 남았으면(rollsLeft === 2) 리롤 유연성 가산점(고급 봇은 추가 굴림 잠재력 반영)
        if (rollsLeft === 2 && rerollCount > 0 && diff === 'hard') {
          const fc = countFaces(full5);
          const mx = Math.max(fc[1], fc[2], fc[3], fc[4], fc[5], fc[6]);
          if (mx === 4 && empty.includes('yacht')) v += 4.2;
          else if (mx === 3 && (empty.includes('fullHouse') || empty.includes('fourKind'))) v += 2.2;
          if (desperateTrailing && empty.includes('yacht') && mx >= 3) v += 5.5;
        }
        evSum += v * o.ways;
      }
      const ev = evSum / totalWays;

      if (mask === 31) keepAllEV = ev;
      // 중급 봇은 아주 미세한 우위면 그냥 멈추거나 약간의 노이즈 허용
      const adjEv = (diff === 'normal' && rerollCount > 0) ? (ev - 0.35) : ev;
      if (adjEv > bestEV) {
        bestEV = adjEv;
        bestMask = mask;
      }
    }

    const keep = [0, 1, 2, 3, 4].map(i => !!(bestMask & (1 << i)));
    const stopEarly = (bestMask === 31) || (keepAllEV >= bestEV - 0.15);
    return { keep, stopEarly };
  }

  function decideBotCategory(dice, scores, oppScores, diff) {
    return evaluateTerminalScoreChoice(dice, scores, oppScores, diff || 'normal').catId;
  }

  return {
    UPPER_IDS,
    LOWER_IDS,
    ALL_CATEGORIES,
    CATEGORY_MAP,
    UPPER_BONUS_THRESHOLD,
    UPPER_BONUS_POINTS,
    EMOTES,
    scoreCategory,
    getMatchingIndices,
    detectSpecialCombo,
    computeTotals,
    getEmptyCategories,
    createEmptyScores,
    chooseBestAutoCategory,
    createInitialGameState,
    applyScoreSelection,
    decideBotKeep,
    decideBotCategory
  };
}));

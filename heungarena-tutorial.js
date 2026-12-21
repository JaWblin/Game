/* ==========================================================================
   흥 아레나 (HEUNG ARENA) - 고정 시드 스포트라이트 인터랙티브 튜토리얼
   - 클래식 튜토리얼 (7단계): 화면 안내 → 다른 색 3개 → 같은 색 2개(4개↑ 규칙)
     → 1성 제작 & 할인 체감 → 예약+태양 → 태양 대체 제작 → 수호 정령 자동 방문 & 15점 승리
   - 듀얼 튜토리얼 (8단계): 3종 승리 조건 → 직선 3개 획득 → 같은 색 3개 인장 지급
     → 리필 후 내 인장 사용 → 태양+예약 → 특수 능력 발동 → 왕관 3개 수호 정령 선택 → 즉시 승리
   ========================================================================== */
(function (global) {
  'use strict';

  const Data = global.HeungArenaData;
  const Engine = global.HeungArenaEngine;

  function makeCard(id, tier, bonus, points, crowns, ability, cost, title) {
    return {
      id, tier, bonus, bonusCount: 1, points, crowns: crowns || 0,
      ability: ability || null, cost,
      artKey: `${(bonus && bonus !== 'wild') ? bonus : 'mystic'}_${tier}`,
      title
    };
  }

  // =========================================================================
  // 1) 클래식 고정 시드 초기 상태 (7단계 완벽 시나리오)
  // =========================================================================
  function createClassicTutorialState(nick) {
    const pMe = {
      idx: 0, uid: 'tut_me', name: nick || 'zl존흥진', avatarId: 0, isBot: false,
      cores: Engine.emptyCoreMap(),
      cards: [],
      reserved: [],
      guardians: [],
      privileges: 0, guardiansClaimed: 0
    };
    const pOpp = {
      idx: 1, uid: 'tut_opp', name: '초급 봇', avatarId: 5, isBot: true, botLevel: 'easy',
      cores: Object.assign(Engine.emptyCoreMap(), { mystic: 1, flame: 1 }),
      cards: [],
      reserved: [],
      guardians: [],
      privileges: 0, guardiansClaimed: 0
    };

    const market = {
      1: [
        makeCard('TC1_1', 1, 'frost',  0, 0, null, { frost: 1, mystic: 1, nature: 1 }, '서리 옹달샘'),
        makeCard('TC1_2', 1, 'nature', 1, 0, null, { frost: 2, flame: 2 },             '초록 계곡'),
        makeCard('TC1_3', 1, 'mystic', 0, 0, null, { nature: 2, shadow: 1 },           '신비 사당'),
        makeCard('TC1_4', 1, 'flame',  0, 0, null, { frost: 1, shadow: 2 },            '화로 공방')
      ],
      2: [
        makeCard('TC2_1', 2, 'frost',  2, 0, null, { frost: 3, mystic: 2 },            '얼음 다리'),
        makeCard('TC2_2', 2, 'mystic', 2, 0, null, { nature: 4, flame: 1 },            '차원문 제단'),
        makeCard('TC2_3', 2, 'nature', 1, 0, null, { shadow: 3, frost: 2 },            '폭포 정자'),
        makeCard('TC2_4', 2, 'flame',  2, 0, null, { flame: 5 },                       '용암 대장간')
      ],
      3: [
        makeCard('TC3_1', 3, 'frost',  4, 0, null, { frost: 5, flame: 3 },             '서리 부유성'),
        makeCard('TC3_2', 3, 'mystic', 4, 0, null, { mystic: 7 },                      '성운 수정성'),
        makeCard('TC3_3', 3, 'nature', 3, 0, null, { frost: 3, mystic: 3, flame: 3 },  '세계수 성채'),
        makeCard('TC3_4', 3, 'shadow', 5, 0, null, { flame: 7, shadow: 3 },            '월광 대성당')
      ]
    };

    return {
      mode: 'classic',
      phase: 'playing',
      round: 1,
      turnIndex: 0,
      turnSeq: 1,
      turnStartedAt: Date.now(),
      timeLimit: 0, // 튜토리얼은 타이머 OFF
      players: [pMe, pOpp],
      decks: {
        1: [makeCard('TC1_R', 1, 'shadow', 0, 0, null, { frost: 2, mystic: 1 }, '달빛 아치')],
        2: [makeCard('TC2_R', 2, 'shadow', 2, 0, null, { shadow: 5 }, '달빛 천문대')],
        3: [makeCard('TC3_R', 3, 'flame', 4, 0, null, { flame: 7 }, '화염 성채')]
      },
      market,
      guardians: [
        { id: 'TG0', artIdx: 0, name: '별빛 여우 수호령', points: 3, req: { frost: 3, mystic: 3 } },
        { id: 'TG1', artIdx: 1, name: '갑옷 곰 수호령',   points: 3, req: { nature: 4, flame: 4 } },
        { id: 'TG2', artIdx: 2, name: '설원 부엉이 수호령', points: 3, req: { frost: 4, shadow: 4 } }
      ],
      // 서리·신비·자연 4개, 화염 4개, 어둠 3개(4개 미만 → 2개 불가 설명용!), 태양 5개
      bank: { frost: 4, mystic: 4, nature: 4, flame: 4, shadow: 3, prism: 0, sun: 5 },
      grid: [], bag: [], privilegesPool: 0, mainActionDone: false, extraTurn: false,
      finalRound: false, winnerIndices: [], winReason: '', pendingQueue: [],
      logs: [{ id: 1, text: '🎓 클래식 튜토리얼 시작! 고글 여우 루미와 함께 15점에 도전해요.', tag: 'system', ts: Date.now() }],
      logSeq: 1, eventSeq: 0, lastEvent: null
    };
  }

  // =========================================================================
  // 2) 듀얼 고정 시드 초기 상태 (8단계 완벽 시나리오)
  // =========================================================================
  function createDuelTutorialState(nick) {
    const pMe = {
      idx: 0, uid: 'tut_me', name: nick || 'zl존흥진', avatarId: 0, isBot: false,
      cores: Object.assign(Engine.emptyCoreMap(), { frost: 1 }),
      cards: [
        makeCard('TD0_BASE', 1, 'frost', 1, 0, null, { flame: 2 }, '서리 옹달샘')
      ],
      reserved: [],
      guardians: [],
      privileges: 0, guardiansClaimed: 0
    };
    const pOpp = {
      idx: 1, uid: 'tut_opp', name: '초급 봇', avatarId: 5, isBot: true, botLevel: 'easy',
      cores: Object.assign(Engine.emptyCoreMap(), { mystic: 2, nature: 1 }),
      cards: [],
      reserved: [],
      guardians: [],
      privileges: 1, guardiansClaimed: 0
    };

    // 5×5 고정 그리드:
    // Row 0: frost, mystic, nature, flame, shadow
    // Row 1: flame, flame,  flame,  prism, sun   <- (1,0)-(1,1)-(1,2) 같은 색 3개 화염! (1,4) 태양!
    // Row 2: nature, frost, mystic, shadow, prism
    // Row 3: mystic, nature, frost, flame, sun
    // Row 4: shadow, frost, mystic, nature, flame
    const grid = [
      'frost',  'mystic', 'nature', 'flame',  'shadow',
      'flame',  'flame',  'flame',  'prism',  'sun',
      'nature', 'frost',  'mystic', 'shadow', 'prism',
      'mystic', 'nature', 'frost',  'flame',  'sun',
      'shadow', 'frost',  'mystic', 'nature', 'flame'
    ];

    const market = {
      1: [
        makeCard('TD1_1', 1, 'flame',  1, 1, 'extra_turn', { frost: 1, mystic: 1, nature: 1 }, '불씨 화덕'),
        makeCard('TD1_2', 1, 'mystic', 1, 2, 'steal',      { flame: 3 },                       '신비 사당'),
        makeCard('TD1_3', 1, 'wild',   1, 0, 'wild',       { frost: 1, flame: 1 },             '공명 석비'),
        makeCard('TD1_4', 1, 'nature', 0, 1, 'privilege',  { mystic: 2, prism: 1 },            '고목 쉼터'),
        makeCard('TD1_5', 1, 'shadow', 1, 0, null,         { shadow: 2, flame: 1 },            '달빛 아치')
      ],
      2: [
        makeCard('TD2_1', 2, 'frost',  2, 2, 'take_same',  { frost: 2, flame: 2 },             '얼음 다리'),
        makeCard('TD2_2', 2, 'mystic', 2, 1, 'steal',      { mystic: 3, nature: 2 },           '차원문 제단'),
        makeCard('TD2_3', 2, 'nature', 2, 1, null,         { nature: 4, flame: 1 },            '폭포 정자'),
        makeCard('TD2_4', 2, 'flame',  3, 0, null,         { flame: 4, shadow: 2 },            '용암 대장간')
      ],
      3: [
        makeCard('TD3_1', 3, 'frost',  5, 2, 'extra_turn', { frost: 2, flame: 2, mystic: 1 },  '서리 부유성'),
        makeCard('TD3_2', 3, 'mystic', 4, 2, null,         { mystic: 5, prism: 1 },            '성운 수정성'),
        makeCard('TD3_3', 3, 'shadow', 4, 1, 'steal',      { shadow: 5, flame: 2 },            '월광 대성당')
      ]
    };

    return {
      mode: 'duel',
      phase: 'playing',
      round: 1,
      turnIndex: 0,
      turnSeq: 1,
      turnStartedAt: Date.now(),
      timeLimit: 0,
      players: [pMe, pOpp],
      decks: {
        1: [makeCard('TD1_R', 1, 'frost', 1, 0, null, { frost: 2 }, '빙결 동굴')],
        2: [makeCard('TD2_R', 2, 'flame', 2, 1, null, { flame: 4 }, '불길 회랑')],
        3: [makeCard('TD3_R', 3, 'nature', 4, 1, null, { nature: 6 }, '세계수 성채')]
      },
      market,
      guardians: Data.DUEL_GUARDIANS.map(g => JSON.parse(JSON.stringify(g))),
      bank: Engine.emptyCoreMap(),
      grid,
      bag: ['frost', 'mystic', 'nature', 'flame', 'shadow', 'prism'],
      privilegesPool: 2,
      mainActionDone: false,
      extraTurn: false,
      finalRound: false,
      winnerIndices: [], winReason: '', pendingQueue: [],
      logs: [{ id: 1, text: '🎓 듀얼 튜토리얼 시작! 2인 전략 규칙을 8단계로 직접 체험해요.', tag: 'system', ts: Date.now() }],
      logSeq: 1, eventSeq: 0, lastEvent: null
    };
  }

  // =========================================================================
  // 3) 단계별 메타데이터 (스포트라이트 셀렉터, 말풍선 텍스트, 허용 액션 검사)
  // =========================================================================
  const CLASSIC_STEPS = [
    {
      step: 1, total: 7,
      title: '흥 아레나 클래식에 오신 걸 환영해요!',
      desc: '<b>원소 코어</b>를 모아 <b>정령 공방</b>에서 카드를 제작하고, 먼저 <b>15점</b>에 도달하면 승리해요! 위쪽의 <b>수호 정령</b>은 조건을 채우면 자동으로 찾아와 +3점을 줍니다.',
      selector: '#classicMarketPanel',
      confirmOnly: true
    },
    {
      step: 2, total: 7,
      title: '서로 다른 색 코어 3개 획득하기',
      desc: '아래 <b>원소 코어 공급처</b>에서 <b>서리 · 신비 · 자연</b> 코어를 하나씩 클릭해 3개를 고른 뒤 <b>[코어 획득 확정]</b>을 눌러보세요!',
      selector: '#classicBankPanel',
      hint: '서로 다른 색 3개를 골라 획득하세요.'
    },
    {
      step: 3, total: 7,
      title: '같은 색 코어 2개 획득 (4개 이상 규칙!)',
      desc: '공급처에 <b>4개 이상</b> 남은 코어만 같은 색 2개를 가져올 수 있어요. (어둠은 3개라 불가!) <b>화염 코어(4개)</b>를 두 번 클릭해 2개를 가져와 보세요!',
      selector: '#classicBankPanel',
      hint: '4개 이상 남은 화염 코어를 2번 눌러 획득하세요.'
    },
    {
      step: 4, total: 7,
      title: '1성 정령 카드 제작 → 영구 할인 체감!',
      desc: '빛나는 <b>[서리 옹달샘]</b> 카드를 눌러 <b>[카드 제작]</b>을 해보세요! 제작하면 <b>서리 보너스 +1</b>이 영구히 생겨 다음 카드부터 서리 비용이 1개씩 할인됩니다!',
      selector: '[data-card-id="TC1_1"]',
      hint: '빛나는 1성 [서리 옹달샘] 카드를 제작하세요.'
    },
    {
      step: 5, total: 7,
      title: '카드 예약(찜) & 태양 코어 획득',
      desc: '갖고 싶은 카드를 상대에게 뺏기기 전에 찜할 수 있어요! <b>[초록 계곡]</b> 카드를 눌러 <b>[카드 예약]</b>을 선택하면 카드가 찜 되고 조커인 <b>태양 코어 1개</b>를 받아요!',
      selector: '[data-card-id="TC1_2"]',
      hint: '[초록 계곡] 카드를 눌러 예약(찜)하세요.'
    },
    {
      step: 6, total: 7,
      title: '태양 코어로 부족한 색 대체해 예약 카드 제작!',
      desc: '방금 예약한 <b>[초록 계곡]</b> 썸네일을 내 패널에서 클릭해 확대하고 <b>[카드 제작]</b>을 눌러보세요! 부족한 서리 코어를 <b>태양 코어(조커)</b>가 대신 채워줍니다!',
      selector: '#myReservedWrap',
      hint: '내 패널의 예약 카드 썸네일을 클릭해 제작하세요.'
    },
    {
      step: 7, total: 7,
      title: '수호 정령 자동 방문(+3점) & 15점 승리!',
      desc: '마지막 단계! <b>[얼음 다리]</b> 카드를 제작하면 서리 보너스 3개·신비 보너스 3개가 충족되어 <b>별빛 여우 수호령(+3점)</b>이 자동 방문하며 <b>15점 승리</b>를 달성합니다!',
      selector: '[data-card-id="TC2_1"]',
      hint: '빛나는 [얼음 다리] 카드를 제작해 15점을 달성하세요!'
    }
  ];

  const DUEL_STEPS = [
    {
      step: 1, total: 8,
      title: '흥 아레나 듀얼 — 3가지 즉시 승리 조건!',
      desc: '듀얼은 1:1 대결! <b>① 점수 20점</b>, <b>② 왕관 10개</b>, <b>③ 단일 속성 점수 10점</b> 중 <b>하나만</b> 먼저 달성해도 턴 종료 시 즉시 승리합니다!',
      selector: '#myVictoryGauges',
      confirmOnly: true
    },
    {
      step: 2, total: 8,
      title: '5×5 코어 그리드: 직선 인접 1~3개 획득',
      desc: '코어 그리드에서 가로·세로·대각선으로 <b>빈칸 없이 인접한 1~3개(태양 제외)</b>를 골라보세요! 맨 윗줄 <b>서리 · 신비 · 자연</b> 3칸을 차례로 클릭하고 확정하세요.',
      selector: '#duelGridBoard',
      hint: '맨 윗줄(서리·신비·자연) 직선 3개를 골라 획득하세요.'
    },
    {
      step: 3, total: 8,
      title: '같은 색 3개(또는 프리즘 2개) → 상대 인장 지급!',
      desc: '한 번에 <b>같은 색 3개</b> 또는 <b>프리즘 2개</b>를 가져오면 상대에게 <b>축복 인장 1개</b>가 넘어갑니다! 둘째 줄 <b>화염 코어 3개</b>를 직선으로 가져와 인장이 이동하는 걸 확인해 보세요.',
      selector: '#duelGridBoard',
      hint: '둘째 줄 화염 코어 3개를 직선으로 선택해 획득하세요.'
    },
    {
      step: 4, total: 8,
      title: '코어 채우기(리필) & 내 축복 인장 사용!',
      desc: '먼저 아래 <b>[코어 채우기]</b>로 보드를 나선형으로 리필해 보고, 바로 이어서 내 <b>[인장 사용]</b> 버튼을 눌러 그리드에서 원하는 코어 1개를 가져와 보세요! *(둘 다 선택 행동이라 턴이 끝나지 않아요!)*',
      selector: '#duelGridActions',
      hint: '[코어 채우기] 후 [인장 사용]으로 그리드 코어 1개를 선택하세요.'
    },
    {
      step: 5, total: 8,
      title: '태양 코어 1개 + 카드 1장 예약(찜)',
      desc: '듀얼에서는 그리드에 <b>태양 코어</b>가 남아있을 때만 카드를 예약할 수 있어요! 3성 <b>[서리 부유성]</b> 카드를 눌러 <b>[태양 획득 + 예약]</b>을 실행해 보세요.',
      selector: '[data-card-id="TD3_1"]',
      hint: '3성 [서리 부유성] 카드를 눌러 예약하세요.'
    },
    {
      step: 6, total: 8,
      title: '특수 능력 카드 제작 (⚡추가 행동 발동!)',
      desc: '1성 <b>[불씨 화덕]</b>에는 <b>⚡추가 행동</b> 능력이 있어요! 지금 제작하면 턴이 상대에게 넘어가지 않고 <b>내가 한 번 더 연속 행동</b>합니다!',
      selector: '[data-card-id="TD1_1"]',
      hint: '빛나는 1성 [불씨 화덕]을 제작해 추가 행동을 발동하세요.'
    },
    {
      step: 7, total: 8,
      title: '왕관 3개 돌파 → 수호 정령 직접 선택!',
      desc: '연속 턴이에요! 왕관 2개가 붙은 1성 <b>[신비 사당]</b>을 제작하면 왕관이 <b>3개</b>가 되어, 위쪽 <b>수호 정령 4장 중 1장</b>을 직접 골라 영입할 수 있습니다!',
      selector: '[data-card-id="TD1_2"]',
      hint: '[신비 사당]을 제작한 뒤 원하는 수호 정령을 선택하세요.'
    },
    {
      step: 8, total: 8,
      title: '즉시 승리 조건 달성으로 피날레!',
      desc: '마지막 한 방! 예약해 둔 3성 <b>[서리 부유성]</b>을 제작하면 <b>단일 서리 속성 점수 10점 이상</b>을 달성해 즉시 승리합니다! 내 예약 카드를 눌러 제작해 보세요!',
      selector: '#myReservedWrap',
      hint: '내 예약 카드 [서리 부유성]을 제작해 즉시 승리하세요!'
    }
  ];

  global.HeungArenaTutorial = {
    createClassicTutorialState,
    createDuelTutorialState,
    CLASSIC_STEPS,
    DUEL_STEPS,
    makeCard
  };
})(window);

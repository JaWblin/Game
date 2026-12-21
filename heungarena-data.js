/* ==========================================================================
   흥 아레나 (HEUNG ARENA) - 공식 밸런스 데이터 & 확정 용어 정의
   - 클래식 모드: 정령 카드 90장 (1성 40 / 2성 30 / 3성 20) + 수호 정령 10장
   - 듀얼 모드:   정령 카드 67장 (1성 30 / 2성 24 / 3성 13) + 수호 정령 4장(고유 능력 포함)
   - 원작/타 게임 금지 용어 0% 준수
   ========================================================================== */
(function (global) {
  'use strict';

  const ELEMENTS = ['frost', 'mystic', 'nature', 'flame', 'shadow'];

  const CORE_META = {
    frost:  { id: 'frost',  name: '서리 코어',   short: '서리',  symbol: '❄️', color: '#38bdf8', dark: '#0369a1', glow: 'rgba(56,189,248,0.55)' },
    mystic: { id: 'mystic', name: '신비 코어',   short: '신비',  symbol: '🌀', color: '#a855f7', dark: '#6b21a8', glow: 'rgba(168,85,247,0.55)' },
    nature: { id: 'nature', name: '자연 코어',   short: '자연',  symbol: '🍃', color: '#22c55e', dark: '#15803d', glow: 'rgba(34,197,94,0.55)' },
    flame:  { id: 'flame',  name: '화염 코어',   short: '화염',  symbol: '🔥', color: '#ef4444', dark: '#b91c1c', glow: 'rgba(239,68,68,0.55)' },
    shadow: { id: 'shadow', name: '어둠 코어',   short: '어둠',  symbol: '🌙', color: '#475569', dark: '#0f172a', glow: 'rgba(148,163,184,0.50)' },
    prism:  { id: 'prism',  name: '프리즘 코어', short: '프리즘', symbol: '🌈', color: '#f472b6', dark: '#86198f', glow: 'rgba(244,114,182,0.65)' },
    sun:    { id: 'sun',    name: '태양 코어',   short: '태양',  symbol: '☀️', color: '#fbbf24', dark: '#b45309', glow: 'rgba(251,191,36,0.65)' }
  };

  const AVATARS = [
    { id: 0, name: '고글 여우',        nick: '루미' },
    { id: 1, name: '크리스탈 드래곤',  nick: '아르' },
    { id: 2, name: '부엉이 기사',      nick: '노아' },
    { id: 3, name: '후드 고양이',      nick: '네로' },
    { id: 4, name: '마법사 다람쥐',    nick: '카일' },
    { id: 5, name: '왕관 토끼',        nick: '에일라' },
    { id: 6, name: '갑옷 곰',          nick: '브루노' },
    { id: 7, name: '스카프 아기 호랑이', nick: '잭스' },
    { id: 8, name: '별빛 펭귄',        nick: '피피' },
    { id: 9, name: '망토 수달',        nick: '모모' }
  ];

  const EMOTES = [
    { id: 0, label: '안녕!' },
    { id: 1, label: '최고!' },
    { id: 2, label: '엉엉ㅠㅠ' },
    { id: 3, label: '?' },
    { id: 4, label: '쒸익!' },
    { id: 5, label: '포항항!' },
    { id: 6, label: 'ㅋ' },
    { id: 7, label: '하트♡' },
    { id: 8, label: '신나!' }
  ];

  const ABILITY_META = {
    extra_turn: { id: 'extra_turn', name: '추가 행동', icon: '⚡', desc: '이 턴이 끝난 뒤 한 번 더 연속으로 행동합니다.' },
    take_same:  { id: 'take_same',  name: '코어 회수', icon: '🧲', desc: '방금 제작한 카드와 같은 색의 코어 1개를 그리드에서 가져옵니다.' },
    steal:      { id: 'steal',      name: '코어 강탈', icon: '🧤', desc: '상대가 보유한 코어(태양 제외) 중 1개를 빼앗아 옵니다.' },
    privilege:  { id: 'privilege',  name: '인장 획득', icon: '📜', desc: '축복 인장 1개를 즉시 획득합니다.' },
    wild:       { id: 'wild',       name: '속성 동조', icon: '✨', desc: '내 보유 보너스 색상 중 1곳에 붙어 해당 속성 보너스로 작용합니다. (보유 보너스가 0개일 때는 제작 불가)' }
  };

  // 카드 이름(원소×티어별 분위기 있는 오리지널 명칭)
  const CARD_TITLES = {
    frost:  { 1: ['빙결 동굴', '서리 옹달샘', '눈꽃 쉼터', '수정 고드름', '얼음 오솔길', '빙정 채굴지', '찬바람 뜰', '서리 성소'],
              2: ['얼음 다리', '설원 전망대', '빙하 회랑', '서리 방벽', '눈보라 첨탑', '수정 폭포'],
              3: ['서리 부유성', '영원한 빙궁', '극광의 왕좌', '절대영도 성채'] },
    mystic: { 1: ['신비 사당', '보랏빛 등불', '별가루 제단', '공명 석비', '자수정 정자', '몽환의 오솔길', '에테르 우물', '성운 초소'],
              2: ['차원문 제단', '부유 마법진', '별빛 서고', '공명의 회랑', '자수정 관문', '신비의 거울'],
              3: ['성운 수정성', '천공 마탑', '차원의 궁전', '별빛 대성당'] },
    nature: { 1: ['고목 쉼터', '이끼 숲길', '반딧불 둥지', '새싹 연못', '버섯 오두막', '초록 계곡', '숲속 샘터', '덩굴 정원'],
              2: ['폭포 정자', '에메랄드 숲다리', '천년 고목 정원', '이슬 전망대', '숲의 성역', '생명의 뜰'],
              3: ['세계수 성채', '태고의 대수림', '생명의 왕관', '영원한 숲궁'] },
    flame:  { 1: ['화로 공방', '불씨 화덕', '작은 대장간', '붉은 석굴', '불꽃 모루', '열기 쉼터', '용암 우물', '화염 제련소'],
              2: ['용암 대장간', '불길 회랑', '홍련 용광로', '화산 요새', '불꽃 첨탑', '열사의 관문'],
              3: ['화염 성채', '태양불 요새', '용암 대성당', '불사조의 성'] },
    shadow: { 1: ['달빛 아치', '고요한 폐허', '밤안개 성문', '초승달 뜰', '그림자 돌길', '별밤 초소', '어둠의 우물', '월광 석조'],
              2: ['달빛 천문대', '심야의 첨탑', '황혼 관측소', '어둠의 회랑', '월식 제단', '밤하늘 다리'],
              3: ['월광 대성당', '오로라 흑성', '심연의 왕궁', '영원한 밤성채'] }
  };

  function elAt(baseIdx, offset) {
    return ELEMENTS[(baseIdx + offset) % 5];
  }

  function makeCost(pairs) {
    const c = {};
    pairs.forEach(([k, v]) => { if (v > 0) c[k] = (c[k] || 0) + v; });
    return c;
  }

  // =========================================================================
  // 1) 클래식 모드 공식 90장 (1성 40 / 2성 30 / 3성 20)
  // =========================================================================
  function buildClassicCards() {
    const cards = [];
    let uid = 1;

    // 1성 40장 (5색 × 8장 = 40)
    ELEMENTS.forEach((el, i) => {
      const specs = [
        { pts: 0, cost: [[elAt(i, 1), 1], [elAt(i, 2), 1], [elAt(i, 3), 1], [elAt(i, 4), 1]] },
        { pts: 0, cost: [[elAt(i, 1), 2], [elAt(i, 2), 1], [elAt(i, 3), 1], [elAt(i, 4), 1]] },
        { pts: 0, cost: [[elAt(i, 1), 2], [elAt(i, 2), 2], [elAt(i, 3), 1]] },
        { pts: 0, cost: [[elAt(i, 0), 1], [elAt(i, 1), 1], [elAt(i, 2), 3]] },
        { pts: 0, cost: [[elAt(i, 3), 2], [elAt(i, 4), 1]] },
        { pts: 0, cost: [[elAt(i, 2), 2], [elAt(i, 4), 2]] },
        { pts: 0, cost: [[elAt(i, 3), 3]] },
        { pts: 1, cost: [[elAt(i, 2), 4]] }
      ];
      specs.forEach((s, idx) => {
        cards.push({
          id: `C1_${uid++}`,
          tier: 1,
          bonus: el,
          bonusCount: 1,
          points: s.pts,
          crowns: 0,
          ability: null,
          cost: makeCost(s.cost),
          artKey: `${el}_1`,
          title: CARD_TITLES[el][1][idx % CARD_TITLES[el][1].length]
        });
      });
    });

    // 2성 30장 (5색 × 6장 = 30)
    ELEMENTS.forEach((el, i) => {
      const specs = [
        { pts: 1, cost: [[elAt(i, 1), 3], [elAt(i, 2), 2], [elAt(i, 3), 2]] },
        { pts: 1, cost: [[elAt(i, 0), 2], [elAt(i, 3), 3], [elAt(i, 4), 3]] },
        { pts: 2, cost: [[elAt(i, 2), 4], [elAt(i, 3), 2], [elAt(i, 4), 1]] },
        { pts: 2, cost: [[elAt(i, 1), 5]] },
        { pts: 2, cost: [[elAt(i, 2), 5], [elAt(i, 3), 3]] },
        { pts: 3, cost: [[elAt(i, 0), 6]] }
      ];
      specs.forEach((s, idx) => {
        cards.push({
          id: `C2_${uid++}`,
          tier: 2,
          bonus: el,
          bonusCount: 1,
          points: s.pts,
          crowns: 0,
          ability: null,
          cost: makeCost(s.cost),
          artKey: `${el}_2`,
          title: CARD_TITLES[el][2][idx % CARD_TITLES[el][2].length]
        });
      });
    });

    // 3성 20장 (5색 × 4장 = 20)
    ELEMENTS.forEach((el, i) => {
      const specs = [
        { pts: 3, cost: [[elAt(i, 1), 5], [elAt(i, 2), 3], [elAt(i, 3), 3], [elAt(i, 4), 3]] },
        { pts: 4, cost: [[elAt(i, 4), 7]] },
        { pts: 4, cost: [[elAt(i, 0), 3], [elAt(i, 1), 3], [elAt(i, 4), 7]] },
        { pts: 5, cost: [[elAt(i, 0), 3], [elAt(i, 4), 7]] }
      ];
      specs.forEach((s, idx) => {
        cards.push({
          id: `C3_${uid++}`,
          tier: 3,
          bonus: el,
          bonusCount: 1,
          points: s.pts,
          crowns: 0,
          ability: null,
          cost: makeCost(s.cost),
          artKey: `${el}_3`,
          title: CARD_TITLES[el][3][idx % CARD_TITLES[el][3].length]
        });
      });
    });

    return cards;
  }

  // 클래식 수호 정령 10종 (각 3점, 자동 방문)
  const CLASSIC_GUARDIANS = [
    { id: 'G0', artIdx: 0, name: '별빛 여우 수호령',   points: 3, req: { frost: 4, mystic: 4 } },
    { id: 'G1', artIdx: 1, name: '갑옷 곰 수호령',     points: 3, req: { mystic: 4, nature: 4 } },
    { id: 'G2', artIdx: 2, name: '설원 부엉이 수호령', points: 3, req: { nature: 4, flame: 4 } },
    { id: 'G3', artIdx: 3, name: '어둠 고양이 수호령', points: 3, req: { flame: 4, shadow: 4 } },
    { id: 'G4', artIdx: 4, name: '황금 드래곤 수호령', points: 3, req: { shadow: 4, frost: 4 } },
    { id: 'G5', artIdx: 5, name: '수정 사슴 수호령',   points: 3, req: { frost: 3, mystic: 3, nature: 3 } },
    { id: 'G6', artIdx: 6, name: '수정 거북 수호령',   points: 3, req: { mystic: 3, nature: 3, flame: 3 } },
    { id: 'G7', artIdx: 7, name: '불꽃 아기새 수호령', points: 3, req: { nature: 3, flame: 3, shadow: 3 } },
    { id: 'G8', artIdx: 8, name: '달빛 늑대 수호령',   points: 3, req: { flame: 3, shadow: 3, frost: 3 } },
    { id: 'G9', artIdx: 9, name: '별빛 고래 수호령',   points: 3, req: { shadow: 3, frost: 3, mystic: 3 } }
  ];

  // =========================================================================
  // 2) 듀얼 모드 공식 67장 (1성 30 / 2성 24 / 3성 13) + 수호 정령 4장(고유 능력)
  // =========================================================================
  function buildDuelCards() {
    const cards = [];
    let uid = 1;

    // 듀얼 1성 30장: 5색 × 5장(25) + 속성 동조 3장 + 고효율 무보너스/특수 2장 = 30장
    ELEMENTS.forEach((el, i) => {
      const specs = [
        // 1) 코어 회수 (저비용 엔진)
        { pts: 0, cr: 0, ab: 'take_same',  bc: 1, cost: [[elAt(i, 1), 2], [elAt(i, 2), 2]] },
        // 2) 인장 획득 (프리즘 1 포함)
        { pts: 0, cr: 0, ab: 'privilege',  bc: 1, cost: [[elAt(i, 2), 2], [elAt(i, 3), 1], ['prism', 1]] },
        // 3) 왕관 1개
        { pts: 0, cr: 1, ab: null,         bc: 1, cost: [[elAt(i, 3), 3]] },
        // 4) 승점 1점
        { pts: 1, cr: 0, ab: null,         bc: 1, cost: [[elAt(i, 1), 2], [elAt(i, 3), 1], [elAt(i, 4), 1]] },
        // 5) 추가 행동 (4색 조합)
        { pts: 0, cr: 0, ab: 'extra_turn', bc: 1, cost: [[elAt(i, 1), 1], [elAt(i, 2), 1], [elAt(i, 3), 1], [elAt(i, 4), 2]] }
      ];
      specs.forEach((s, idx) => {
        cards.push({
          id: `D1_${uid++}`,
          tier: 1,
          bonus: el,
          bonusCount: s.bc,
          points: s.pts,
          crowns: s.cr,
          ability: s.ab,
          cost: makeCost(s.cost),
          artKey: `${el}_1`,
          title: CARD_TITLES[el][1][idx % CARD_TITLES[el][1].length]
        });
      });
    });

    // 듀얼 1성 추가 5장 (속성 동조 3장 + 고효율 특수 2장) -> 총 30장!
    const d1Extras = [
      { bonus: 'wild', bc: 1, pts: 0, cr: 1, ab: 'wild',      art: 'mystic_1', title: '공명 프리즘 석비', cost: [['frost', 2], ['flame', 2], ['prism', 1]] },
      { bonus: 'wild', bc: 1, pts: 1, cr: 0, ab: 'wild',      art: 'nature_1', title: '조화의 원소 제단', cost: [['mystic', 2], ['nature', 2], ['shadow', 1]] },
      { bonus: 'wild', bc: 1, pts: 0, cr: 0, ab: 'wild',      art: 'frost_1',  title: '만색 수정 쉼터',   cost: [['nature', 2], ['shadow', 2], ['prism', 1]] },
      { bonus: null,   bc: 0, pts: 1, cr: 1, ab: 'privilege', art: 'flame_1',  title: '황금 인장 화덕',   cost: [['frost', 2], ['flame', 2], ['shadow', 1]] },
      { bonus: null,   bc: 0, pts: 1, cr: 1, ab: 'steal',     art: 'shadow_1', title: '그림자 약탈 석문', cost: [['mystic', 2], ['flame', 2], ['prism', 1]] }
    ];
    d1Extras.forEach(s => {
      cards.push({
        id: `D1_${uid++}`,
        tier: 1,
        bonus: s.bonus,
        bonusCount: s.bc,
        points: s.pts,
        crowns: s.cr,
        ability: s.ab,
        cost: makeCost(s.cost),
        artKey: s.art,
        title: s.title
      });
    });

    // 듀얼 2성 24장: 5색 × 4장(20) + 속성 동조 4장 = 24장
    ELEMENTS.forEach((el, i) => {
      const specs = [
        // 1) 더블 보너스! (단일 색 10점 루트 핵심)
        { pts: 1, cr: 0, ab: null,         bc: 2, cost: [[elAt(i, 1), 4], [elAt(i, 2), 2], ['prism', 1]] },
        // 2) 코어 강탈 + 승점 2
        { pts: 2, cr: 0, ab: 'steal',      bc: 1, cost: [[elAt(i, 2), 4], [elAt(i, 3), 2]] },
        // 3) 왕관 2개 + 승점 1 (수호 정령 & 10왕관 루트 핵심)
        { pts: 1, cr: 2, ab: null,         bc: 1, cost: [[elAt(i, 3), 5], [elAt(i, 4), 2]] },
        // 4) 코어 회수 + 왕관 1 + 승점 2
        { pts: 2, cr: 1, ab: 'take_same',  bc: 1, cost: [[elAt(i, 0), 2], [elAt(i, 4), 4], ['prism', 1]] }
      ];
      specs.forEach((s, idx) => {
        cards.push({
          id: `D2_${uid++}`,
          tier: 2,
          bonus: el,
          bonusCount: s.bc,
          points: s.pts,
          crowns: s.cr,
          ability: s.ab,
          cost: makeCost(s.cost),
          artKey: `${el}_2`,
          title: CARD_TITLES[el][2][idx % CARD_TITLES[el][2].length]
        });
      });
    });

    const d2Wilds = [
      { pts: 2, cr: 0, ab: 'wild', art: 'mystic_2', title: '차원 동조 관문', cost: [['frost', 3], ['mystic', 3], ['prism', 1]] },
      { pts: 1, cr: 1, ab: 'wild', art: 'nature_2', title: '생명 공명 회랑', cost: [['nature', 3], ['flame', 3], ['prism', 1]] },
      { pts: 2, cr: 1, ab: 'wild', art: 'flame_2',  title: '불꽃 동조 제단', cost: [['flame', 4], ['shadow', 3], ['prism', 1]] },
      { pts: 3, cr: 0, ab: 'wild', art: 'shadow_2', title: '월광 동조 첨탑', cost: [['shadow', 4], ['frost', 3], ['prism', 1]] }
    ];
    d2Wilds.forEach(s => {
      cards.push({
        id: `D2_${uid++}`,
        tier: 2,
        bonus: 'wild',
        bonusCount: 1,
        points: s.pts,
        crowns: s.cr,
        ability: s.ab,
        cost: makeCost(s.cost),
        artKey: s.art,
        title: s.title
      });
    });

    // 듀얼 3성 13장: 5색 × 2장(10) + 속성 동조 2장 + 초고점수 피니셔 1장 = 13장
    ELEMENTS.forEach((el, i) => {
      const specs = [
        // 1) 고점수 3~4점 + 왕관 2개
        { pts: 3, cr: 2, ab: null,         bc: 1, cost: [[elAt(i, 1), 5], [elAt(i, 2), 3], [elAt(i, 3), 2], ['prism', 1]] },
        // 2) 고점수 4점 + 추가 행동 or 코어 강탈
        { pts: 4, cr: 1, ab: i % 2 === 0 ? 'extra_turn' : 'steal', bc: 1, cost: [[elAt(i, 0), 3], [elAt(i, 4), 6], ['prism', 1]] }
      ];
      specs.forEach((s, idx) => {
        cards.push({
          id: `D3_${uid++}`,
          tier: 3,
          bonus: el,
          bonusCount: s.bc,
          points: s.pts,
          crowns: s.cr,
          ability: s.ab,
          cost: makeCost(s.cost),
          artKey: `${el}_3`,
          title: CARD_TITLES[el][3][idx % CARD_TITLES[el][3].length]
        });
      });
    });

    const d3Extras = [
      { bonus: 'wild', bc: 1, pts: 3, cr: 2, ab: 'wild',       art: 'mystic_3', title: '천공 공명 대성당', cost: [['frost', 3], ['mystic', 3], ['nature', 3], ['prism', 1]] },
      { bonus: 'wild', bc: 1, pts: 4, cr: 0, ab: 'wild',       art: 'flame_3',  title: '만색 불사조 궁전', cost: [['nature', 3], ['flame', 3], ['shadow', 3], ['prism', 1]] },
      { bonus: null,   bc: 0, pts: 5, cr: 2, ab: 'extra_turn', art: 'shadow_3', title: '영원한 오로라 왕관', cost: [['frost', 3], ['mystic', 3], ['flame', 3], ['shadow', 3], ['prism', 1]] }
    ];
    d3Extras.forEach(s => {
      cards.push({
        id: `D3_${uid++}`,
        tier: 3,
        bonus: s.bonus,
        bonusCount: s.bc,
        points: s.pts,
        crowns: s.cr,
        ability: s.ab,
        cost: makeCost(s.cost),
        artKey: s.art,
        title: s.title
      });
    });

    return cards;
  }

  // 듀얼 수호 정령 4장 (공식 스플랜더 듀얼 4종 고유 능력 100% 반영!)
  const DUEL_GUARDIANS = [
    { id: 'DG0', artIdx: 0, name: '별빛 여우 수호령',   points: 2, ability: 'extra_turn', desc: '점수 +2 · 즉시 추가 행동!' },
    { id: 'DG1', artIdx: 1, name: '갑옷 곰 수호령',     points: 2, ability: 'steal',      desc: '점수 +2 · 상대 코어 1개 강탈!' },
    { id: 'DG2', artIdx: 2, name: '설원 부엉이 수호령', points: 2, ability: 'privilege',  desc: '점수 +2 · 축복 인장 1개 획득!' },
    { id: 'DG3', artIdx: 4, name: '황금 드래곤 수호령', points: 3, ability: null,         desc: '점수 +3 (최고 승점 수호령)' }
  ];

  // 5×5 듀얼 코어 그리드 중앙(2,2)부터 바깥으로 도는 공식 나선형(Spiral) 배치 좌표 25개
  const DUEL_SPIRAL_COORDS = [
    [2,2],
    [2,3], [3,3], [3,2], [3,1], [2,1], [1,1], [1,2], [1,3],
    [1,4], [2,4], [3,4], [4,4], [4,3], [4,2], [4,1], [4,0],
    [3,0], [2,0], [1,0], [0,0], [0,1], [0,2], [0,3], [0,4]
  ];

  global.HeungArenaData = {
    ELEMENTS,
    CORE_META,
    AVATARS,
    EMOTES,
    ABILITY_META,
    CLASSIC_GUARDIANS,
    DUEL_GUARDIANS,
    DUEL_SPIRAL_COORDS,
    buildClassicCards,
    buildDuelCards
  };
})(window);

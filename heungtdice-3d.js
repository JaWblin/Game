/* ==========================================================================
   흥트 다이스 (Heungt Dice) v3 - 완전 항공뷰 · 공중 컵 · 3종 네이비 테마 · A안 분리
   - 골드 테두리 전면 제거 + 3종 네이비 테마 실시간 전환 (에메랄드 / 로열 코발트 / 플럼 버건디)
   - 완전 항공뷰(Top-down) 시점 + 트레이 안쪽 벨벳 바닥 선명 노출 (베이스 높이 보정)
   - 컵 위치 2단계 완전 분리:
       1) Keep 선택 / 대기 시: 트레이 오른쪽 바깥(겹침 0%)
       2) 흔들기 / 투척 시: 트레이 위 공중(y=3.65, 바닥에 그림자, 항공뷰로 컵 안 주사위 선명!)
   - A안 오작동 0% UX:
       * 굴림 완료 시 리롤 주사위가 트레이 중앙에 큼직하게 가로 일렬 정렬 → 클릭으로 HOLD
       * 선택 상태에서는 바닥/주사위 실수 드래그로 절대 굴러가지 않음!
       * 오른쪽 컵 클릭(또는 드래그) 시에만 주워담기 → 공중 흔들기 진입 → 흔들어 휙! 투척
       * [↩️ HOLD 다시 고르기] 버튼으로 언제든 선택 화면 복귀
   - 두꺼운 물리 내벽 + 매 서브스텝 강제 경계 보정으로 트레이 이탈 0.00% 보장
   ========================================================================== */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import * as CANNON from 'https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js';

// 주사위 로컬 6면 매핑 (마주보는 면 합 = 7, +Y가 1)
// BoxGeometry 6개 material group 순서: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z
const FACE_VALUES = [3, 4, 1, 6, 2, 5];
const FACE_NORMALS = [
  new THREE.Vector3(1, 0, 0),   // 3
  new THREE.Vector3(-1, 0, 0),  // 4
  new THREE.Vector3(0, 1, 0),   // 1
  new THREE.Vector3(0, -1, 0),  // 6
  new THREE.Vector3(0, 0, 1),   // 2
  new THREE.Vector3(0, 0, -1)   // 5
];

const FACE_UP_QUAT = {
  1: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)),
  2: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
  3: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)),
  4: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)),
  5: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
  6: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0))
};

// 3종 네이비 기반 보드 테마 팔레트 (골드 테두리 ZERO!)
const BOARD_THEMES = {
  emerald: {
    id: 'emerald',
    feltCenter: '#207a72',
    feltBase: '#13524d',
    feltDark: '#0a2f2d',
    feltLine: 'rgba(167, 243, 228, 0.24)',
    feltFill: 'rgba(167, 243, 228, 0.06)',
    trayColor: 0x162742,
    trayRimColor: 0x456791,
    cradleColor: 0x0b1627,
    holdRimColor: 0x3b5b82,
    cupTop: '#243c5e',
    cupMid: '#182b47',
    cupBot: '#101e33',
    cupStitch: 'rgba(155, 225, 212, 0.45)',
    cupRimColor: 0x5d82ab,
    cupBotColor: 0x122238,
    cupInnerColor: 0x124d48,
    cupInnerFloorColor: 0x0d3b37,
    highlightHex: 0x3fd3b8,
    rimLightHex: 0x8be8d8
  },
  cobalt: {
    id: 'cobalt',
    feltCenter: '#2c5fb3',
    feltBase: '#1b3e7c',
    feltDark: '#0f234a',
    feltLine: 'rgba(180, 218, 255, 0.25)',
    feltFill: 'rgba(180, 218, 255, 0.06)',
    trayColor: 0x17294a,
    trayRimColor: 0x5276ad,
    cradleColor: 0x0c1830,
    holdRimColor: 0x466ba6,
    cupTop: '#253f6e',
    cupMid: '#192d54',
    cupBot: '#11203d',
    cupStitch: 'rgba(173, 214, 255, 0.48)',
    cupRimColor: 0x6f98cf,
    cupBotColor: 0x122345,
    cupInnerColor: 0x1d508f,
    cupInnerFloorColor: 0x143a6b,
    highlightHex: 0x63b3ff,
    rimLightHex: 0x99ccff
  },
  burgundy: {
    id: 'burgundy',
    feltCenter: '#87294c',
    feltBase: '#611c36',
    feltDark: '#360d1c',
    feltLine: 'rgba(250, 200, 216, 0.24)',
    feltFill: 'rgba(250, 200, 216, 0.06)',
    trayColor: 0x1b263b,
    trayRimColor: 0x5c6d87,
    cradleColor: 0x0f1624,
    holdRimColor: 0x4f5f7a,
    cupTop: '#273550',
    cupMid: '#1b263b',
    cupBot: '#121a2b',
    cupStitch: 'rgba(242, 180, 198, 0.46)',
    cupRimColor: 0x798ba8,
    cupBotColor: 0x141d30,
    cupInnerColor: 0x691f3b,
    cupInnerFloorColor: 0x4c142a,
    highlightHex: 0xe87996,
    rimLightHex: 0xf4a9bc
  }
};

// 보드 치수 (깊은 벽 = 주사위 2배 높이 → 시각·물리 완벽 격납)
const DIE_SIZE = 0.98;
const DIE_HALF = DIE_SIZE / 2;

const BED_W = 8.2;       // 내부 벨벳 X 폭 (-4.1 ~ +4.1)
const BED_D = 5.3;       // 내부 벨벳 Z 깊이
const BED_Z_CENTER = 0.85;
const BED_X_MIN = -BED_W / 2;
const BED_X_MAX =  BED_W / 2;
const BED_Z_MIN = BED_Z_CENTER - BED_D / 2; // -1.80
const BED_Z_MAX = BED_Z_CENTER + BED_D / 2; // +3.50

const WALL_VISUAL_H = 1.88; // 주사위 높이(0.98)의 약 2배!
const HOLD_Z = -2.92;       // 상단 일체형 3D HOLD 홈 5칸의 Z 좌표
const HOLD_Y = 1.15;        // HOLD 홈 바닥 높이
const HOLD_X_LIST = [-3.04, -1.52, 0, 1.52, 3.04];

// 트레이 외곽 치수 (X: -4.875 ~ +4.875, Z: -4.275 ~ +4.275)
const OUTER_W = 9.75;
const OUTER_D = 8.55;
const OUTER_R = 0.82;

// 컵 치수 (항공뷰에서 컵 속 주사위들이 훤히 보이는 넓고 안정적인 비율!)
const CUP_TOP_R = 1.38;
const CUP_BOT_R = 1.08;
const CUP_H = 2.15;

// 약한 던지기(고민/미투척) 임계치
const MIN_DRAG_DIST = 62;     // px
const MIN_THROW_SPEED = 0.38; // px/ms

// ---------------------------------------------------------------------------
// 1) 완벽한 둥근 모서리 3D 주사위 지오메트리
// ---------------------------------------------------------------------------
function createRoundedDiceGeometry(size, radius, segments) {
  const seg = segments || 10;
  const geo = new THREE.BoxGeometry(size, size, size, seg, seg, seg);
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const half = size / 2;
  const inner = Math.max(0.01, half - radius);
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  const d = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    c.set(
      THREE.MathUtils.clamp(v.x, -inner, inner),
      THREE.MathUtils.clamp(v.y, -inner, inner),
      THREE.MathUtils.clamp(v.z, -inner, inner)
    );
    d.subVectors(v, c);
    const len = d.length();
    if (len > 1e-6) {
      d.divideScalar(len);
      pos.setXYZ(i, c.x + d.x * radius, c.y + d.y * radius, c.z + d.z * radius);
      norm.setXYZ(i, d.x, d.y, d.z);
    }
  }
  pos.needsUpdate = true;
  norm.needsUpdate = true;
  return geo;
}

function createRoundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function createRoundedHolePath(cx, cy, w, h, r) {
  const p = new THREE.Path();
  const x = cx - w / 2;
  const y = cy - h / 2;
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r);
  p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h);
  p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r);
  p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

// ---------------------------------------------------------------------------
// 2) 고해상도 프로시저럴 텍스처 (아이보리 음각 주사위 · 테마별 벨벳 & 컵)
// ---------------------------------------------------------------------------
function createDieFaceTextures(num) {
  const S = 512;
  const cCol = document.createElement('canvas');
  cCol.width = S; cCol.height = S;
  const ctx = cCol.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = S; cBump.height = S;
  const btx = cBump.getContext('2d');

  // 깔끔하고 밝은 진주 아이보리 바탕
  const bg = ctx.createRadialGradient(S * 0.44, S * 0.40, 24, S * 0.5, S * 0.5, S * 0.72);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(0.65, '#f6f0e2');
  bg.addColorStop(1, '#e3d8c4');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  btx.fillStyle = '#e8e8e8';
  btx.fillRect(0, 0, S, S);

  const pos = {
    tl: [148, 148], tr: [364, 148],
    ml: [148, 256], mc: [256, 256], mr: [364, 256],
    bl: [148, 364], br: [364, 364]
  };
  const layouts = {
    1: ['mc'],
    2: ['tl', 'br'],
    3: ['tl', 'mc', 'br'],
    4: ['tl', 'tr', 'bl', 'br'],
    5: ['tl', 'tr', 'mc', 'bl', 'br'],
    6: ['tl', 'tr', 'ml', 'mr', 'bl', 'br']
  };

  const isOne = num === 1;
  const r = isOne ? 58 : 39;

  for (const key of layouts[num]) {
    const [x, y] = pos[key];

    ctx.beginPath();
    ctx.arc(x + 2, y + 4, r + 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x - 1, y - 2, r + 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(110, 100, 82, 0.30)';
    ctx.fill();

    const pipGrad = ctx.createRadialGradient(x + r * 0.22, y + r * 0.25, r * 0.08, x, y, r);
    if (isOne) {
      pipGrad.addColorStop(0, '#e63946');
      pipGrad.addColorStop(0.55, '#b81524');
      pipGrad.addColorStop(1, '#5e0710');
    } else {
      pipGrad.addColorStop(0, '#3a4252');
      pipGrad.addColorStop(0.55, '#181c26');
      pipGrad.addColorStop(1, '#07090d');
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = pipGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x + r * 0.28, y + r * 0.28, r * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = isOne ? 'rgba(255,205,210,0.4)' : 'rgba(255,255,255,0.22)';
    ctx.fill();

    const bGrad = btx.createRadialGradient(x, y, r * 0.08, x, y, r + 6);
    bGrad.addColorStop(0, '#101010');
    bGrad.addColorStop(0.76, '#484848');
    bGrad.addColorStop(1, '#e8e8e8');
    btx.beginPath();
    btx.arc(x, y, r + 6, 0, Math.PI * 2);
    btx.fillStyle = bGrad;
    btx.fill();
  }

  const map = new THREE.CanvasTexture(cCol);
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(cBump);
  bumpMap.anisotropy = 4;
  return { map, bumpMap };
}

function createVelvetTexture(theme) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');

  const grad = ctx.createRadialGradient(S * 0.5, S * 0.48, 40, S * 0.5, S * 0.5, S * 0.68);
  grad.addColorStop(0, theme.feltCenter);
  grad.addColorStop(0.58, theme.feltBase);
  grad.addColorStop(1, theme.feltDark);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // 벨벳 미세 섬유결
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.062)';
    ctx.fillRect(x, y, 2, 2);
  }

  // 모던 기하학 중앙 엠블럼 (골드 대신 각 테마의 은은한 파스텔/실버 라인!)
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.strokeStyle = theme.feltLine;
  ctx.fillStyle = theme.feltFill;
  ctx.lineWidth = 3;

  ctx.beginPath(); ctx.arc(0, 0, 175, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([12, 12]);
  ctx.beginPath(); ctx.arc(0, 0, 134, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  // 미니멀 다이아몬드 4각 문양
  ctx.beginPath();
  ctx.moveTo(0, -86);
  ctx.lineTo(86, 0);
  ctx.lineTo(0, 86);
  ctx.lineTo(-86, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();

  // 내벽 주변 부드러운 그림자 비네팅
  const vig = ctx.createRadialGradient(S / 2, S / 2, S * 0.36, S / 2, S / 2, S * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(3,8,18,0.44)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, S, S);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCupOuterTexture(theme) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, theme.cupTop);
  grad.addColorStop(0.5, theme.cupMid);
  grad.addColorStop(1, theme.cupBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(200,225,255,0.036)' : 'rgba(2,6,14,0.075)';
    ctx.beginPath();
    ctx.arc(x, y, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 은은한 테마 포인트 스티치 (골드 제거!)
  ctx.strokeStyle = theme.cupStitch;
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(0, 40); ctx.lineTo(S, 40);
  ctx.moveTo(0, S - 40); ctx.lineTo(S, S - 40);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// 3) 메인 3D 씬 컨트롤러
// ---------------------------------------------------------------------------
function createScene(options) {
  const container = options.container;
  const audio = options.audio || window.HeungtdiceAudio;
  const initialThemeId = (options.theme && BOARD_THEMES[options.theme]) ? options.theme : 'emerald';
  const callbacks = {
    onRollStarted: options.onRollStarted || (() => {}),
    onRollSettled: options.onRollSettled || (() => {}),
    onDieClick: options.onDieClick || (() => {}),
    onCupPose: options.onCupPose || (() => {}),
    onWeakThrow: options.onWeakThrow || (() => {}),
    onDragVisual: options.onDragVisual || (() => {}),
    onCupModeChange: options.onCupModeChange || (() => {})
  };

  let destroyed = false;
  let rafId = null;
  let currentTheme = BOARD_THEMES[initialThemeId];

  // 게임 동기화 상태
  let canThrow = false;
  let canClickDice = false;
  let rollsUsedState = 0;
  let heldFlags = [false, false, false, false, false];
  let currentFaces = [1, 2, 3, 4, 5];
  let highlightedSet = new Set();
  // 튜토리얼 전용 연출 눈 (실전 게임에서는 항상 null → 100% 순수 물리 결과!)
  let tutorialForcedFaces = null;

  // 핵심 A안 상태:
  // - cupLoaded: 미확정 주사위가 컵 안에 담겨 있는지
  // - cupShakeReady: 컵이 트레이 위 공중에 올라와 흔들기 준비(또는 0/3 시작) 상태인지
  let cupLoaded = true;
  let cupShakeReady = true;
  let lastNotifiedModeSig = '';

  // 물리·연출 상태
  let simMode = 'idle'; // 'idle' | 'gathering' | 'unloading' | 'rolling' | 'aligning' | 'playback'
  let simElapsed = 0;
  let settleAccum = 0;
  let activeUnheldIndices = [];
  let recordedFrames = [];
  let lastFrameSampleTime = 0;

  let alignStartTime = 0;
  let alignTargets = [];
  let playbackData = null;
  let playbackStartTime = 0;

  let gatherAnim = null;
  let unloadAnim = null;
  const flyAnims = new Map();

  // 컵 속 실제 3D 주사위 로컬 흔들림 상태
  const inCupSim = [0, 1, 2, 3, 4].map((i) => ({
    lx: 0, ly: 0, lz: 0,
    vx: 0, vy: 0, vz: 0,
    rx: i * 0.7, ry: i * 1.1, rz: i * 0.5,
    vrx: 0, vry: 0, vrz: 0
  }));

  // 컵 2가지 명확한 위치:
  // (1) 대기(Park): 트레이 오른쪽 바깥 (X=6.72, 벽 끝 4.875 + 반지름 1.38 = 6.255 → 0.47 여유, 겹침 0%!)
  // (2) 흔들기(Hover): 트레이 위 공중 (Y=3.75 > 벽 높이 1.88 → 트레이 위로 완전 공중 부양!)
  const cupParkPos = new THREE.Vector3(6.72, 1.12, 0.85);
  const cupParkRot = new THREE.Euler(0.06, 0, -0.05);
  const cupHoverPos = new THREE.Vector3(1.45, 3.75, 0.85);
  const cupHoverRot = new THREE.Euler(0.08, 0, -0.06);

  let cupTargetPos = cupHoverPos.clone();
  let cupTargetRot = cupHoverRot.clone();
  let cupTipAnim = 0;
  let cupTipDir = new THREE.Vector2(-1, -0.2);

  function getActiveCupAnchorPos() {
    return cupShakeReady ? cupHoverPos : cupParkPos;
  }
  function getActiveCupAnchorRot() {
    return cupShakeReady ? cupHoverRot : cupParkRot;
  }

  // 드래그 상태
  let dragging = false;
  let dragPointerId = null;
  let dragFromParkedCup = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragLastTime = 0;
  let dragVelX = 0;
  let dragVelY = 0;
  let dragShakeAccum = 0;
  let lastPoseBroadcast = 0;

  // 자이로 상태
  let gyroEnabled = false;
  let gyroShakeEnergy = 0;
  let gyroCooldownUntil = 0;
  let gyroListener = null;

  // -------------------------------------------------------------------------
  // Renderer, Scene, 완전 항공뷰(Top-down) Camera, Lighting
  // -------------------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = null;

  const width = Math.max(240, container.clientWidth || 640);
  const height = Math.max(180, container.clientHeight || 420);

  const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 80);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  function updateCameraForSize(w, h) {
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;

    // 가로모드 전 플랫폼 통일: 거의 수직 항공뷰(약 7도 틸트)로
    // 왼쪽 트레이(-4.9 ~ +4.9) + 오른쪽 대기 컵(+5.3 ~ +8.1)을 여유 있게 100% 수용!
    const lookX = 1.45;
    const lookZ = 0.05;
    // 가로 폭(약 14.0유닛)과 세로 폭(약 9.6유닛)이 화면 비율에 따라 모두 들어오도록 거리 계산
    const fovDeg = 35;
    camera.fov = fovDeg;
    const halfFovRad = THREE.MathUtils.degToRad(fovDeg / 2);
    const needHeightForZ = 5.2 / Math.tan(halfFovRad);
    const needHeightForX = (7.2 / Math.max(0.85, aspect)) / Math.tan(halfFovRad);
    const camY = Math.max(15.6, needHeightForZ, needHeightForX);

    camera.position.set(lookX, camY, lookZ + camY * 0.115);
    camera.lookAt(lookX, 0.15, lookZ);

    if (!dragging && cupTipAnim <= 0) {
      cupTargetPos.copy(getActiveCupAnchorPos());
      cupTargetRot.copy(getActiveCupAnchorRot());
    }
    camera.updateProjectionMatrix();
  }
  updateCameraForSize(width, height);

  // 깔끔한 스튜디오 탑다운 조명 (공중 컵 그림자가 트레이 바닥에 입체감 있게 떨어짐!)
  const hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0x101c33, 0.96);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.52);
  keyLight.position.set(3.8, 19.0, 4.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 36;
  keyLight.shadow.camera.left = -10;
  keyLight.shadow.camera.right = 11;
  keyLight.shadow.camera.top = 9;
  keyLight.shadow.camera.bottom = -9;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.PointLight(currentTheme.rimLightHex, 0.95, 30);
  rimLight.position.set(-6.5, 9.5, -4.5);
  scene.add(rimLight);

  const cupSpotLight = new THREE.PointLight(0xeef6ff, 0.72, 18);
  cupSpotLight.position.set(6.8, 9.5, 1.5);
  scene.add(cupSpotLight);

  // -------------------------------------------------------------------------
  // 4) 테마별 텍스처 캐시 & 골드 없는 슬레이트-네이비 트레이 + 선명한 벨벳 바닥
  // -------------------------------------------------------------------------
  const themeTexCache = {};
  function getThemeTextures(theme) {
    if (!themeTexCache[theme.id]) {
      themeTexCache[theme.id] = {
        velvet: createVelvetTexture(theme),
        cupOuter: createCupOuterTexture(theme)
      };
    }
    return themeTexCache[theme.id];
  }

  const initTex = getThemeTextures(currentTheme);

  const trayGroup = new THREE.Group();
  scene.add(trayGroup);

  const velvetMat = new THREE.MeshStandardMaterial({
    map: initTex.velvet,
    roughness: 0.90,
    metalness: 0.03
  });
  const trayBodyMat = new THREE.MeshStandardMaterial({
    color: currentTheme.trayColor,
    roughness: 0.58,
    metalness: 0.14
  });
  const trayRimMat = new THREE.MeshStandardMaterial({
    color: currentTheme.trayRimColor,
    roughness: 0.36,
    metalness: 0.45
  });
  const cradlePadMat = new THREE.MeshStandardMaterial({
    color: currentTheme.cradleColor,
    roughness: 0.88,
    metalness: 0.06
  });

  // (a) 트레이 베이스 판 — y=-0.16에 배치해 상단 베벨이 -0.08에서 끝나므로 벨벳 바닥(y=+0.02)을 절대 가리지 않음!
  const baseShape = createRoundedRectShape(OUTER_W, OUTER_D, OUTER_R);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 3
  });
  baseGeo.rotateX(Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, trayBodyMat);
  baseMesh.position.set(0, -0.16, 0);
  baseMesh.receiveShadow = true;
  baseMesh.castShadow = true;
  trayGroup.add(baseMesh);

  // (b) 깊은 내벽 프레임 (중앙 벨벳 구멍 + 상단 5칸 HOLD 구멍 일체형 조각)
  const wallShape = createRoundedRectShape(OUTER_W, OUTER_D, OUTER_R);
  wallShape.holes.push(createRoundedHolePath(0, BED_Z_CENTER, BED_W, BED_D, 0.46));
  HOLD_X_LIST.forEach(hx => {
    wallShape.holes.push(createRoundedHolePath(hx, HOLD_Z, 1.26, 1.26, 0.24));
  });

  const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: WALL_VISUAL_H,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.10,
    bevelSegments: 4
  });
  wallGeo.rotateX(Math.PI / 2);
  const wallMesh = new THREE.Mesh(wallGeo, trayBodyMat);
  wallMesh.position.set(0, WALL_VISUAL_H, 0);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  trayGroup.add(wallMesh);

  // (c) 선명한 테마 벨벳 바닥 (y = +0.02, 베이스보다 확실히 위!)
  const feltGeo = new THREE.PlaneGeometry(BED_W + 0.18, BED_D + 0.18);
  const feltMesh = new THREE.Mesh(feltGeo, velvetMat);
  feltMesh.rotation.x = -Math.PI / 2;
  feltMesh.position.set(0, 0.02, BED_Z_CENTER);
  feltMesh.receiveShadow = true;
  trayGroup.add(feltMesh);

  // (d) 골드 없는 매트 슬레이트-스틸 외곽 림 (깔끔한 네이비 톤온톤 마감)
  const rimFrameShape = createRoundedRectShape(OUTER_W + 0.18, OUTER_D + 0.18, OUTER_R + 0.08);
  rimFrameShape.holes.push(createRoundedHolePath(0, 0, OUTER_W - 0.14, OUTER_D - 0.14, OUTER_R - 0.06));
  const rimFrameGeo = new THREE.ExtrudeGeometry(rimFrameShape, {
    depth: 0.10,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2
  });
  rimFrameGeo.rotateX(Math.PI / 2);
  const rimFrameMesh = new THREE.Mesh(rimFrameGeo, trayRimMat);
  rimFrameMesh.position.set(0, WALL_VISUAL_H + 0.11, 0);
  rimFrameMesh.castShadow = true;
  trayGroup.add(rimFrameMesh);

  // (e) 상단 5개 일체형 3D HOLD 홈 바닥 + 테마 스틸 림 + 족보 강조 글로우
  const holdCradleGlowMats = [];
  HOLD_X_LIST.forEach((hx, idx) => {
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, HOLD_Y, 1.28),
      cradlePadMat
    );
    pad.position.set(hx, HOLD_Y / 2, HOLD_Z);
    pad.receiveShadow = true;
    trayGroup.add(pad);

    const rimShape = createRoundedRectShape(1.40, 1.40, 0.28);
    rimShape.holes.push(createRoundedHolePath(0, 0, 1.22, 1.22, 0.22));
    const rimGeo = new THREE.ExtrudeGeometry(rimShape, { depth: 0.06, bevelEnabled: false });
    rimGeo.rotateX(Math.PI / 2);
    const glowMat = new THREE.MeshStandardMaterial({
      color: currentTheme.holdRimColor,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
      roughness: 0.38,
      metalness: 0.40
    });
    const rimMesh = new THREE.Mesh(rimGeo, glowMat);
    rimMesh.position.set(hx, WALL_VISUAL_H + 0.13, HOLD_Z);
    rimMesh.userData.holdSlotIndex = idx;
    trayGroup.add(rimMesh);

    holdCradleGlowMats.push(glowMat);
  });

  // -------------------------------------------------------------------------
  // 5) 주사위 컵 (골드 제거 · 테마 연동 매트 네이비 외관 + 테마 벨벳 안감 + 클릭 히트박스)
  // -------------------------------------------------------------------------
  const cupGroup = new THREE.Group();

  const cupOuterMat = new THREE.MeshStandardMaterial({
    map: initTex.cupOuter,
    roughness: 0.52,
    metalness: 0.12,
    side: THREE.DoubleSide
  });
  const cupInnerMat = new THREE.MeshStandardMaterial({
    color: currentTheme.cupInnerColor,
    roughness: 0.92,
    side: THREE.BackSide
  });
  const cupBotMat = new THREE.MeshStandardMaterial({
    color: currentTheme.cupBotColor,
    roughness: 0.62
  });
  const cupInnerFloorMat = new THREE.MeshStandardMaterial({
    color: currentTheme.cupInnerFloorColor,
    roughness: 0.92
  });
  const cupRimMat = new THREE.MeshStandardMaterial({
    color: currentTheme.cupRimColor,
    roughness: 0.34,
    metalness: 0.48
  });

  const cupOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(CUP_TOP_R, CUP_BOT_R, CUP_H, 44, 1, true),
    cupOuterMat
  );
  cupOuter.castShadow = true;
  cupOuter.userData.isCup = true;
  cupGroup.add(cupOuter);

  const cupInner = new THREE.Mesh(
    new THREE.CylinderGeometry(CUP_TOP_R - 0.08, CUP_BOT_R - 0.06, CUP_H - 0.04, 40, 1, true),
    cupInnerMat
  );
  cupInner.userData.isCup = true;
  cupGroup.add(cupInner);

  const cupBottom = new THREE.Mesh(
    new THREE.CylinderGeometry(CUP_BOT_R, CUP_BOT_R, 0.14, 36),
    cupBotMat
  );
  cupBottom.position.y = -CUP_H / 2 + 0.04;
  cupBottom.castShadow = true;
  cupBottom.userData.isCup = true;
  cupGroup.add(cupBottom);

  const cupInnerFloor = new THREE.Mesh(
    new THREE.CircleGeometry(CUP_BOT_R - 0.07, 36),
    cupInnerFloorMat
  );
  cupInnerFloor.rotation.x = -Math.PI / 2;
  cupInnerFloor.position.y = -CUP_H / 2 + 0.13;
  cupInnerFloor.userData.isCup = true;
  cupGroup.add(cupInnerFloor);

  const cupRim = new THREE.Mesh(new THREE.TorusGeometry(CUP_TOP_R - 0.02, 0.085, 18, 48), cupRimMat);
  cupRim.rotation.x = Math.PI / 2;
  cupRim.position.y = CUP_H / 2;
  cupRim.castShadow = true;
  cupRim.userData.isCup = true;
  cupGroup.add(cupRim);

  // 항공뷰에서도 컵 클릭/터치 판정이 100% 넉넉하게 먹도록 투명 상단 콜라이더 포함
  const cupHitCollider = new THREE.Mesh(
    new THREE.CylinderGeometry(CUP_TOP_R + 0.38, CUP_BOT_R + 0.32, CUP_H + 0.5, 24),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  cupHitCollider.userData.isCup = true;
  cupGroup.add(cupHitCollider);

  const cupDiceHolder = new THREE.Group();
  cupGroup.add(cupDiceHolder);

  cupGroup.position.copy(cupHoverPos);
  cupGroup.rotation.copy(cupHoverRot);
  scene.add(cupGroup);

  // -------------------------------------------------------------------------
  // 6) 5개 둥근 광택 아이보리 주사위 + 테마 포인트 하이라이트 링
  // -------------------------------------------------------------------------
  const dieGeo = createRoundedDiceGeometry(DIE_SIZE, DIE_SIZE * 0.19, 10);
  const dieFaceMats = FACE_VALUES.map(num => {
    const { map, bumpMap } = createDieFaceTextures(num);
    return new THREE.MeshPhysicalMaterial({
      map,
      bumpMap,
      bumpScale: 0.08,
      roughness: 0.20,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12
    });
  });

  const diceMeshes = [];
  const highlightRings = [];
  const ringGeo = new THREE.RingGeometry(0.68, 0.85, 36);

  for (let i = 0; i < 5; i++) {
    const mesh = new THREE.Mesh(dieGeo, dieFaceMats);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.dieIndex = i;
    scene.add(mesh);
    diceMeshes.push(mesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: currentTheme.highlightHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.94
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 1.15;
    ring.visible = false;
    scene.add(ring);
    highlightRings.push(ring);
  }

  // 테마 실시간 교체 함수 (0ms 무끊김 적용!)
  function setTheme(themeId) {
    const next = BOARD_THEMES[themeId];
    if (!next) return;
    currentTheme = next;
    const tex = getThemeTextures(next);

    velvetMat.map = tex.velvet;
    velvetMat.needsUpdate = true;

    trayBodyMat.color.setHex(next.trayColor);
    trayRimMat.color.setHex(next.trayRimColor);
    cradlePadMat.color.setHex(next.cradleColor);
    holdCradleGlowMats.forEach(mat => mat.color.setHex(next.holdRimColor));

    cupOuterMat.map = tex.cupOuter;
    cupOuterMat.needsUpdate = true;
    cupInnerMat.color.setHex(next.cupInnerColor);
    cupInnerFloorMat.color.setHex(next.cupInnerFloorColor);
    cupBotMat.color.setHex(next.cupBotColor);
    cupRimMat.color.setHex(next.cupRimColor);

    rimLight.color.setHex(next.rimLightHex);
    highlightRings.forEach(r => r.material.color.setHex(next.highlightHex));
    syncHighlightVisuals();
  }

  // -------------------------------------------------------------------------
  // 7) cannon-es 순수 물리 월드 (두꺼운 벽 + 매 스텝 강제 클램프 → 이탈 0.00%!)
  // -------------------------------------------------------------------------
  const world = new CANNON.World();
  world.gravity.set(0, -32, 0);
  world.broadphase = new CANNON.NaiveBroadphase();
  world.solver.iterations = 16;

  const dicePhysMat = new CANNON.Material('dice');
  const feltPhysMat = new CANNON.Material('felt');
  const wallPhysMat = new CANNON.Material('wall');

  world.addContactMaterial(new CANNON.ContactMaterial(dicePhysMat, feltPhysMat, {
    friction: 0.38,
    restitution: 0.30
  }));
  world.addContactMaterial(new CANNON.ContactMaterial(dicePhysMat, wallPhysMat, {
    friction: 0.28,
    restitution: 0.48
  }));
  world.addContactMaterial(new CANNON.ContactMaterial(dicePhysMat, dicePhysMat, {
    friction: 0.20,
    restitution: 0.42
  }));

  const floorBody = new CANNON.Body({ mass: 0, material: feltPhysMat });
  floorBody.addShape(new CANNON.Plane());
  floorBody.position.set(0, 0.02, 0);
  floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  floorBody.userData = { surface: 'felt' };
  world.addBody(floorBody);

  const ceilBody = new CANNON.Body({ mass: 0, material: wallPhysMat });
  ceilBody.addShape(new CANNON.Plane());
  ceilBody.position.set(0, 4.4, 0);
  ceilBody.quaternion.setFromEuler(Math.PI / 2, 0, 0);
  ceilBody.userData = { surface: 'wall' };
  world.addBody(ceilBody);

  const W_THICK = 2.0;
  const W_HALF_H = 6.0;
  const wallSpecs = [
    { pos: [0, 4, BED_Z_MIN - W_THICK], half: [BED_W / 2 + 2.5, W_HALF_H, W_THICK] },
    { pos: [0, 4, BED_Z_MAX + W_THICK], half: [BED_W / 2 + 2.5, W_HALF_H, W_THICK] },
    { pos: [BED_X_MIN - W_THICK, 4, BED_Z_CENTER], half: [W_THICK, W_HALF_H, BED_D / 2 + 2.5] },
    { pos: [BED_X_MAX + W_THICK, 4, BED_Z_CENTER], half: [W_THICK, W_HALF_H, BED_D / 2 + 2.5] }
  ];
  wallSpecs.forEach(w => {
    const b = new CANNON.Body({ mass: 0, material: wallPhysMat });
    b.addShape(new CANNON.Box(new CANNON.Vec3(w.half[0], w.half[1], w.half[2])));
    b.position.set(w.pos[0], w.pos[1], w.pos[2]);
    b.userData = { surface: 'wall' };
    world.addBody(b);
  });

  const diceBodies = [];
  for (let i = 0; i < 5; i++) {
    const body = new CANNON.Body({
      mass: 1.0,
      material: dicePhysMat,
      linearDamping: 0.16,
      angularDamping: 0.18
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(DIE_HALF, DIE_HALF, DIE_HALF)));
    body.position.set(0, -14 - i * 2, 0);
    body.sleep();
    body.userData = { surface: 'dice', dieIndex: i };

    body.addEventListener('collide', (e) => {
      if (simMode !== 'rolling') return;
      const other = e.body;
      const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (impact < 0.6) return;
      const surface = other && other.userData ? other.userData.surface : 'felt';
      if (surface === 'dice') {
        audio && audio.sfxDiceHitDice && audio.sfxDiceHitDice(impact);
      } else if (surface === 'wall') {
        audio && audio.sfxDiceHitWall && audio.sfxDiceHitWall(impact);
      } else {
        audio && audio.sfxDiceHitFelt && audio.sfxDiceHitFelt(impact);
      }
    });

    world.addBody(body);
    diceBodies.push(body);
  }

  const SAFE_X_MIN = BED_X_MIN + DIE_HALF + 0.06;
  const SAFE_X_MAX = BED_X_MAX - DIE_HALF - 0.06;
  const SAFE_Z_MIN = BED_Z_MIN + DIE_HALF + 0.06;
  const SAFE_Z_MAX = BED_Z_MAX - DIE_HALF - 0.06;

  function clampBodyInsideTray(b) {
    let hitWall = false;
    if (b.position.x < SAFE_X_MIN) {
      b.position.x = SAFE_X_MIN;
      if (b.velocity.x < 0) { b.velocity.x *= -0.5; hitWall = true; }
    } else if (b.position.x > SAFE_X_MAX) {
      b.position.x = SAFE_X_MAX;
      if (b.velocity.x > 0) { b.velocity.x *= -0.5; hitWall = true; }
    }
    if (b.position.z < SAFE_Z_MIN) {
      b.position.z = SAFE_Z_MIN;
      if (b.velocity.z < 0) { b.velocity.z *= -0.5; hitWall = true; }
    } else if (b.position.z > SAFE_Z_MAX) {
      b.position.z = SAFE_Z_MAX;
      if (b.velocity.z > 0) { b.velocity.z *= -0.5; hitWall = true; }
    }
    if (b.position.y < DIE_HALF + 0.02) {
      b.position.y = DIE_HALF + 0.02;
      if (b.velocity.y < 0) b.velocity.y *= -0.3;
    } else if (b.position.y > 4.2) {
      b.position.y = 4.2;
      if (b.velocity.y > 0) b.velocity.y *= -0.25;
    }
    if (hitWall && audio && audio.sfxDiceHitWall) {
      audio.sfxDiceHitWall(b.velocity.length());
    }
  }

  // -------------------------------------------------------------------------
  // 8) 컵 속 주사위 배치 & 실시간 텀블링 시뮬레이션 (항공뷰에서 또렷하게!)
  // -------------------------------------------------------------------------
  const IN_CUP_SLOTS = [
    [-0.50,  0.02, -0.44],
    [ 0.50,  0.02, -0.38],
    [-0.44,  0.06,  0.46],
    [ 0.44,  0.06,  0.44],
    [ 0.00,  0.52,  0.02]
  ];

  function getUnheldIndices() {
    const out = [];
    for (let i = 0; i < 5; i++) {
      if (!heldFlags[i]) out.push(i);
    }
    return out;
  }

  function attachDieToWorld(idx) {
    const m = diceMeshes[idx];
    if (m.parent !== scene) {
      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      m.getWorldPosition(wp);
      m.getWorldQuaternion(wq);
      scene.add(m);
      m.position.copy(wp);
      m.quaternion.copy(wq);
    }
  }

  function attachDieToCup(idx, slotOrder) {
    const m = diceMeshes[idx];
    const sl = IN_CUP_SLOTS[slotOrder % IN_CUP_SLOTS.length];
    const sim = inCupSim[idx];
    sim.lx = sl[0];
    sim.ly = sl[1];
    sim.lz = sl[2];
    sim.vx = 0; sim.vy = 0; sim.vz = 0;
    if (m.parent !== cupDiceHolder) {
      cupDiceHolder.add(m);
    }
    m.scale.setScalar(0.84);
    m.position.set(sim.lx, sim.ly, sim.lz);
    m.rotation.set(sim.rx, sim.ry, sim.rz);
    m.visible = true;
    highlightRings[idx].visible = false;
  }

  function impulseInCupDice(dx, dy, strength) {
    const unheld = getUnheldIndices();
    unheld.forEach((idx) => {
      const s = inCupSim[idx];
      s.vx += (dx * 0.14 + (Math.random() - 0.5) * 0.18) * strength;
      s.vz += (dy * 0.14 + (Math.random() - 0.5) * 0.18) * strength;
      s.vy += (0.08 + Math.random() * 0.15) * strength;
      s.vrx += (Math.random() - 0.5) * 0.45 * strength;
      s.vry += (Math.random() - 0.5) * 0.45 * strength;
      s.vrz += (Math.random() - 0.5) * 0.45 * strength;
    });
  }

  function stepInCupDice(dt) {
    const unheld = getUnheldIndices();
    unheld.forEach((idx, order) => {
      const m = diceMeshes[idx];
      if (m.parent !== cupDiceHolder) return;
      const s = inCupSim[idx];
      const home = IN_CUP_SLOTS[order % IN_CUP_SLOTS.length];

      s.vx += (home[0] - s.lx) * 14 * dt;
      s.vz += (home[2] - s.lz) * 14 * dt;
      s.vy += (home[1] - s.ly) * 18 * dt;

      s.vx *= 0.86; s.vy *= 0.84; s.vz *= 0.86;
      s.lx += s.vx; s.ly += s.vy; s.lz += s.vz;

      const r = Math.hypot(s.lx, s.lz);
      const maxR = 0.68;
      if (r > maxR) {
        s.lx = (s.lx / r) * maxR;
        s.lz = (s.lz / r) * maxR;
        s.vx *= -0.5; s.vz *= -0.5;
      }
      s.ly = THREE.MathUtils.clamp(s.ly, -0.35, 0.72);

      s.rx += s.vrx; s.ry += s.vry; s.rz += s.vrz;
      s.vrx *= 0.90; s.vry *= 0.90; s.vrz *= 0.90;

      m.position.set(s.lx, s.ly, s.lz);
      m.rotation.set(s.rx, s.ry, s.rz);
    });
  }

  // -------------------------------------------------------------------------
  // 9) 위치 계산 (선택 상태: 중앙 공중 큼직한 가로 일렬 + 상단 5칸 HOLD 홈)
  // -------------------------------------------------------------------------
  const upVec = new THREE.Vector3(0, 1, 0);
  const tmpNormal = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();

  function readTopFaceFromBody(body) {
    tmpQuat.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    let bestDot = -2;
    let bestVal = 1;
    for (let f = 0; f < 6; f++) {
      tmpNormal.copy(FACE_NORMALS[f]).applyQuaternion(tmpQuat);
      const d = tmpNormal.dot(upVec);
      if (d > bestDot) {
        bestDot = d;
        bestVal = FACE_VALUES[f];
      }
    }
    return bestVal;
  }

  // 3번 사진처럼 리롤할 주사위들이 트레이 중앙에 큼직하게 가로 일렬 부유 정렬!
  const SELECT_ROW_SCALE = 1.16;
  const SELECT_ROW_Y = 1.48;

  function computeSelectRowPositions(unheldList) {
    const n = unheldList.length;
    const spacing = n >= 5 ? 1.54 : 1.66;
    const startX = -((n - 1) * spacing) / 2;
    const map = {};
    unheldList.forEach((entry, order) => {
      map[entry.idx] = new THREE.Vector3(startX + order * spacing, SELECT_ROW_Y, BED_Z_CENTER + 0.05);
    });
    return map;
  }

  function computeHoldSlotPositions() {
    const heldList = [];
    for (let i = 0; i < 5; i++) {
      if (heldFlags[i]) heldList.push({ idx: i, val: currentFaces[i] });
    }
    heldList.sort((a, b) => a.val - b.val || a.idx - b.idx);
    const map = {};
    heldList.forEach((entry, slotIdx) => {
      map[entry.idx] = {
        slotIdx,
        pos: new THREE.Vector3(HOLD_X_LIST[slotIdx], HOLD_Y + DIE_HALF - 0.03, HOLD_Z)
      };
    });
    return map;
  }

  function notifyCupModeState() {
    const hasUnheld = getUnheldIndices().length > 0;
    const isMyRollPhase = canThrow && rollsUsedState < 3 && hasUnheld;
    const canEnterShake = isMyRollPhase && rollsUsedState >= 1 && !cupShakeReady && simMode === 'idle';
    const showUnloadBtn = isMyRollPhase && rollsUsedState >= 1 && cupShakeReady && simMode === 'idle';
    const shakeReady = isMyRollPhase && cupShakeReady && (simMode === 'idle' || simMode === 'gathering');

    const sig = `${shakeReady}|${canEnterShake}|${showUnloadBtn}|${simMode}`;
    if (sig !== lastNotifiedModeSig) {
      lastNotifiedModeSig = sig;
      callbacks.onCupModeChange({ shakeReady, canEnterShake, showUnloadBtn, simMode });
    }
  }

  function startAscendingAlignment(unheldIndices, faces) {
    const sorted = unheldIndices
      .map(idx => ({ idx, val: faces[idx] }))
      .sort((a, b) => a.val - b.val || a.idx - b.idx);
    const posMap = computeSelectRowPositions(sorted);

    alignTargets = sorted.map(item => {
      attachDieToWorld(item.idx);
      const m = diceMeshes[item.idx];
      return {
        idx: item.idx,
        startPos: m.position.clone(),
        endPos: posMap[item.idx],
        startQuat: m.quaternion.clone(),
        endQuat: FACE_UP_QUAT[item.val].clone(),
        startScale: m.scale.x,
        endScale: SELECT_ROW_SCALE
      };
    });
    alignStartTime = performance.now();
    cupLoaded = false;
    cupShakeReady = false;
    cupTargetPos.copy(cupParkPos);
    cupTargetRot.copy(cupParkRot);
    simMode = 'aligning';
    notifyCupModeState();
  }

  // -------------------------------------------------------------------------
  // 10) A안 전환: 컵 주워담기 → 트레이 위 공중 부양 / [↩️ HOLD 다시 고르기]
  // -------------------------------------------------------------------------
  function startGatherIntoCup(onComplete) {
    // 먼저 컵을 트레이 위 공중(cupHoverPos)으로 올림!
    cupShakeReady = true;
    cupTargetPos.copy(cupHoverPos);
    cupTargetRot.copy(cupHoverRot);

    if (cupLoaded) {
      notifyCupModeState();
      if (onComplete) onComplete();
      return;
    }
    const unheld = getUnheldIndices();
    if (unheld.length === 0) {
      notifyCupModeState();
      if (onComplete) onComplete();
      return;
    }

    const items = unheld.map((idx, order) => {
      attachDieToWorld(idx);
      flyAnims.delete(idx);
      const m = diceMeshes[idx];
      m.visible = true;
      highlightRings[idx].visible = false;
      return {
        idx,
        order,
        delay: order * 72,
        dur: 260,
        startPos: m.position.clone(),
        startQuat: m.quaternion.clone(),
        startScale: m.scale.x,
        soundPlayed: false,
        done: false
      };
    });

    gatherAnim = {
      startTime: performance.now(),
      items,
      onComplete: onComplete || null
    };
    simMode = 'gathering';
    notifyCupModeState();
  }

  function enterCupShakeMode() {
    if (!canThrow || rollsUsedState < 1 || rollsUsedState >= 3) return false;
    if (simMode !== 'idle') return false;
    if (getUnheldIndices().length === 0) return false;
    audio && audio.unlock && audio.unlock();
    startGatherIntoCup(() => {
      notifyCupModeState();
    });
    return true;
  }

  function unloadCupToTray() {
    if (!cupShakeReady || rollsUsedState < 1 || rollsUsedState >= 3 || simMode !== 'idle') return false;
    const unheld = getUnheldIndices();
    if (unheld.length === 0) return false;

    const sorted = unheld
      .map(idx => ({ idx, val: currentFaces[idx] }))
      .sort((a, b) => a.val - b.val || a.idx - b.idx);
    const posMap = computeSelectRowPositions(sorted);

    const mouthWorld = new THREE.Vector3(0, CUP_H * 0.35, 0);
    cupGroup.localToWorld(mouthWorld);

    const items = sorted.map((entry, order) => {
      attachDieToWorld(entry.idx);
      const m = diceMeshes[entry.idx];
      m.position.copy(mouthWorld);
      m.scale.setScalar(0.86);
      m.visible = true;
      return {
        idx: entry.idx,
        delay: order * 42,
        dur: 250,
        startPos: mouthWorld.clone(),
        endPos: posMap[entry.idx],
        startQuat: m.quaternion.clone(),
        endQuat: FACE_UP_QUAT[entry.val].clone()
      };
    });

    audio && audio.sfxCupUnload && audio.sfxCupUnload();
    cupLoaded = false;
    cupShakeReady = false;
    cupTargetPos.copy(cupParkPos);
    cupTargetRot.copy(cupParkRot);
    unloadAnim = { startTime: performance.now(), items };
    simMode = 'unloading';
    notifyCupModeState();
    return true;
  }

  // -------------------------------------------------------------------------
  // 11) 공정 3D 물리 투척 (공중 컵에서 깊은 벨벳 트레이로 시원하게 투척!)
  // -------------------------------------------------------------------------
  function launchThrow(dirX, dirZ, power) {
    if (simMode !== 'idle' && simMode !== 'gathering') return false;
    const unheld = getUnheldIndices();
    if (unheld.length === 0) return false;

    gatherAnim = null;
    flyAnims.clear();

    const p = Math.max(0.45, Math.min(1.0, power || 0.72));
    let vx = Number.isFinite(dirX) ? dirX : -0.8;
    let vz = Number.isFinite(dirZ) ? dirZ : -0.25;
    const mag = Math.hypot(vx, vz) || 1;
    vx /= mag;
    vz /= mag;

    const jitterAngle = (Math.random() - 0.5) * 0.34;
    const cosA = Math.cos(jitterAngle);
    const sinA = Math.sin(jitterAngle);
    const rx = vx * cosA - vz * sinA;
    const rz = vx * sinA + vz * cosA;

    cupTipAnim = 1.0;
    cupTipDir.set(rx, rz);
    cupLoaded = false;
    cupShakeReady = false;
    audio && audio.sfxCupThrow && audio.sfxCupThrow(p);
    notifyCupModeState();

    // 공중 컵의 현재 위치 근처(트레이 안쪽 안전 구역)에서 쏟아져 나옴!
    const launchBaseX = THREE.MathUtils.clamp(cupGroup.position.x, SAFE_X_MIN + 0.9, SAFE_X_MAX - 0.9);
    const launchBaseZ = THREE.MathUtils.clamp(cupGroup.position.z, SAFE_Z_MIN + 0.8, SAFE_Z_MAX - 0.8);

    activeUnheldIndices = unheld;
    recordedFrames = [];
    lastFrameSampleTime = 0;
    simElapsed = 0;
    settleAccum = 0;
    simMode = 'rolling';

    for (let i = 0; i < 5; i++) {
      if (heldFlags[i]) {
        diceBodies[i].sleep();
        diceBodies[i].position.set(0, -14 - i * 2, 0);
        diceBodies[i].velocity.set(0, 0, 0);
        diceBodies[i].angularVelocity.set(0, 0, 0);
      }
    }

    unheld.forEach((idx, k) => {
      attachDieToWorld(idx);
      const body = diceBodies[idx];
      const mesh = diceMeshes[idx];
      mesh.scale.setScalar(1.0);
      body.wakeUp();

      const spreadX = (k - (unheld.length - 1) / 2) * 0.45 + (Math.random() - 0.5) * 0.24;
      const spreadZ = (Math.random() - 0.5) * 0.50;
      const sx = THREE.MathUtils.clamp(launchBaseX + spreadX, SAFE_X_MIN + 0.3, SAFE_X_MAX - 0.3);
      const sz = THREE.MathUtils.clamp(launchBaseZ + spreadZ, SAFE_Z_MIN + 0.3, SAFE_Z_MAX - 0.3);
      const sy = 2.35 + k * 0.24 + Math.random() * 0.16;

      body.position.set(sx, sy, sz);

      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      ));
      body.quaternion.set(q.x, q.y, q.z, q.w);

      const toCenterX = (-sx * 0.45) + rx * 2.5;
      const toCenterZ = (BED_Z_CENTER - sz) * 0.45 + rz * 2.5;
      const normC = Math.hypot(toCenterX, toCenterZ) || 1;
      const speedScale = (3.6 + p * 3.5) * (0.88 + Math.random() * 0.24);

      body.velocity.set(
        (toCenterX / normC) * speedScale + (Math.random() - 0.5) * 2.0,
        0.95 + Math.random() * 1.25,
        (toCenterZ / normC) * speedScale + (Math.random() - 0.5) * 2.0
      );

      const sign = () => (Math.random() < 0.5 ? -1 : 1);
      body.angularVelocity.set(
        sign() * (11 + Math.random() * 14),
        sign() * (10 + Math.random() * 14),
        sign() * (11 + Math.random() * 14)
      );

      mesh.position.copy(body.position);
      mesh.quaternion.copy(body.quaternion);
      mesh.visible = true;
      highlightRings[idx].visible = false;
    });

    callbacks.onRollStarted();
    return true;
  }

  function playRemoteRoll(payload) {
    if (!payload || !Array.isArray(payload.faces)) return;
    const unheld = Array.isArray(payload.unheldIndices)
      ? payload.unheldIndices
      : getUnheldIndices();

    unheld.forEach(idx => {
      attachDieToWorld(idx);
      diceMeshes[idx].scale.setScalar(1.0);
      diceMeshes[idx].visible = true;
      highlightRings[idx].visible = false;
    });

    cupTipAnim = 1.0;
    cupTipDir.set(-0.7, -0.25);
    cupLoaded = false;
    cupShakeReady = false;
    audio && audio.sfxCupThrow && audio.sfxCupThrow(0.75);

    const frames = Array.isArray(payload.frames) ? payload.frames : [];
    if (frames.length >= 2) {
      playbackData = { frames, unheld, faces: payload.faces.slice() };
      playbackStartTime = performance.now();
      simMode = 'playback';
      setTimeout(() => audio && audio.sfxDiceHitFelt && audio.sfxDiceHitFelt(5.5), 200);
      setTimeout(() => audio && audio.sfxDiceHitDice && audio.sfxDiceHitDice(4.4), 330);
      setTimeout(() => audio && audio.sfxDiceHitFelt && audio.sfxDiceHitFelt(3.0), 500);
    } else {
      currentFaces = payload.faces.slice();
      unheld.forEach(idx => {
        diceMeshes[idx].position.set((Math.random() - 0.5) * 3.5, 2.0, BED_Z_CENTER + (Math.random() - 0.5) * 2.0);
        diceMeshes[idx].quaternion.copy(FACE_UP_QUAT[currentFaces[idx]] || FACE_UP_QUAT[1]);
      });
      startAscendingAlignment(unheld, currentFaces);
    }
  }

  // -------------------------------------------------------------------------
  // 12) A안 완전 분리 인터랙션 (Keep 클릭 vs 컵 흔들기 절대 안 섞임!)
  // -------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function setRay(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
  }

  function hitTestSceneDice(clientX, clientY) {
    setRay(clientX, clientY);
    const targets = diceMeshes.filter(m => m.visible && m.parent === scene);
    const hits = raycaster.intersectObjects(targets, false);
    if (hits.length > 0) return hits[0].object.userData.dieIndex;
    return -1;
  }

  function hitTestCup(clientX, clientY) {
    setRay(clientX, clientY);
    const hits = raycaster.intersectObjects(cupGroup.children, true);
    return hits.length > 0;
  }

  function emitCupPoseThrottled(dx, dy, shaking) {
    const now = performance.now();
    if (now - lastPoseBroadcast < 80) return;
    lastPoseBroadcast = now;
    callbacks.onCupPose({
      dx: Math.round(dx * 100) / 100,
      dy: Math.round(dy * 100) / 100,
      shaking: !!shaking,
      ts: Date.now()
    });
  }

  function onPointerDown(e) {
    audio && audio.unlock && audio.unlock();
    if (simMode !== 'idle' && simMode !== 'gathering') return;

    // [상태 A: Keep 선택 모드 (!cupShakeReady)]
    // - 주사위 클릭 → 즉시 HOLD 올리기 / 내리기!
    // - 트레이 바닥 빈 곳 클릭·드래그 → 아무 일도 안 일어남! (실수 투척 오작동 0%!)
    // - 오직 오른쪽 대기 중인 컵을 직접 클릭/드래그했을 때만 주워담기 → 공중 흔들기 진입!
    if (!cupShakeReady) {
      if (canClickDice && simMode === 'idle') {
        const hitIdx = hitTestSceneDice(e.clientX, e.clientY);
        if (hitIdx >= 0) {
          callbacks.onDieClick(hitIdx);
          return;
        }
      }
      if (!canThrow || rollsUsedState >= 3 || getUnheldIndices().length === 0) return;

      if (!hitTestCup(e.clientX, e.clientY)) {
        // 선택 화면에서 바닥 빈 곳 클릭/드래그는 무시 → 절대 실수로 안 굴러감!
        return;
      }

      // 오른쪽 대기 컵을 직접 터치/클릭! → 주워담기 + 공중으로 올라오며 드래그 연결!
      dragFromParkedCup = true;
      startGatherIntoCup(() => {
        notifyCupModeState();
      });
    } else {
      // [상태 B: 컵 흔들기 모드 (cupShakeReady === true, 0/3 시작 또는 다시 굴리기 진입 후)]
      if (!canThrow) return;
      dragFromParkedCup = false;
    }

    dragging = true;
    dragPointerId = e.pointerId;
    dragStartX = dragLastX = e.clientX;
    dragStartY = dragLastY = e.clientY;
    dragLastTime = performance.now();
    dragVelX = 0;
    dragVelY = 0;
    dragShakeAccum = 0;

    try { renderer.domElement.setPointerCapture(e.pointerId); } catch (_) {}
    callbacks.onDragVisual({ active: true, power: 0, ready: false, dx: 0, dy: 0 });
  }

  function onPointerMove(e) {
    if (!dragging || e.pointerId !== dragPointerId) return;
    const now = performance.now();
    const dt = Math.max(8, now - dragLastTime);
    const stepX = e.clientX - dragLastX;
    const stepY = e.clientY - dragLastY;
    const stepDist = Math.hypot(stepX, stepY);

    dragVelX = dragVelX * 0.45 + (stepX / dt) * 0.55;
    dragVelY = dragVelY * 0.45 + (stepY / dt) * 0.55;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    dragLastTime = now;

    const totalDx = e.clientX - dragStartX;
    const totalDy = e.clientY - dragStartY;
    const totalDist = Math.hypot(totalDx, totalDy);

    // 트레이 위 공중(y >= 3.65)에서 시원하게 흔들림! (절대 벽에 닿지 않음!)
    const normX = THREE.MathUtils.clamp(totalDx / 110, -2.0, 2.0);
    const normY = THREE.MathUtils.clamp(totalDy / 110, -1.6, 1.6);
    cupTargetPos.set(
      THREE.MathUtils.clamp(cupHoverPos.x + normX * 2.15, -3.2, 4.2),
      cupHoverPos.y + 0.35 + Math.min(0.45, stepDist * 0.015),
      THREE.MathUtils.clamp(cupHoverPos.z + normY * 1.55, -1.4, 3.2)
    );
    cupTargetRot.set(
      cupHoverRot.x + normY * 0.36 + (stepY * 0.012),
      cupHoverRot.y - normX * 0.22,
      cupHoverRot.z - normX * 0.42 - (stepX * 0.014)
    );

    dragShakeAccum += stepDist;
    if (dragShakeAccum > 16) {
      const intensity = Math.min(1, stepDist / 24);
      const countInCup = getUnheldIndices().length;
      impulseInCupDice(stepX / 12, stepY / 12, 0.5 + intensity * 0.9);
      audio && audio.sfxCupRattle && audio.sfxCupRattle(intensity, countInCup);
      dragShakeAccum = 0;
    }

    emitCupPoseThrottled(normX, normY, true);

    const speed = Math.hypot(dragVelX, dragVelY);
    const ready = totalDist >= MIN_DRAG_DIST || speed >= MIN_THROW_SPEED;
    const power = Math.min(1, Math.max(totalDist / 155, speed / 1.05));
    callbacks.onDragVisual({ active: true, power, ready, dx: totalDx, dy: totalDy });
  }

  function finishDrag(e, cancelled) {
    if (!dragging || (e && e.pointerId !== dragPointerId)) return;
    dragging = false;
    try { renderer.domElement.releasePointerCapture(dragPointerId); } catch (_) {}
    dragPointerId = null;

    const totalDx = (e ? e.clientX : dragLastX) - dragStartX;
    const totalDy = (e ? e.clientY : dragLastY) - dragStartY;
    const totalDist = Math.hypot(totalDx, totalDy);
    const speed = Math.hypot(dragVelX, dragVelY);
    const wasClickToEnter = dragFromParkedCup && totalDist < 22 && speed < 0.22;
    dragFromParkedCup = false;

    callbacks.onDragVisual({ active: false, power: 0, ready: false, dx: 0, dy: 0 });
    emitCupPoseThrottled(0, 0, false);

    if (cancelled || !canThrow) {
      cupTargetPos.copy(getActiveCupAnchorPos());
      cupTargetRot.copy(getActiveCupAnchorRot());
      return;
    }

    // A안: 대기 중이던 컵을 '한 번 클릭/터치'했다면 → 공중 흔들기 모드로 깔끔히 진입만 하고 경고음 없이 대기!
    if (wasClickToEnter) {
      cupTargetPos.copy(cupHoverPos);
      cupTargetRot.copy(cupHoverRot);
      notifyCupModeState();
      return;
    }

    // 일정 세기 미만이면 던지지 않고 공중 흔들기 대기 상태 유지 (+ [↩️ HOLD 다시 고르기] 가능!)
    if (totalDist < MIN_DRAG_DIST && speed < MIN_THROW_SPEED) {
      cupTargetPos.copy(cupHoverPos);
      cupTargetRot.copy(cupHoverRot);
      audio && audio.sfxWeakThrow && audio.sfxWeakThrow();
      notifyCupModeState();
      callbacks.onWeakThrow();
      return;
    }

    // 일정 세기 이상 → 휙! 투척!
    const useVel = speed > 0.28;
    const dirX = useVel ? dragVelX : totalDx;
    const dirZ = useVel ? dragVelY : totalDy;
    const power = Math.max(0.48, Math.min(1.0, Math.max(totalDist / 160, speed / 1.1)));
    launchThrow(dirX, dirZ, power);
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', (e) => finishDrag(e, false));
  renderer.domElement.addEventListener('pointercancel', (e) => finishDrag(e, true));

  // 마우스 호버 시 커서 피드백 (선택 모드에서 주사위·컵 위는 pointer, 흔들기 모드는 grab)
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (dragging) {
      renderer.domElement.style.cursor = 'grabbing';
      return;
    }
    if (simMode !== 'idle') {
      renderer.domElement.style.cursor = 'default';
      return;
    }
    if (cupShakeReady && canThrow) {
      renderer.domElement.style.cursor = 'grab';
    } else if (!cupShakeReady) {
      const overDie = canClickDice && hitTestSceneDice(e.clientX, e.clientY) >= 0;
      const overCup = canThrow && rollsUsedState < 3 && getUnheldIndices().length > 0 && hitTestCup(e.clientX, e.clientY);
      renderer.domElement.style.cursor = (overDie || overCup) ? 'pointer' : 'default';
    } else {
      renderer.domElement.style.cursor = 'default';
    }
  });

  // -------------------------------------------------------------------------
  // 모바일 자이로/가속도 센서 (공중 흔들기 모드일 때만 작동 → Keep 고르다 오작동 0%!)
  // -------------------------------------------------------------------------
  async function setGyroEnabled(enable) {
    if (!enable) {
      gyroEnabled = false;
      if (gyroListener) {
        window.removeEventListener('devicemotion', gyroListener);
        gyroListener = null;
      }
      return { ok: true, enabled: false };
    }

    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      return { ok: false, enabled: false, reason: 'unsupported' };
    }
    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        const res = await DeviceMotionEvent.requestPermission();
        if (res !== 'granted') return { ok: false, enabled: false, reason: 'denied' };
      } catch (_) {
        return { ok: false, enabled: false, reason: 'denied' };
      }
    }

    if (!gyroListener) {
      gyroListener = (ev) => {
        if (!gyroEnabled || !canThrow || !cupShakeReady || (simMode !== 'idle' && simMode !== 'gathering') || dragging) return;
        const now = performance.now();
        if (now < gyroCooldownUntil) return;

        const acc = ev.acceleration || ev.accelerationIncludingGravity;
        if (!acc) return;
        const ax = acc.x || 0;
        const ay = acc.y || 0;
        const az = acc.z || 0;
        const rawMag = Math.hypot(ax, ay, az);
        const mag = ev.acceleration && ev.acceleration.x !== null ? rawMag : Math.abs(rawMag - 9.8);

        if (mag > 4.2) {
          audio && audio.unlock && audio.unlock();
          const normX = THREE.MathUtils.clamp(ax / 10, -1.5, 1.5);
          const normY = THREE.MathUtils.clamp(ay / 10, -1.3, 1.3);
          cupTargetPos.set(cupHoverPos.x + normX * 1.4, cupHoverPos.y + 0.35, cupHoverPos.z + normY * 1.0);
          cupTargetRot.set(cupHoverRot.x + normY * 0.35, cupHoverRot.y, cupHoverRot.z - normX * 0.42);
          impulseInCupDice(normX * 1.4, normY * 1.4, Math.min(1.4, mag / 10));
          audio && audio.sfxCupRattle && audio.sfxCupRattle(Math.min(1, mag / 14), getUnheldIndices().length);
          emitCupPoseThrottled(normX, normY, true);
          gyroShakeEnergy = Math.min(30, gyroShakeEnergy + mag * 0.35);

          if (mag > 14.5 || (mag > 11.2 && gyroShakeEnergy > 14)) {
            gyroShakeEnergy = 0;
            gyroCooldownUntil = now + 1500;
            launchThrow(ax, -Math.abs(ay) - 3, Math.min(1, mag / 18));
          }
        } else {
          gyroShakeEnergy = Math.max(0, gyroShakeEnergy - 0.5);
          if (gyroShakeEnergy < 1 && cupTipAnim <= 0) {
            cupTargetPos.copy(getActiveCupAnchorPos());
            cupTargetRot.copy(getActiveCupAnchorRot());
          }
        }
      };
      window.addEventListener('devicemotion', gyroListener);
    }

    gyroEnabled = true;
    return { ok: true, enabled: true };
  }

  // -------------------------------------------------------------------------
  // 13) 메인 렌더 & 물리 애니메이션 루프
  // -------------------------------------------------------------------------
  let lastLoopTime = performance.now();
  const FIXED_DT = 1 / 120;
  let physAccum = 0;

  function animate(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);

    const frameDt = Math.min(0.05, (now - lastLoopTime) / 1000);
    lastLoopTime = now;

    // (1) 개별 HOLD <-> 중앙 선택 줄 포물선 비행
    if (flyAnims.size > 0) {
      flyAnims.forEach((anim, idx) => {
        const t = Math.min(1, (now - anim.startTime) / anim.dur);
        const ease = 1 - Math.pow(1 - t, 3);
        const m = diceMeshes[idx];
        m.position.lerpVectors(anim.startPos, anim.endPos, ease);
        m.position.y += Math.sin(t * Math.PI) * anim.arcH;
        m.quaternion.slerpQuaternions(anim.startQuat, anim.endQuat, ease);
        if (anim.startScale !== undefined && anim.endScale !== undefined) {
          m.scale.setScalar(THREE.MathUtils.lerp(anim.startScale, anim.endScale, ease));
        }
        if (t >= 1) {
          flyAnims.delete(idx);
          syncHighlightVisuals();
        }
      });
    }

    // (2) 톡·톡·톡 컵 주워담기 애니메이션 (컵이 공중으로 올라오며 주사위들이 쏙쏙 들어감!)
    if (simMode === 'gathering' && gatherAnim) {
      const elapsed = now - gatherAnim.startTime;
      const mouthWorld = new THREE.Vector3(0, CUP_H * 0.45, 0);
      cupGroup.localToWorld(mouthWorld);
      const insideWorld = new THREE.Vector3(0, 0.05, 0);
      cupGroup.localToWorld(insideWorld);

      let allDone = true;
      gatherAnim.items.forEach(item => {
        if (item.done) return;
        const localT = (elapsed - item.delay) / item.dur;
        if (localT < 0) {
          allDone = false;
          return;
        }
        const m = diceMeshes[item.idx];
        if (localT >= 1) {
          item.done = true;
          attachDieToCup(item.idx, item.order);
          impulseInCupDice(0, 0, 0.45);
          if (!item.soundPlayed) {
            item.soundPlayed = true;
            audio && audio.sfxCupGather && audio.sfxCupGather(item.order);
          }
          return;
        }
        allDone = false;
        const p = Math.min(1, localT);
        const ctrl = mouthWorld.clone().add(new THREE.Vector3(0, 1.9, 0));
        const inv = 1 - p;
        m.position.set(
          inv * inv * item.startPos.x + 2 * inv * p * ctrl.x + p * p * insideWorld.x,
          inv * inv * item.startPos.y + 2 * inv * p * ctrl.y + p * p * insideWorld.y,
          inv * inv * item.startPos.z + 2 * inv * p * ctrl.z + p * p * insideWorld.z
        );
        m.rotation.x += frameDt * 9.5;
        m.rotation.z += frameDt * 7.2;
        m.scale.setScalar(THREE.MathUtils.lerp(item.startScale || 1.15, 0.84, p));
      });

      if (allDone) {
        const doneCb = gatherAnim.onComplete;
        gatherAnim = null;
        cupLoaded = true;
        simMode = 'idle';
        notifyCupModeState();
        if (doneCb) doneCb();
      }
    }

    // (3) 컵에서 다시 중앙 선택 줄로 꺼내기 애니메이션
    else if (simMode === 'unloading' && unloadAnim) {
      const elapsed = now - unloadAnim.startTime;
      let allDone = true;
      unloadAnim.items.forEach(item => {
        const t = (elapsed - item.delay) / item.dur;
        if (t < 0) { allDone = false; return; }
        const p = Math.min(1, t);
        const ease = 1 - Math.pow(1 - p, 3);
        const m = diceMeshes[item.idx];
        m.position.lerpVectors(item.startPos, item.endPos, ease);
        m.position.y += Math.sin(p * Math.PI) * 1.15;
        m.quaternion.slerpQuaternions(item.startQuat, item.endQuat, ease);
        m.scale.setScalar(THREE.MathUtils.lerp(0.84, SELECT_ROW_SCALE, ease));
        if (p < 1) allDone = false;
      });
      if (allDone) {
        unloadAnim = null;
        simMode = 'idle';
        syncHighlightVisuals();
        notifyCupModeState();
      }
    }

    // (4) 물리 굴림 시뮬레이션 (강제 경계 클램프 → 이탈 0%)
    else if (simMode === 'rolling') {
      simElapsed += frameDt;
      physAccum += frameDt;
      let steps = 0;
      while (physAccum >= FIXED_DT && steps < 8) {
        world.step(FIXED_DT);
        for (const idx of activeUnheldIndices) {
          clampBodyInsideTray(diceBodies[idx]);
        }
        physAccum -= FIXED_DT;
        steps++;
      }

      let allStill = true;
      for (const idx of activeUnheldIndices) {
        const b = diceBodies[idx];
        const m = diceMeshes[idx];
        m.position.set(b.position.x, b.position.y, b.position.z);
        m.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);

        if (b.velocity.length() > 0.14 || b.angularVelocity.length() > 0.22 || b.position.y > DIE_HALF + 0.18) {
          allStill = false;
        }
      }

      if (simElapsed - lastFrameSampleTime >= 0.045 && recordedFrames.length < 55) {
        lastFrameSampleTime = simElapsed;
        recordedFrames.push({
          t: Math.round(simElapsed * 1000),
          d: activeUnheldIndices.map(idx => {
            const b = diceBodies[idx];
            return [
              Math.round(b.position.x * 100) / 100,
              Math.round(b.position.y * 100) / 100,
              Math.round(b.position.z * 100) / 100,
              Math.round(b.quaternion.x * 1000) / 1000,
              Math.round(b.quaternion.y * 1000) / 1000,
              Math.round(b.quaternion.z * 1000) / 1000,
              Math.round(b.quaternion.w * 1000) / 1000
            ];
          })
        });
      }

      if (allStill && simElapsed > 0.45) settleAccum += frameDt;
      else settleAccum = 0;

      if (settleAccum >= 0.22 || simElapsed >= 2.5) {
        const newFaces = currentFaces.slice();
        for (const idx of activeUnheldIndices) {
          if (tutorialForcedFaces && typeof tutorialForcedFaces[idx] === 'number') {
            newFaces[idx] = tutorialForcedFaces[idx];
          } else {
            newFaces[idx] = readTopFaceFromBody(diceBodies[idx]);
          }
          diceBodies[idx].sleep();
        }
        tutorialForcedFaces = null;
        currentFaces = newFaces;
        startAscendingAlignment(activeUnheldIndices, newFaces);
        callbacks.onRollSettled({
          faces: newFaces.slice(),
          unheldIndices: activeUnheldIndices.slice(),
          frames: recordedFrames
        });
      }
    }

    // (5) 원격 궤적 재생
    else if (simMode === 'playback' && playbackData) {
      const elapsedMs = now - playbackStartTime;
      const frames = playbackData.frames;
      const lastT = frames[frames.length - 1].t;
      if (elapsedMs >= lastT) {
        currentFaces = playbackData.faces.slice();
        const unheld = playbackData.unheld;
        playbackData = null;
        startAscendingAlignment(unheld, currentFaces);
      } else {
        let fi = 0;
        while (fi < frames.length - 2 && frames[fi + 1].t < elapsedMs) fi++;
        const f0 = frames[fi];
        const f1 = frames[fi + 1];
        const alpha = Math.max(0, Math.min(1, (elapsedMs - f0.t) / Math.max(1, f1.t - f0.t)));
        const qa = new THREE.Quaternion();
        const qb = new THREE.Quaternion();
        playbackData.unheld.forEach((dieIdx, k) => {
          const a = f0.d[k];
          const b = f1.d[k];
          if (!a || !b) return;
          const m = diceMeshes[dieIdx];
          m.position.set(
            THREE.MathUtils.lerp(a[0], b[0], alpha),
            THREE.MathUtils.lerp(a[1], b[1], alpha),
            THREE.MathUtils.lerp(a[2], b[2], alpha)
          );
          qa.set(a[3], a[4], a[5], a[6]);
          qb.set(b[3], b[4], b[5], b[6]);
          m.quaternion.slerpQuaternions(qa, qb, alpha);
        });
      }
    }

    // (6) 오름차순 중앙 일렬 정렬 (선택하기 좋게 큼직하게 떠오름!)
    else if (simMode === 'aligning') {
      const progress = Math.min(1, (now - alignStartTime) / 300);
      const ease = 1 - Math.pow(1 - progress, 3);
      for (const item of alignTargets) {
        const m = diceMeshes[item.idx];
        m.position.lerpVectors(item.startPos, item.endPos, ease);
        m.quaternion.slerpQuaternions(item.startQuat, item.endQuat, ease);
        m.scale.setScalar(THREE.MathUtils.lerp(item.startScale, item.endScale, ease));
      }
      if (progress >= 1) {
        simMode = 'idle';
        syncHighlightVisuals();
        notifyCupModeState();
      }
    }

    // (7) 컵 애니메이션 (투척 시 공중에서 엎고 → 오른쪽 대기 위치로 깔끔히 퇴장!)
    if (cupTipAnim > 0) {
      cupTipAnim = Math.max(0, cupTipAnim - frameDt * 2.2);
      const tipWave = Math.sin(cupTipAnim * Math.PI);
      if (cupTipAnim > 0.35) {
        cupTargetPos.set(
          cupHoverPos.x + cupTipDir.x * 1.15 * tipWave,
          cupHoverPos.y + 0.55 * tipWave,
          cupHoverPos.z + cupTipDir.y * 0.85 * tipWave
        );
        cupTargetRot.set(
          cupHoverRot.x - 1.35 * tipWave,
          cupHoverRot.y,
          cupHoverRot.z + 1.15 * tipWave
        );
      } else {
        // 투척 마무리 단계: 자연스럽게 오른쪽 바깥 대기 자리로 이동!
        cupTargetPos.copy(cupParkPos);
        cupTargetRot.copy(cupParkRot);
      }
    }

    const lerpRate = dragging ? 0.36 : 0.16;
    cupGroup.position.lerp(cupTargetPos, lerpRate);
    cupGroup.rotation.x = THREE.MathUtils.lerp(cupGroup.rotation.x, cupTargetRot.x, lerpRate);
    cupGroup.rotation.y = THREE.MathUtils.lerp(cupGroup.rotation.y, cupTargetRot.y, lerpRate);
    cupGroup.rotation.z = THREE.MathUtils.lerp(cupGroup.rotation.z, cupTargetRot.z, lerpRate);

    // 공중 흔들기 대기 시 미세한 부유 호흡감
    if (canThrow && cupShakeReady && !dragging && cupTipAnim <= 0 && simMode === 'idle') {
      cupGroup.position.y = cupHoverPos.y + Math.sin(now * 0.004) * 0.10;
    }

    stepInCupDice(frameDt);

    if (highlightedSet.size > 0 && simMode === 'idle') {
      const pulse = 0.94 + Math.sin(now * 0.01) * 0.08;
      highlightRings.forEach(ring => {
        if (ring.visible) ring.scale.set(pulse, pulse, 1);
      });
    }

    renderer.render(scene, camera);
  }
  rafId = requestAnimationFrame(animate);

  function syncHighlightVisuals() {
    const holdPosMap = computeHoldSlotPositions();
    holdCradleGlowMats.forEach(mat => {
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0;
    });

    for (let i = 0; i < 5; i++) {
      const m = diceMeshes[i];
      const ring = highlightRings[i];
      const isHi = highlightedSet.has(i) && simMode === 'idle' && rollsUsedState > 0;

      if (heldFlags[i] && holdPosMap[i]) {
        ring.visible = false;
        const slIdx = holdPosMap[i].slotIdx;
        if (isHi && holdCradleGlowMats[slIdx]) {
          holdCradleGlowMats[slIdx].emissive.setHex(currentTheme.highlightHex);
          holdCradleGlowMats[slIdx].emissiveIntensity = 1.25;
        }
      } else if (m.visible && m.parent === scene && isHi) {
        ring.position.set(m.position.x, Math.max(0.06, m.position.y - 0.56), m.position.z);
        ring.visible = true;
      } else {
        ring.visible = false;
      }
    }
  }

  function handleResize() {
    if (destroyed) return;
    const w = Math.max(200, container.clientWidth);
    const h = Math.max(160, container.clientHeight);
    renderer.setSize(w, h);
    updateCameraForSize(w, h);
  }

  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
  }
  window.addEventListener('resize', handleResize);

  // -------------------------------------------------------------------------
  // 외부 공개 API
  // -------------------------------------------------------------------------
  return {
    syncDisplay(opts) {
      const prevHeld = heldFlags.slice();
      const prevRolls = rollsUsedState;

      if (typeof opts.canThrow === 'boolean') canThrow = opts.canThrow;
      if (typeof opts.canClickDice === 'boolean') canClickDice = opts.canClickDice;
      if (typeof opts.rollsUsed === 'number') rollsUsedState = opts.rollsUsed;
      if (Array.isArray(opts.held)) heldFlags = opts.held.slice(0, 5);
      if (Array.isArray(opts.faces)) currentFaces = opts.faces.slice(0, 5);

      cupGroup.visible = true;

      if (simMode !== 'idle') {
        notifyCupModeState();
        return;
      }

      // 1) 새 턴 시작(0/3): 주사위 5개 전부 컵에 담고, 컵을 트레이 위 공중(cupHoverPos)에 띄워 대기!
      if (rollsUsedState === 0) {
        flyAnims.clear();
        cupLoaded = true;
        cupShakeReady = true;
        cupTargetPos.copy(cupHoverPos);
        cupTargetRot.copy(cupHoverRot);
        for (let i = 0; i < 5; i++) {
          attachDieToCup(i, i);
        }
        if (prevRolls !== 0) impulseInCupDice(0.2, 0.2, 0.55);
        syncHighlightVisuals();
        notifyCupModeState();
        return;
      }

      // 2) 1/3 ~ 3/3 상태:
      //    - 3/3이면 무조건 선택(기입) 상태 + 컵은 오른쪽 대기 자리
      if (rollsUsedState >= 3) {
        cupLoaded = false;
        cupShakeReady = false;
      }
      if (!dragging && cupTipAnim <= 0) {
        cupTargetPos.copy(getActiveCupAnchorPos());
        cupTargetRot.copy(getActiveCupAnchorRot());
      }

      const holdPosMap = computeHoldSlotPositions();
      const unheldSorted = [];
      for (let i = 0; i < 5; i++) {
        if (!heldFlags[i]) unheldSorted.push({ idx: i, val: currentFaces[i] });
      }
      unheldSorted.sort((a, b) => a.val - b.val || a.idx - b.idx);
      const selectPosMap = computeSelectRowPositions(unheldSorted);

      const now = performance.now();

      for (let i = 0; i < 5; i++) {
        const m = diceMeshes[i];
        const targetFaceQuat = FACE_UP_QUAT[currentFaces[i]] || FACE_UP_QUAT[1];

        if (heldFlags[i] && holdPosMap[i]) {
          const wasHeld = prevHeld[i] && prevRolls === rollsUsedState;
          attachDieToWorld(i);
          m.visible = true;
          const dest = holdPosMap[i].pos;

          if (!wasHeld && prevRolls > 0 && m.position.distanceTo(dest) > 0.2) {
            flyAnims.set(i, {
              startTime: now,
              dur: 220,
              startPos: m.position.clone(),
              endPos: dest.clone(),
              startQuat: m.quaternion.clone(),
              endQuat: targetFaceQuat.clone(),
              startScale: m.scale.x,
              endScale: 0.96,
              arcH: 1.45
            });
          } else {
            flyAnims.delete(i);
            m.scale.setScalar(0.96);
            m.position.copy(dest);
            m.quaternion.copy(targetFaceQuat);
          }
        } else {
          if (cupLoaded && cupShakeReady && rollsUsedState < 3) {
            const ord = unheldSorted.findIndex(u => u.idx === i);
            attachDieToCup(i, ord >= 0 ? ord : i);
          } else {
            const wasHeld = prevHeld[i] && prevRolls === rollsUsedState;
            attachDieToWorld(i);
            m.visible = true;
            const dest = selectPosMap[i];
            if (dest) {
              if (wasHeld && m.position.distanceTo(dest) > 0.2) {
                flyAnims.set(i, {
                  startTime: now,
                  dur: 220,
                  startPos: m.position.clone(),
                  endPos: dest.clone(),
                  startQuat: m.quaternion.clone(),
                  endQuat: targetFaceQuat.clone(),
                  startScale: m.scale.x,
                  endScale: SELECT_ROW_SCALE,
                  arcH: 1.25
                });
              } else {
                flyAnims.delete(i);
                m.scale.setScalar(SELECT_ROW_SCALE);
                m.position.copy(dest);
                m.quaternion.copy(targetFaceQuat);
              }
            }
          }
        }
      }

      syncHighlightVisuals();
      notifyCupModeState();
    },

    /** 봇 투척: 주워담기 → 트레이 위 공중 흔들기 → 공정 3D 물리 투척! */
    playBotGatherAndThrow(power) {
      const doShakeAndThrow = () => {
        if (destroyed) return;
        const start = performance.now();
        const dur = 520;
        const count = getUnheldIndices().length;
        const step = () => {
          if (destroyed || simMode !== 'idle') return;
          const t = performance.now() - start;
          if (t >= dur) {
            launchThrow(-0.78 + (Math.random() - 0.5) * 0.4, -0.25 + (Math.random() - 0.5) * 0.4, power || 0.76);
            return;
          }
          const wave = Math.sin(t * 0.045);
          cupTargetPos.set(cupHoverPos.x + wave * 0.95, cupHoverPos.y + 0.35, cupHoverPos.z + Math.cos(t * 0.04) * 0.45);
          cupTargetRot.set(cupHoverRot.x + 0.16, cupHoverRot.y, cupHoverRot.z - wave * 0.42);
          impulseInCupDice(wave * 1.1, Math.cos(t * 0.04) * 0.9, 0.75);
          audio && audio.sfxCupRattle && audio.sfxCupRattle(0.62, count);
          requestAnimationFrame(step);
        };
        step();
      };

      if (!cupLoaded && rollsUsedState >= 1) {
        startGatherIntoCup(() => {
          setTimeout(doShakeAndThrow, 160);
        });
      } else {
        cupShakeReady = true;
        cupTargetPos.copy(cupHoverPos);
        cupTargetRot.copy(cupHoverRot);
        doShakeAndThrow();
      }
    },

    triggerPhysicsThrow(power) {
      return launchThrow(-0.75 + (Math.random() - 0.5) * 0.4, -0.25 + (Math.random() - 0.5) * 0.4, power || 0.74);
    },

    enterCupShakeMode,
    unloadCupToTray,
    setTheme,

    setRemoteCupPose(pose) {
      if (dragging || cupTipAnim > 0 || !pose) return;
      if (!pose.shaking) {
        cupTargetPos.copy(getActiveCupAnchorPos());
        cupTargetRot.copy(getActiveCupAnchorRot());
        return;
      }
      if (!cupLoaded && rollsUsedState >= 1 && simMode === 'idle') {
        startGatherIntoCup();
      }
      cupShakeReady = true;
      cupTargetPos.set(
        THREE.MathUtils.clamp(cupHoverPos.x + (pose.dx || 0) * 1.4, -3.2, 4.2),
        cupHoverPos.y + 0.35,
        THREE.MathUtils.clamp(cupHoverPos.z + (pose.dy || 0) * 1.0, -1.4, 3.2)
      );
      cupTargetRot.set(
        cupHoverRot.x + (pose.dy || 0) * 0.34,
        cupHoverRot.y,
        cupHoverRot.z - (pose.dx || 0) * 0.42
      );
      impulseInCupDice((pose.dx || 0) * 0.9, (pose.dy || 0) * 0.9, 0.65);
      audio && audio.sfxCupRattle && audio.sfxCupRattle(0.48, getUnheldIndices().length);
    },

    playRemoteRoll,

    setHighlightedIndices(indices) {
      highlightedSet = new Set(Array.isArray(indices) ? indices : []);
      syncHighlightVisuals();
    },

    /** 튜토리얼 체험 전용: 다음 1회 굴림의 정착 눈 지정 (실전 게임에서는 절대 미사용) */
    setTutorialForcedFaces(facesOrNull) {
      tutorialForcedFaces = Array.isArray(facesOrNull) ? facesOrNull.slice(0, 5) : null;
    },

    /** 3D 오브젝트/영역의 현재 화면(viewport) 사각형 좌표 계산 (스포트라이트 코치마크용) */
    getScreenRectOfTarget(targetName) {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect || rect.width < 10 || rect.height < 10) return null;

      const projectPt = (v3) => {
        const p = v3.clone().project(camera);
        return {
          x: rect.left + (p.x * 0.5 + 0.5) * rect.width,
          y: rect.top + (-p.y * 0.5 + 0.5) * rect.height
        };
      };

      const pts = [];
      let padX = 18;
      let padY = 18;

      if (targetName === 'cup' || targetName === 'parkedCup') {
        const base = targetName === 'parkedCup' ? cupParkPos : cupGroup.position;
        const r = CUP_TOP_R + 0.22;
        pts.push(
          new THREE.Vector3(base.x - r, base.y + CUP_H * 0.55, base.z - r),
          new THREE.Vector3(base.x + r, base.y + CUP_H * 0.55, base.z + r),
          new THREE.Vector3(base.x - r, base.y - CUP_H * 0.45, base.z + r),
          new THREE.Vector3(base.x + r, base.y - CUP_H * 0.45, base.z - r)
        );
        padX = 22; padY = 22;
      } else if (targetName === 'highlightedDice') {
        for (let i = 0; i < 5; i++) {
          if (highlightedSet.has(i) && diceMeshes[i].visible && diceMeshes[i].parent === scene) {
            const p = diceMeshes[i].position;
            const half = DIE_HALF * SELECT_ROW_SCALE + 0.12;
            pts.push(
              new THREE.Vector3(p.x - half, p.y + half, p.z - half),
              new THREE.Vector3(p.x + half, p.y - half, p.z + half)
            );
          }
        }
        padX = 18; padY = 16;
      } else if (targetName === 'holdBar') {
        pts.push(
          new THREE.Vector3(-3.8, WALL_VISUAL_H + 0.2, HOLD_Z - 0.8),
          new THREE.Vector3( 3.8, WALL_VISUAL_H + 0.2, HOLD_Z + 0.8)
        );
        padX = 14; padY = 14;
      }

      if (pts.length === 0) return null;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      pts.forEach((v) => {
        const s = projectPt(v);
        if (s.x < minX) minX = s.x;
        if (s.x > maxX) maxX = s.x;
        if (s.y < minY) minY = s.y;
        if (s.y > maxY) maxY = s.y;
      });
      return {
        left: Math.max(4, minX - padX),
        top: Math.max(4, minY - padY),
        width: Math.max(56, (maxX - minX) + padX * 2),
        height: Math.max(56, (maxY - minY) + padY * 2)
      };
    },

    setGyroEnabled,
    isBusy() { return simMode !== 'idle'; },
    isCupLoaded() { return cupLoaded; },
    isCupShakeReady() { return cupShakeReady; },
    resize: handleResize,

    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      if (gyroListener) window.removeEventListener('devicemotion', gyroListener);
      renderer.dispose();
    }
  };
}

window.Heungtdice3D = { createScene, BOARD_THEMES };
window.dispatchEvent(new CustomEvent('heungtdice3d-ready'));
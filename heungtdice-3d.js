/* ==========================================================================
   흥트 다이스 (Heungt Dice) v2 - 시안 기반 3D 둥근 주사위 · 깊은 트레이 · 일체형 HOLD
   - 모서리가 매끈하게 둥근 광택 아이보리 주사위 (Rounded Cube + 음각 범프맵 + Clearcoat)
   - 주사위 높이 2.1배의 깊은 라운드 사각 벨벳 트레이 + 골드 나침반 문양 + 샴페인 골드 코너
   - 트레이 상단 일체형 3D HOLD 5칸 홈 + 클릭 시 포물선 비행 안착 연출
   - 0/3 시작부터 컵 속에 주사위 5개 실제 시각화 + 흔들면 컵 안에서 데구르르 굴러다님
   - 재굴림 시 컵을 잡거나 누르면 남은 주사위가 톡·톡·톡 포물선으로 컵 입구에 주워담김
   - 약하게 놓아 미투척 시 컵에 담긴 대기 상태 유지 + [꺼내서 HOLD 수정] 지원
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

// 보드 치수 (벽 높이가 주사위의 2배 이상 → 시각·물리 모두 완벽하게 감싸는 스위치 51 비율!)
const DIE_SIZE = 0.98;
const DIE_HALF = DIE_SIZE / 2;

const BED_W = 8.2;       // 내부 벨벳 X 폭 (-4.1 ~ +4.1)
const BED_D = 5.2;       // 내부 벨벳 Z 깊이
const BED_Z_CENTER = 0.85;
const BED_X_MIN = -BED_W / 2;
const BED_X_MAX =  BED_W / 2;
const BED_Z_MIN = BED_Z_CENTER - BED_D / 2; // -1.75
const BED_Z_MAX = BED_Z_CENTER + BED_D / 2; // +3.45

const RIM_THICK = 0.72;
const WALL_VISUAL_H = 1.92; // 주사위 높이(0.98)의 약 2배!
const HOLD_Z = -2.85;       // 상단 일체형 3D HOLD 홈 5칸의 Z 좌표
const HOLD_Y = 1.18;        // HOLD 홈 바닥 높이
const HOLD_X_LIST = [-3.04, -1.52, 0, 1.52, 3.04];

// 약한 던지기(고민/미투척) 임계치
const MIN_DRAG_DIST = 66;     // px
const MIN_THROW_SPEED = 0.40; // px/ms

// ---------------------------------------------------------------------------
// 1) 완벽한 둥근 모서리 3D 주사위 지오메트리 (6면 UV/재질 그룹 100% 유지)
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

// 라운드 사각 판/테두리용 ExtrudeGeometry 헬퍼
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
// 2) 고해상도 512px 프로시저럴 텍스처 (아이보리 음각 점 + 벨벳 나침반 + 네이비 가죽)
// ---------------------------------------------------------------------------
function createDieFaceTextures(num) {
  const S = 512;
  const cCol = document.createElement('canvas');
  cCol.width = S; cCol.height = S;
  const ctx = cCol.getContext('2d');

  const cBump = document.createElement('canvas');
  cBump.width = S; cBump.height = S;
  const btx = cBump.getContext('2d');

  // 따뜻한 진주빛 아이보리 레진 바탕
  const bg = ctx.createRadialGradient(S * 0.44, S * 0.40, 24, S * 0.5, S * 0.5, S * 0.72);
  bg.addColorStop(0, '#fffef9');
  bg.addColorStop(0.62, '#f6ebd2');
  bg.addColorStop(1, '#e1d1b0');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);

  // 범프맵 기본 표면 (높은 평면 = 밝은 회색)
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

    // 1) 움푹 패인 음각 림 하이라이트 (아래쪽 빛 반사 + 위쪽 그림자)
    ctx.beginPath();
    ctx.arc(x + 2, y + 4, r + 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x - 1, y - 2, r + 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(130, 108, 72, 0.34)';
    ctx.fill();

    // 2) 오목한 구형 음각 점 컬러 (1은 크림슨 레드, 2~6은 딥 차콜)
    const pipGrad = ctx.createRadialGradient(x + r * 0.22, y + r * 0.25, r * 0.08, x, y, r);
    if (isOne) {
      pipGrad.addColorStop(0, '#e63946');
      pipGrad.addColorStop(0.55, '#b81524');
      pipGrad.addColorStop(1, '#5e0710');
    } else {
      pipGrad.addColorStop(0, '#3e4452');
      pipGrad.addColorStop(0.55, '#191c24');
      pipGrad.addColorStop(1, '#07080b');
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = pipGrad;
    ctx.fill();

    // 3) 음각 점 내부 작은 광택 하이라이트
    ctx.beginPath();
    ctx.arc(x + r * 0.28, y + r * 0.28, r * 0.22, 0, Math.PI * 2);
    ctx.fillStyle = isOne ? 'rgba(255,205,210,0.38)' : 'rgba(255,255,255,0.22)';
    ctx.fill();

    // 4) 범프맵 오목 구형 그라데이션 (중앙이 가장 깊음 = 검정)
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

function createVelvetCompassTexture() {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');

  // 깊은 와인 레드 벨벳 조명 그라데이션
  const grad = ctx.createRadialGradient(S * 0.5, S * 0.46, 40, S * 0.5, S * 0.5, S * 0.68);
  grad.addColorStop(0, '#961b2f');
  grad.addColorStop(0.55, '#6e1020');
  grad.addColorStop(1, '#3d0610');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // 벨벳 미세 섬유결
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,215,215,0.032)' : 'rgba(18,0,4,0.065)';
    ctx.fillRect(x, y, 2, 2);
  }

  // 시안의 은은한 골드 8각 나침반 별 엠블럼!
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.strokeStyle = 'rgba(229, 193, 108, 0.28)';
  ctx.fillStyle = 'rgba(229, 193, 108, 0.08)';
  ctx.lineWidth = 3;

  // 원형 링
  ctx.beginPath(); ctx.arc(0, 0, 125, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); ctx.stroke();

  // 4방향 큰 별 + 4방향 대각 별
  const drawStar = (outerR, innerR, rot) => {
    ctx.save();
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? outerR : innerR;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  drawStar(210, 38, 0);
  drawStar(150, 30, Math.PI / 4);
  ctx.restore();

  // 내벽 근처 은은한 그림자 비네팅
  const vig = ctx.createRadialGradient(S / 2, S / 2, S * 0.34, S / 2, S / 2, S * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(15,0,4,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, S, S);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNavyLeatherTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, S, S);
  grad.addColorStop(0, '#223b63');
  grad.addColorStop(0.5, '#172b4a');
  grad.addColorStop(1, '#0f1e36');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  // 천연 가죽 그레인
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(145,185,235,0.045)' : 'rgba(4,9,20,0.085)';
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 골드 스티치 라인 (가죽 컵 상·하단용)
  ctx.strokeStyle = 'rgba(232, 198, 118, 0.62)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(0, 42); ctx.lineTo(S, 42);
  ctx.moveTo(0, S - 42); ctx.lineTo(S, S - 42);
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
  const callbacks = {
    onRollStarted: options.onRollStarted || (() => {}),
    onRollSettled: options.onRollSettled || (() => {}),
    onDieClick: options.onDieClick || (() => {}),
    onCupPose: options.onCupPose || (() => {}),
    onWeakThrow: options.onWeakThrow || (() => {}),
    onDragVisual: options.onDragVisual || (() => {}),
    onCupLoadedChange: options.onCupLoadedChange || (() => {})
  };

  let destroyed = false;
  let rafId = null;

  // 게임 동기화 상태
  let canThrow = false;
  let canClickDice = false;
  let rollsUsedState = 0;
  let heldFlags = [false, false, false, false, false];
  let currentFaces = [1, 2, 3, 4, 5];
  let highlightedSet = new Set();

  // 컵 적재 상태: 'loaded' (컵 안에 미고정 주사위들이 들어 있음) | 'unloaded' (바닥에 정렬돼 있음)
  let cupLoaded = true;
  let lastNotifiedCupLoaded = false;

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

  // 톡·톡·톡 주워담기 애니메이션 목록
  let gatherAnim = null; // { startTime, items: [{ idx, delay, startPos, startQuat, soundPlayed }], onComplete }
  // 컵에서 바닥으로 꺼내기 애니메이션
  let unloadAnim = null;
  // HOLD <-> 트레이 개별 주사위 포물선 비행 애니메이션
  const flyAnims = new Map(); // dieIdx -> { startTime, dur, startPos, endPos, startQuat, endQuat, arcH }

  // 컵 안의 실제 3D 주사위 로컬 흔들림 상태 (각 주사위별 위치·속도·회전)
  const inCupSim = [0, 1, 2, 3, 4].map((i) => ({
    lx: 0, ly: 0, lz: 0,
    vx: 0, vy: 0, vz: 0,
    rx: i * 0.7, ry: i * 1.1, rz: i * 0.5,
    vrx: 0, vry: 0, vrz: 0
  }));
  let cupShakeImpulse = 0;

  // 컵 포즈
  const cupRestPos = new THREE.Vector3(5.65, 1.45, 2.05);
  const cupRestRot = new THREE.Euler(0.32, -0.35, 0.14); // 입구가 카메라 쪽으로 살짝 기울어 속 주사위가 잘 보임!
  let cupTargetPos = cupRestPos.clone();
  let cupTargetRot = cupRestRot.clone();
  let cupTipAnim = 0;
  let cupTipDir = new THREE.Vector2(-1, -0.4);

  // 드래그 상태
  let dragging = false;
  let dragPointerId = null;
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
  // Renderer, Scene, Camera, Lighting
  // -------------------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = null;

  const width = Math.max(240, container.clientWidth || 640);
  const height = Math.max(220, container.clientHeight || 480);

  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 80);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  function updateCameraForSize(w, h) {
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    if (aspect < 0.85) {
      // 모바일 세로형: 위쪽 HOLD 포함 트레이 전체 + 하단 중앙 가죽 컵
      camera.fov = 43;
      camera.position.set(0, 17.8, 9.6);
      camera.lookAt(0, 0.2, 0.95);
      cupRestPos.set(0.0, 1.45, 5.55);
      cupRestRot.set(0.36, 0.0, 0.0);
    } else if (aspect < 1.22) {
      camera.fov = 40;
      camera.position.set(0.65, 16.5, 9.2);
      camera.lookAt(0.55, 0.25, 0.25);
      cupRestPos.set(5.45, 1.45, 2.25);
      cupRestRot.set(0.34, -0.35, 0.12);
    } else {
      // PC 가로형: 시안(`heungtdice_board_concept`)과 똑같은 58도 스튜디오 3/4 구도!
      camera.fov = 37;
      camera.position.set(0.75, 14.8, 8.6);
      camera.lookAt(0.75, 0.2, 0.15);
      cupRestPos.set(5.85, 1.42, 2.05);
      cupRestRot.set(0.34, -0.38, 0.14);
    }
    if (!dragging && cupTipAnim <= 0) {
      cupTargetPos.copy(cupRestPos);
      cupTargetRot.copy(cupRestRot);
    }
    camera.updateProjectionMatrix();
  }
  updateCameraForSize(width, height);

  // 스튜디오급 3점 조명
  const hemiLight = new THREE.HemisphereLight(0xfff7ea, 0x162845, 0.92);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.55);
  keyLight.position.set(4.5, 16.5, 6.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 34;
  keyLight.shadow.camera.left = -10;
  keyLight.shadow.camera.right = 10;
  keyLight.shadow.camera.top = 10;
  keyLight.shadow.camera.bottom = -10;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.PointLight(0xffd788, 1.25, 28);
  rimLight.position.set(-6.5, 7.5, -5.0);
  scene.add(rimLight);

  const cupSpotLight = new THREE.PointLight(0xfff2d6, 0.85, 14);
  cupSpotLight.position.set(5.8, 6.5, 3.5);
  scene.add(cupSpotLight);

  // -------------------------------------------------------------------------
  // 4) 시안 그대로의 깊은 라운드 사각 벨벳 트레이 + 일체형 3D HOLD 5칸 홈
  // -------------------------------------------------------------------------
  const trayGroup = new THREE.Group();
  scene.add(trayGroup);

  const velvetTex = createVelvetCompassTexture();
  const leatherTex = createNavyLeatherTexture();
  const leatherSolidTex = createNavyLeatherTexture();
  leatherSolidTex.repeat.set(2, 2);

  const velvetMat = new THREE.MeshStandardMaterial({
    map: velvetTex,
    roughness: 0.90,
    metalness: 0.03
  });
  const navyLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x1e355c,
    roughness: 0.56,
    metalness: 0.10
  });
  const navyInnerCradleMat = new THREE.MeshStandardMaterial({
    color: 0x0b172c,
    roughness: 0.88,
    metalness: 0.04
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe3be6b,
    roughness: 0.25,
    metalness: 0.86
  });

  // 트레이 전체 외곽 크기: X = 9.7, Z = 8.4 (center Z = 0.0)
  const OUTER_W = 9.75;
  const OUTER_D = 8.45;
  const OUTER_R = 0.82;

  // (a) 트레이 솔리드 베이스 판
  const baseShape = createRoundedRectShape(OUTER_W, OUTER_D, OUTER_R);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 3
  });
  baseGeo.rotateX(Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, navyLeatherMat);
  baseMesh.position.set(0, 0.0, 0.0);
  baseMesh.receiveShadow = true;
  baseMesh.castShadow = true;
  trayGroup.add(baseMesh);

  // (b) 깊은 내벽 프레임 (중앙 벨벳 구멍 + 상단 HOLD 5칸 구멍을 한 몸체에서 조각!)
  // ExtrudeGeometry는 XY 평면 → rotateX(PI/2) 시 (x, y, z) -> (x, -z, y) 이므로 Y가 곧 world +Z!
  const wallShape = createRoundedRectShape(OUTER_W, OUTER_D, OUTER_R);
  // 중앙 벨벳 바닥 구멍 (Z: -1.75 ~ +3.45 -> Y center = +0.85, height = 5.2)
  wallShape.holes.push(createRoundedHolePath(0, BED_Z_CENTER, BED_W, BED_D, 0.45));
  // 상단 5개 HOLD 홈 구멍 (Z = -2.85 -> Y = -2.85)
  HOLD_X_LIST.forEach(hx => {
    wallShape.holes.push(createRoundedHolePath(hx, HOLD_Z, 1.24, 1.24, 0.24));
  });

  const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: WALL_VISUAL_H,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 4
  });
  wallGeo.rotateX(Math.PI / 2);
  const wallMesh = new THREE.Mesh(wallGeo, navyLeatherMat);
  wallMesh.position.set(0, WALL_VISUAL_H, 0);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  trayGroup.add(wallMesh);

  // (c) 와인 레드 벨벳 바닥 (나침반 문양 포함!)
  const feltGeo = new THREE.PlaneGeometry(BED_W + 0.16, BED_D + 0.16);
  const feltMesh = new THREE.Mesh(feltGeo, velvetMat);
  feltMesh.rotation.x = -Math.PI / 2;
  feltMesh.position.set(0, 0.01, BED_Z_CENTER);
  feltMesh.receiveShadow = true;
  trayGroup.add(feltMesh);

  // (d) 샴페인 골드 외곽 테두리 링 (시안의 세련된 메탈릭 골드 프레임!)
  const goldFrameShape = createRoundedRectShape(OUTER_W + 0.24, OUTER_D + 0.24, OUTER_R + 0.1);
  goldFrameShape.holes.push(createRoundedHolePath(0, 0, OUTER_W - 0.18, OUTER_D - 0.18, OUTER_R - 0.08));
  const goldFrameGeo = new THREE.ExtrudeGeometry(goldFrameShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 3
  });
  goldFrameGeo.rotateX(Math.PI / 2);
  const goldFrameMesh = new THREE.Mesh(goldFrameGeo, goldMat);
  goldFrameMesh.position.set(0, WALL_VISUAL_H + 0.13, 0);
  goldFrameMesh.castShadow = true;
  trayGroup.add(goldFrameMesh);

  // (e) 상단 5개 일체형 3D HOLD 홈 바닥 + 골드 림 + 족보 강조 글로우 링
  const holdCradleRims = [];
  const holdCradleGlowMats = [];
  HOLD_X_LIST.forEach((hx, idx) => {
    // 홈 내부 바닥 (높이 HOLD_Y - DIE_HALF 만큼 받쳐 주사위가 예쁘게 절반 쏙 들어가 안착!)
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(1.26, HOLD_Y, 1.26),
      navyInnerCradleMat
    );
    pad.position.set(hx, HOLD_Y / 2, HOLD_Z);
    pad.receiveShadow = true;
    trayGroup.add(pad);

    // 홈 상단 얇은 골드 테두리
    const rimShape = createRoundedRectShape(1.38, 1.38, 0.28);
    rimShape.holes.push(createRoundedHolePath(0, 0, 1.20, 1.20, 0.22));
    const rimGeo = new THREE.ExtrudeGeometry(rimShape, { depth: 0.08, bevelEnabled: false });
    rimGeo.rotateX(Math.PI / 2);
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xe3be6b,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
      roughness: 0.26,
      metalness: 0.82
    });
    const rimMesh = new THREE.Mesh(rimGeo, glowMat);
    rimMesh.position.set(hx, WALL_VISUAL_H + 0.15, HOLD_Z);
    rimMesh.userData.holdSlotIndex = idx;
    trayGroup.add(rimMesh);

    holdCradleRims.push(rimMesh);
    holdCradleGlowMats.push(glowMat);
  });

  // -------------------------------------------------------------------------
  // 5) 스티치 네이비 가죽 주사위 컵 (골드 림 + 내부 벨벳 안감 + 클릭 판정용 콜라이더)
  // -------------------------------------------------------------------------
  const cupGroup = new THREE.Group();
  const CUP_TOP_R = 1.22;
  const CUP_BOT_R = 0.96;
  const CUP_H = 2.38;

  const cupOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(CUP_TOP_R, CUP_BOT_R, CUP_H, 40, 1, true),
    new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.50, metalness: 0.10, side: THREE.DoubleSide })
  );
  cupOuter.castShadow = true;
  cupOuter.userData.isCup = true;
  cupGroup.add(cupOuter);

  const cupInner = new THREE.Mesh(
    new THREE.CylinderGeometry(CUP_TOP_R - 0.07, CUP_BOT_R - 0.06, CUP_H - 0.04, 36, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x5c0c1b, roughness: 0.92, side: THREE.BackSide })
  );
  cupInner.userData.isCup = true;
  cupGroup.add(cupInner);

  const cupBottom = new THREE.Mesh(
    new THREE.CylinderGeometry(CUP_BOT_R, CUP_BOT_R, 0.14, 32),
    new THREE.MeshStandardMaterial({ color: 0x142542, roughness: 0.6 })
  );
  cupBottom.position.y = -CUP_H / 2 + 0.04;
  cupBottom.castShadow = true;
  cupBottom.userData.isCup = true;
  cupGroup.add(cupBottom);

  // 내부 바닥 레드 벨벳 패드 (컵 안쪽이 시안처럼 고급스럽게 보임)
  const cupInnerFloor = new THREE.Mesh(
    new THREE.CircleGeometry(CUP_BOT_R - 0.07, 32),
    new THREE.MeshStandardMaterial({ color: 0x691020, roughness: 0.92 })
  );
  cupInnerFloor.rotation.x = -Math.PI / 2;
  cupInnerFloor.position.y = -CUP_H / 2 + 0.13;
  cupGroup.add(cupInnerFloor);

  // 두꺼운 브러시드 골드 상단 림 + 하단 밴드
  const cupRim = new THREE.Mesh(new THREE.TorusGeometry(CUP_TOP_R - 0.02, 0.088, 18, 44), goldMat);
  cupRim.rotation.x = Math.PI / 2;
  cupRim.position.y = CUP_H / 2;
  cupRim.castShadow = true;
  cupRim.userData.isCup = true;
  cupGroup.add(cupRim);

  const cupBotRim = new THREE.Mesh(new THREE.TorusGeometry(CUP_BOT_R, 0.048, 12, 36), goldMat);
  cupBotRim.rotation.x = Math.PI / 2;
  cupBotRim.position.y = -CUP_H / 2 + 0.08;
  cupGroup.add(cupBotRim);

  // 컵 속 주사위들을 담는 로컬 컨테이너 (컵과 함께 움직이고 흔들림!)
  const cupDiceHolder = new THREE.Group();
  cupGroup.add(cupDiceHolder);

  cupGroup.position.copy(cupRestPos);
  cupGroup.rotation.copy(cupRestRot);
  scene.add(cupGroup);

  // -------------------------------------------------------------------------
  // 6) 5개 둥근 광택 아이보리 주사위 + 골드 하이라이트 링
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
  const ringGeo = new THREE.RingGeometry(0.62, 0.78, 36);

  for (let i = 0; i < 5; i++) {
    const mesh = new THREE.Mesh(dieGeo, dieFaceMats);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.dieIndex = i;
    scene.add(mesh);
    diceMeshes.push(mesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffdc5e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.94
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    ring.visible = false;
    scene.add(ring);
    highlightRings.push(ring);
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

  // 바닥 & 천장 (높이 4.4 제한으로 절대 튀어 넘지 못함!)
  const floorBody = new CANNON.Body({ mass: 0, material: feltPhysMat });
  floorBody.addShape(new CANNON.Plane());
  floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  floorBody.userData = { surface: 'felt' };
  world.addBody(floorBody);

  const ceilBody = new CANNON.Body({ mass: 0, material: wallPhysMat });
  ceilBody.addShape(new CANNON.Plane());
  ceilBody.position.set(0, 4.4, 0);
  ceilBody.quaternion.setFromEuler(Math.PI / 2, 0, 0);
  ceilBody.userData = { surface: 'wall' };
  world.addBody(ceilBody);

  // 초후막(두께 4.0) 4면 물리 내벽 (고속 터널링 원천 차단!)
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

  // 매 물리 서브스텝 후 트레이 내부 강제 경계 보정 (이탈 0.00% 수학적 보장!)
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
    if (b.position.y < DIE_HALF) {
      b.position.y = DIE_HALF;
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
  // 8) 컵 속 주사위 배치 & 실시간 굴림(텀블링) 시뮬레이션
  // -------------------------------------------------------------------------
  const IN_CUP_SLOTS = [
    [-0.42, -0.35, -0.36],
    [ 0.42, -0.35, -0.32],
    [ 0.00, -0.35,  0.42],
    [-0.36,  0.42,  0.12],
    [ 0.36,  0.42, -0.08]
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
    m.scale.setScalar(0.84); // 컵 안에 자연스럽게 5개까지 옹기종기 담기는 비율
    m.position.set(sim.lx, sim.ly, sim.lz);
    m.rotation.set(sim.rx, sim.ry, sim.rz);
    m.visible = true;
    highlightRings[idx].visible = false;
  }

  function impulseInCupDice(dx, dy, strength) {
    cupShakeImpulse = Math.min(1.6, cupShakeImpulse + strength * 0.45);
    const unheld = getUnheldIndices();
    unheld.forEach((idx) => {
      const s = inCupSim[idx];
      s.vx += (dx * 0.14 + (Math.random() - 0.5) * 0.18) * strength;
      s.vz += (dy * 0.14 + (Math.random() - 0.5) * 0.18) * strength;
      s.vy += (0.08 + Math.random() * 0.16) * strength;
      s.vrx += (Math.random() - 0.5) * 0.45 * strength;
      s.vry += (Math.random() - 0.5) * 0.45 * strength;
      s.vrz += (Math.random() - 0.5) * 0.45 * strength;
    });
  }

  function stepInCupDice(dt) {
    const unheld = getUnheldIndices();
    cupShakeImpulse = Math.max(0, cupShakeImpulse - dt * 2.8);
    unheld.forEach((idx, order) => {
      const m = diceMeshes[idx];
      if (m.parent !== cupDiceHolder) return;
      const s = inCupSim[idx];
      const home = IN_CUP_SLOTS[order % IN_CUP_SLOTS.length];

      // 홈 위치로 살짝 복원 + 중력 + 흔들림 관성
      s.vx += (home[0] - s.lx) * 14 * dt;
      s.vz += (home[2] - s.lz) * 14 * dt;
      s.vy += (home[1] - s.ly) * 18 * dt;

      s.vx *= 0.86; s.vy *= 0.84; s.vz *= 0.86;
      s.lx += s.vx; s.ly += s.vy; s.lz += s.vz;

      // 컵 내벽 원형 반지름 제한
      const r = Math.hypot(s.lx, s.lz);
      const maxR = 0.56;
      if (r > maxR) {
        s.lx = (s.lx / r) * maxR;
        s.lz = (s.lz / r) * maxR;
        s.vx *= -0.5; s.vz *= -0.5;
      }
      s.ly = THREE.MathUtils.clamp(s.ly, -0.58, 0.72);

      // 텀블링 회전
      s.rx += s.vrx; s.ry += s.vry; s.rz += s.vrz;
      s.vrx *= 0.90; s.vry *= 0.90; s.vrz *= 0.90;

      m.position.set(s.lx, s.ly, s.lz);
      m.rotation.set(s.rx, s.ry, s.rz);
    });
  }

  // -------------------------------------------------------------------------
  // 9) 위치 계산 (트레이 중앙 오름차순 + 상단 3D HOLD 5칸)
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

  function computeTrayAlignedPositions(unheldList) {
    const n = unheldList.length;
    const spacing = n >= 5 ? 1.38 : 1.50;
    const startX = -((n - 1) * spacing) / 2;
    const map = {};
    unheldList.forEach((entry, order) => {
      map[entry.idx] = new THREE.Vector3(startX + order * spacing, DIE_HALF + 0.01, BED_Z_CENTER + 0.15);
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
        pos: new THREE.Vector3(HOLD_X_LIST[slotIdx], HOLD_Y + DIE_HALF - 0.04, HOLD_Z)
      };
    });
    return map;
  }

  function notifyCupLoadedState() {
    // 1~2회 굴림 후 컵에 주사위가 담겨 있을 때만 [↩️ 꺼내서 HOLD 수정] 버튼 활성화!
    const showUnloadBtn = canThrow && rollsUsedState >= 1 && rollsUsedState < 3 && cupLoaded && simMode === 'idle';
    if (showUnloadBtn !== lastNotifiedCupLoaded) {
      lastNotifiedCupLoaded = showUnloadBtn;
      callbacks.onCupLoadedChange(showUnloadBtn);
    }
  }

  function startAscendingAlignment(unheldIndices, faces) {
    const sorted = unheldIndices
      .map(idx => ({ idx, val: faces[idx] }))
      .sort((a, b) => a.val - b.val || a.idx - b.idx);
    const posMap = computeTrayAlignedPositions(sorted);

    alignTargets = sorted.map(item => {
      attachDieToWorld(item.idx);
      const m = diceMeshes[item.idx];
      m.scale.setScalar(1.0);
      return {
        idx: item.idx,
        startPos: m.position.clone(),
        endPos: posMap[item.idx],
        startQuat: m.quaternion.clone(),
        endQuat: FACE_UP_QUAT[item.val].clone()
      };
    });
    alignStartTime = performance.now();
    cupLoaded = false;
    simMode = 'aligning';
    notifyCupLoadedState();
  }

  // -------------------------------------------------------------------------
  // 10) 톡·톡·톡 포물선 컵 주워담기 & 컵에서 다시 꺼내기
  // -------------------------------------------------------------------------
  function startGatherIntoCup(onComplete) {
    if (cupLoaded) {
      if (onComplete) onComplete();
      return;
    }
    const unheld = getUnheldIndices();
    if (unheld.length === 0) {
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
        delay: order * 78,
        dur: 270,
        startPos: m.position.clone(),
        startQuat: m.quaternion.clone(),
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
  }

  function unloadCupToTray() {
    if (!cupLoaded || rollsUsedState < 1 || rollsUsedState >= 3 || simMode !== 'idle') return false;
    const unheld = getUnheldIndices();
    if (unheld.length === 0) return false;

    const sorted = unheld
      .map(idx => ({ idx, val: currentFaces[idx] }))
      .sort((a, b) => a.val - b.val || a.idx - b.idx);
    const posMap = computeTrayAlignedPositions(sorted);

    // 컵 입구에서 트레이 중앙으로 부드럽게 꺼내 정렬!
    const mouthWorld = new THREE.Vector3(0, CUP_H * 0.45, 0);
    cupGroup.localToWorld(mouthWorld);

    const items = sorted.map((entry, order) => {
      attachDieToWorld(entry.idx);
      const m = diceMeshes[entry.idx];
      m.position.copy(mouthWorld);
      m.scale.setScalar(0.88);
      m.visible = true;
      return {
        idx: entry.idx,
        delay: order * 45,
        dur: 260,
        startPos: mouthWorld.clone(),
        endPos: posMap[entry.idx],
        startQuat: m.quaternion.clone(),
        endQuat: FACE_UP_QUAT[entry.val].clone()
      };
    });

    audio && audio.sfxCupUnload && audio.sfxCupUnload();
    cupLoaded = false;
    unloadAnim = { startTime: performance.now(), items };
    simMode = 'unloading';
    notifyCupLoadedState();
    return true;
  }

  // -------------------------------------------------------------------------
  // 11) 공정 3D 물리 투척 (컵 입구에서 직접 쏟아져 깊은 트레이 안으로!)
  // -------------------------------------------------------------------------
  function launchThrow(dirX, dirZ, power) {
    if (simMode !== 'idle' && simMode !== 'gathering') return false;
    const unheld = getUnheldIndices();
    if (unheld.length === 0) return false;

    // 혹시 아직 gather 중이었다면 즉시 정리
    gatherAnim = null;
    flyAnims.clear();

    const p = Math.max(0.45, Math.min(1.0, power || 0.72));
    let vx = Number.isFinite(dirX) ? dirX : -0.8;
    let vz = Number.isFinite(dirZ) ? dirZ : -0.35;
    const mag = Math.hypot(vx, vz) || 1;
    vx /= mag;
    vz /= mag;

    // 패턴 조작 방지 미세 랜덤 각도 지터
    const jitterAngle = (Math.random() - 0.5) * 0.34;
    const cosA = Math.cos(jitterAngle);
    const sinA = Math.sin(jitterAngle);
    const rx = vx * cosA - vz * sinA;
    const rz = vx * sinA + vz * cosA;

    cupTipAnim = 1.0;
    cupTipDir.set(rx, rz);
    cupLoaded = false;
    audio && audio.sfxCupThrow && audio.sfxCupThrow(p);
    notifyCupLoadedState();

    // 트레이 안쪽 안전한 투척 시작 영역 (컵 쪽 벽 근처에서 중앙을 향해 발사!)
    const launchBaseX = THREE.MathUtils.clamp(cupRestPos.x * 0.48, SAFE_X_MIN + 0.9, SAFE_X_MAX - 0.9);
    const launchBaseZ = THREE.MathUtils.clamp(cupRestPos.z * 0.48 + BED_Z_CENTER * 0.4, SAFE_Z_MIN + 0.8, SAFE_Z_MAX - 0.8);

    activeUnheldIndices = unheld;
    recordedFrames = [];
    lastFrameSampleTime = 0;
    simElapsed = 0;
    settleAccum = 0;
    simMode = 'rolling';

    // HOLD된 주사위는 상단 3D HOLD 홈에 그대로 예쁘게 남아 있고 물리만 잠재움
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

      const spreadX = (k - (unheld.length - 1) / 2) * 0.48 + (Math.random() - 0.5) * 0.22;
      const spreadZ = (Math.random() - 0.5) * 0.48;
      const sx = THREE.MathUtils.clamp(launchBaseX + spreadX, SAFE_X_MIN + 0.3, SAFE_X_MAX - 0.3);
      const sz = THREE.MathUtils.clamp(launchBaseZ + spreadZ, SAFE_Z_MIN + 0.3, SAFE_Z_MAX - 0.3);
      const sy = 2.05 + k * 0.28 + Math.random() * 0.18;

      body.position.set(sx, sy, sz);

      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      ));
      body.quaternion.set(q.x, q.y, q.z, q.w);

      // 트레이 중앙(0, BED_Z_CENTER)을 향하는 힘 + 미세 랜덤 지터
      const toCenterX = (-sx * 0.55) + rx * 2.1;
      const toCenterZ = (BED_Z_CENTER - sz) * 0.55 + rz * 2.1;
      const normC = Math.hypot(toCenterX, toCenterZ) || 1;
      const speedScale = (3.6 + p * 3.4) * (0.88 + Math.random() * 0.24);

      body.velocity.set(
        (toCenterX / normC) * speedScale + (Math.random() - 0.5) * 1.9,
        1.15 + Math.random() * 1.35,
        (toCenterZ / normC) * speedScale + (Math.random() - 0.5) * 1.9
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

  // -------------------------------------------------------------------------
  // 원격 플레이어 / 관전자 궤적 재생
  // -------------------------------------------------------------------------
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
    cupTipDir.set(-0.7, -0.35);
    cupLoaded = false;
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
  // 12) 터치/마우스 인터랙션 (주사위 HOLD 클릭 · 컵 주워담기 · 흔들기 · 투척)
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
    // 컵 안에 들어가 있는 주사위는 HOLD 클릭 대상에서 제외!
    const targets = diceMeshes.filter(m => m.visible && m.parent === scene);
    const hits = raycaster.intersectObjects(targets, false);
    if (hits.length > 0) return hits[0].object.userData.dieIndex;
    return -1;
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

    // 1) 트레이 바닥이나 상단 3D HOLD 홈의 주사위를 직접 클릭하면 HOLD 토글!
    // (단, 컵에 이미 주사위를 주워담아 둔 상태라면 HOLD 변경은 [꺼내서 HOLD 수정] 버튼으로 유도하거나, HOLD된 주사위는 그대로 둠)
    if (canClickDice && !cupLoaded && simMode === 'idle') {
      const hitIdx = hitTestSceneDice(e.clientX, e.clientY);
      if (hitIdx >= 0) {
        callbacks.onDieClick(hitIdx);
        return;
      }
    }

    // 2) 내 턴이고 굴릴 수 있으면 → 먼저 남은 주사위를 컵으로 톡·톡·톡 주워담고 드래그 시작!
    if (!canThrow) return;
    dragging = true;
    dragPointerId = e.pointerId;
    dragStartX = dragLastX = e.clientX;
    dragStartY = dragLastY = e.clientY;
    dragLastTime = performance.now();
    dragVelX = 0;
    dragVelY = 0;
    dragShakeAccum = 0;

    try { renderer.domElement.setPointerCapture(e.pointerId); } catch (_) {}

    if (!cupLoaded && rollsUsedState >= 1) {
      // 바닥의 미고정 주사위들을 톡·톡·톡 포물선으로 컵에 주워담기!
      startGatherIntoCup(() => {
        notifyCupLoadedState();
      });
    }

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

    const normX = THREE.MathUtils.clamp(totalDx / 115, -1.6, 1.6);
    const normY = THREE.MathUtils.clamp(totalDy / 115, -1.6, 1.6);
    cupTargetPos.set(
      THREE.MathUtils.clamp(cupRestPos.x + normX * 1.55, -4.5, 6.8),
      cupRestPos.y + 0.55 + Math.min(0.5, stepDist * 0.016),
      THREE.MathUtils.clamp(cupRestPos.z + normY * 1.25, -2.0, 6.2)
    );
    cupTargetRot.set(
      cupRestRot.x + normY * 0.44 + (stepY * 0.014),
      cupRestRot.y - normX * 0.26,
      cupRestRot.z - normX * 0.52 - (stepX * 0.016)
    );

    // 컵 속 실제 주사위들에 흔들림 물리 충격 전달 + 리얼 달그락 소리!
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
    const power = Math.min(1, Math.max(totalDist / 160, speed / 1.1));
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

    callbacks.onDragVisual({ active: false, power: 0, ready: false, dx: 0, dy: 0 });
    emitCupPoseThrottled(0, 0, false);

    if (cancelled || !canThrow) {
      cupTargetPos.copy(cupRestPos);
      cupTargetRot.copy(cupRestRot);
      return;
    }

    // 일정 세기 미만이면 던지지 않고 컵에 담긴 대기 상태 유지 (+ [꺼내서 HOLD 수정] 활성화!)
    if (totalDist < MIN_DRAG_DIST && speed < MIN_THROW_SPEED) {
      cupTargetPos.copy(cupRestPos);
      cupTargetRot.copy(cupRestRot);
      audio && audio.sfxWeakThrow && audio.sfxWeakThrow();
      notifyCupLoadedState();
      callbacks.onWeakThrow();
      return;
    }

    // 일정 세기 이상 → 휙! 투척!
    const useVel = speed > 0.28;
    const dirX = useVel ? dragVelX : totalDx;
    const dirZ = useVel ? dragVelY : totalDy;
    const power = Math.max(0.48, Math.min(1.0, Math.max(totalDist / 165, speed / 1.15)));
    launchThrow(dirX, dirZ, power);
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', (e) => finishDrag(e, false));
  renderer.domElement.addEventListener('pointercancel', (e) => finishDrag(e, true));

  // -------------------------------------------------------------------------
  // 모바일 자이로/가속도 센서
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
        if (!gyroEnabled || !canThrow || (simMode !== 'idle' && simMode !== 'gathering') || dragging) return;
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
          if (!cupLoaded && rollsUsedState >= 1 && simMode === 'idle') {
            startGatherIntoCup(() => notifyCupLoadedState());
          }
          const normX = THREE.MathUtils.clamp(ax / 10, -1.3, 1.3);
          const normY = THREE.MathUtils.clamp(ay / 10, -1.3, 1.3);
          cupTargetPos.set(cupRestPos.x + normX * 1.1, cupRestPos.y + 0.4, cupRestPos.z + normY * 0.8);
          cupTargetRot.set(cupRestRot.x + normY * 0.4, cupRestRot.y, cupRestRot.z - normX * 0.5);
          impulseInCupDice(normX * 1.4, normY * 1.4, Math.min(1.4, mag / 10));
          audio && audio.sfxCupRattle && audio.sfxCupRattle(Math.min(1, mag / 14), getUnheldIndices().length);
          emitCupPoseThrottled(normX, normY, true);
          gyroShakeEnergy = Math.min(30, gyroShakeEnergy + mag * 0.35);

          if (mag > 14.5 || (mag > 11.2 && gyroShakeEnergy > 14)) {
            gyroShakeEnergy = 0;
            gyroCooldownUntil = now + 1500;
            launchThrow(ax, -Math.abs(ay) - 4, Math.min(1, mag / 18));
          }
        } else {
          gyroShakeEnergy = Math.max(0, gyroShakeEnergy - 0.5);
          if (gyroShakeEnergy < 1 && cupTipAnim <= 0) {
            cupTargetPos.copy(cupRestPos);
            cupTargetRot.copy(cupRestRot);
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

    // (1) 개별 HOLD <-> 트레이 포물선 비행 애니메이션
    if (flyAnims.size > 0) {
      flyAnims.forEach((anim, idx) => {
        const t = Math.min(1, (now - anim.startTime) / anim.dur);
        const ease = 1 - Math.pow(1 - t, 3);
        const m = diceMeshes[idx];
        m.position.lerpVectors(anim.startPos, anim.endPos, ease);
        m.position.y += Math.sin(t * Math.PI) * anim.arcH;
        m.quaternion.slerpQuaternions(anim.startQuat, anim.endQuat, ease);
        if (t >= 1) {
          flyAnims.delete(idx);
          syncHighlightVisuals();
        }
      });
    }

    // (2) 톡·톡·톡 컵 주워담기 애니메이션
    if (simMode === 'gathering' && gatherAnim) {
      const elapsed = now - gatherAnim.startTime;
      const mouthWorld = new THREE.Vector3(0, CUP_H * 0.42, 0);
      cupGroup.localToWorld(mouthWorld);
      const insideWorld = new THREE.Vector3(0, 0.0, 0);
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
        // 2차 베지어 포물선: 바닥 -> 컵 입구 위 -> 컵 속으로 쏙!
        const ctrl = mouthWorld.clone().add(new THREE.Vector3(0, 2.35, 0));
        const inv = 1 - p;
        m.position.set(
          inv * inv * item.startPos.x + 2 * inv * p * ctrl.x + p * p * insideWorld.x,
          inv * inv * item.startPos.y + 2 * inv * p * ctrl.y + p * p * insideWorld.y,
          inv * inv * item.startPos.z + 2 * inv * p * ctrl.z + p * p * insideWorld.z
        );
        m.rotation.x += frameDt * 9.5;
        m.rotation.z += frameDt * 7.2;
        m.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.84, p));
      });

      if (allDone) {
        const doneCb = gatherAnim.onComplete;
        gatherAnim = null;
        cupLoaded = true;
        simMode = 'idle';
        notifyCupLoadedState();
        if (doneCb) doneCb();
      }
    }

    // (3) 컵에서 다시 바닥으로 꺼내기 애니메이션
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
        m.position.y += Math.sin(p * Math.PI) * 1.45;
        m.quaternion.slerpQuaternions(item.startQuat, item.endQuat, ease);
        m.scale.setScalar(THREE.MathUtils.lerp(0.84, 1.0, ease));
        if (p < 1) allDone = false;
      });
      if (allDone) {
        unloadAnim = null;
        simMode = 'idle';
        syncHighlightVisuals();
      }
    }

    // (4) 물리 굴림 시뮬레이션 (강제 경계 클램프 포함 → 이탈 0%)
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

        if (b.velocity.length() > 0.14 || b.angularVelocity.length() > 0.22 || b.position.y > DIE_HALF + 0.16) {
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
          newFaces[idx] = readTopFaceFromBody(diceBodies[idx]);
          diceBodies[idx].sleep();
        }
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

    // (6) 오름차순 일렬 정렬
    else if (simMode === 'aligning') {
      const progress = Math.min(1, (now - alignStartTime) / 280);
      const ease = 1 - Math.pow(1 - progress, 3);
      for (const item of alignTargets) {
        const m = diceMeshes[item.idx];
        m.position.lerpVectors(item.startPos, item.endPos, ease);
        m.quaternion.slerpQuaternions(item.startQuat, item.endQuat, ease);
      }
      if (progress >= 1) {
        simMode = 'idle';
        syncHighlightVisuals();
      }
    }

    // (7) 가죽 컵 애니메이션 + 컵 속 주사위 실시간 굴림
    if (cupTipAnim > 0) {
      cupTipAnim = Math.max(0, cupTipAnim - frameDt * 2.1);
      const tipWave = Math.sin(cupTipAnim * Math.PI);
      cupTargetPos.set(
        cupRestPos.x + cupTipDir.x * 1.45 * tipWave,
        cupRestPos.y + 1.05 * tipWave,
        cupRestPos.z + cupTipDir.y * 1.15 * tipWave
      );
      cupTargetRot.set(
        cupRestRot.x - 1.45 * tipWave,
        cupRestRot.y,
        cupRestRot.z + 1.15 * tipWave
      );
      if (cupTipAnim <= 0) {
        cupTargetPos.copy(cupRestPos);
        cupTargetRot.copy(cupRestRot);
      }
    }

    const lerpRate = dragging ? 0.34 : 0.16;
    cupGroup.position.lerp(cupTargetPos, lerpRate);
    cupGroup.rotation.x = THREE.MathUtils.lerp(cupGroup.rotation.x, cupTargetRot.x, lerpRate);
    cupGroup.rotation.y = THREE.MathUtils.lerp(cupGroup.rotation.y, cupTargetRot.y, lerpRate);
    cupGroup.rotation.z = THREE.MathUtils.lerp(cupGroup.rotation.z, cupTargetRot.z, lerpRate);

    if (canThrow && !dragging && cupTipAnim <= 0 && simMode === 'idle') {
      cupGroup.position.y = cupRestPos.y + Math.sin(now * 0.004) * 0.08;
    }

    // 컵 안에 담겨 있는 주사위들 매 프레임 물리 굴림 업데이트
    stepInCupDice(frameDt);

    // 족보 하이라이트 펄스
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
    // 모든 3D HOLD 홈 림 발광 초기화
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
          holdCradleGlowMats[slIdx].emissive.setHex(0xffc933);
          holdCradleGlowMats[slIdx].emissiveIntensity = 1.15;
        }
      } else if (m.visible && m.parent === scene && isHi) {
        ring.position.set(m.position.x, 0.04, m.position.z);
        ring.visible = true;
      } else {
        ring.visible = false;
      }
    }
  }

  function handleResize() {
    if (destroyed) return;
    const w = Math.max(200, container.clientWidth);
    const h = Math.max(180, container.clientHeight);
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
        notifyCupLoadedState();
        return;
      }

      // 1) 새 턴 시작(0/3): 주사위 5개 전부 가죽 컵 안에 옹기종기 실제로 담아 보여줌!
      if (rollsUsedState === 0) {
        flyAnims.clear();
        cupLoaded = true;
        for (let i = 0; i < 5; i++) {
          attachDieToCup(i, i);
        }
        if (prevRolls !== 0) impulseInCupDice(0.2, 0.2, 0.55);
        syncHighlightVisuals();
        notifyCupLoadedState();
        return;
      }

      // 2) 1/3 ~ 3/3 상태: HOLD된 주사위는 상단 3D HOLD 홈에, 미고정 주사위는 트레이 또는 컵 안에 배치!
      const holdPosMap = computeHoldSlotPositions();
      const unheldSorted = [];
      for (let i = 0; i < 5; i++) {
        if (!heldFlags[i]) unheldSorted.push({ idx: i, val: currentFaces[i] });
      }
      unheldSorted.sort((a, b) => a.val - b.val || a.idx - b.idx);
      const trayPosMap = computeTrayAlignedPositions(unheldSorted);

      const now = performance.now();

      for (let i = 0; i < 5; i++) {
        const m = diceMeshes[i];
        const targetFaceQuat = FACE_UP_QUAT[currentFaces[i]] || FACE_UP_QUAT[1];

        if (heldFlags[i] && holdPosMap[i]) {
          // 상단 일체형 3D HOLD 홈으로 포물선 비행!
          const wasHeld = prevHeld[i] && prevRolls === rollsUsedState;
          attachDieToWorld(i);
          m.scale.setScalar(0.95);
          m.visible = true;
          const dest = holdPosMap[i].pos;

          if (!wasHeld && prevRolls > 0 && m.position.distanceTo(dest) > 0.2) {
            flyAnims.set(i, {
              startTime: now,
              dur: 240,
              startPos: m.position.clone(),
              endPos: dest.clone(),
              startQuat: m.quaternion.clone(),
              endQuat: targetFaceQuat.clone(),
              arcH: 1.85
            });
          } else {
            flyAnims.delete(i);
            m.position.copy(dest);
            m.quaternion.copy(targetFaceQuat);
          }
        } else {
          // 미고정 주사위
          if (cupLoaded && rollsUsedState < 3) {
            const ord = unheldSorted.findIndex(u => u.idx === i);
            attachDieToCup(i, ord >= 0 ? ord : i);
          } else {
            const wasHeld = prevHeld[i] && prevRolls === rollsUsedState;
            attachDieToWorld(i);
            m.scale.setScalar(1.0);
            m.visible = true;
            const dest = trayPosMap[i];
            if (dest) {
              if (wasHeld && m.position.distanceTo(dest) > 0.2) {
                flyAnims.set(i, {
                  startTime: now,
                  dur: 240,
                  startPos: m.position.clone(),
                  endPos: dest.clone(),
                  startQuat: m.quaternion.clone(),
                  endQuat: targetFaceQuat.clone(),
                  arcH: 1.55
                });
              } else {
                flyAnims.delete(i);
                m.position.copy(dest);
                m.quaternion.copy(targetFaceQuat);
              }
            }
          }
        }
      }

      syncHighlightVisuals();
      notifyCupLoadedState();
    },

    /** 봇/타임아웃 투척: 바닥에 주사위가 남아 있으면 먼저 톡·톡·톡 컵으로 주워담고 → 흔들고 → 투척! */
    playBotGatherAndThrow(power) {
      const doShakeAndThrow = () => {
        if (destroyed) return;
        const start = performance.now();
        const dur = 500;
        const count = getUnheldIndices().length;
        const step = () => {
          if (destroyed || simMode !== 'idle') return;
          const t = performance.now() - start;
          if (t >= dur) {
            launchThrow(-0.78 + (Math.random() - 0.5) * 0.4, -0.35 + (Math.random() - 0.5) * 0.4, power || 0.76);
            return;
          }
          const wave = Math.sin(t * 0.045);
          cupTargetPos.set(cupRestPos.x + wave * 0.65, cupRestPos.y + 0.45, cupRestPos.z + Math.cos(t * 0.04) * 0.35);
          cupTargetRot.set(cupRestRot.x + 0.22, cupRestRot.y, cupRestRot.z - wave * 0.48);
          impulseInCupDice(wave * 1.1, Math.cos(t * 0.04) * 0.9, 0.75);
          audio && audio.sfxCupRattle && audio.sfxCupRattle(0.62, count);
          requestAnimationFrame(step);
        };
        step();
      };

      if (!cupLoaded && rollsUsedState >= 1) {
        startGatherIntoCup(() => {
          setTimeout(doShakeAndThrow, 140);
        });
      } else {
        doShakeAndThrow();
      }
    },

    triggerPhysicsThrow(power) {
      return launchThrow(-0.75 + (Math.random() - 0.5) * 0.4, -0.35 + (Math.random() - 0.5) * 0.4, power || 0.74);
    },

    unloadCupToTray,

    setRemoteCupPose(pose) {
      if (dragging || cupTipAnim > 0 || !pose) return;
      if (!pose.shaking) {
        cupTargetPos.copy(cupRestPos);
        cupTargetRot.copy(cupRestRot);
        return;
      }
      if (!cupLoaded && rollsUsedState >= 1 && simMode === 'idle') {
        startGatherIntoCup();
      }
      cupTargetPos.set(
        THREE.MathUtils.clamp(cupRestPos.x + (pose.dx || 0) * 1.25, -4.0, 6.5),
        cupRestPos.y + 0.45,
        THREE.MathUtils.clamp(cupRestPos.z + (pose.dy || 0) * 1.0, -1.6, 5.8)
      );
      cupTargetRot.set(
        cupRestRot.x + (pose.dy || 0) * 0.38,
        cupRestRot.y,
        cupRestRot.z - (pose.dx || 0) * 0.46
      );
      impulseInCupDice((pose.dx || 0) * 0.9, (pose.dy || 0) * 0.9, 0.65);
      audio && audio.sfxCupRattle && audio.sfxCupRattle(0.48, getUnheldIndices().length);
    },

    playRemoteRoll,

    setHighlightedIndices(indices) {
      highlightedSet = new Set(Array.isArray(indices) ? indices : []);
      syncHighlightVisuals();
    },

    setGyroEnabled,
    isBusy() { return simMode !== 'idle'; },
    isCupLoaded() { return cupLoaded; },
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

window.Heungtdice3D = { createScene };
window.dispatchEvent(new CustomEvent('heungtdice3d-ready'));

/* ==========================================================================
   흥트 다이스 (Heungt Dice) - Three.js + cannon-es 공정 3D 물리 엔진
   - 딥 네이비 + 메탈릭 골드 프레임 + 와인 레드 벨벳 펠트 트레이 + 네이비 가죽 컵
   - 100% 순수 3D 강체 물리 충돌 (확률 개입·보정 0%, 정지 쿼터니언으로 윗면 판독)
   - 약한 던지기 꼼수 방지(최소 거리/속도 임계치) + 미세 랜덤 지터(패턴 조작 방지)
   - PC/모바일 터치 드래그(흔들기→투척) + 모바일 자이로/가속도 센서 완벽 통합
   - 실시간 충돌음(주사위↔주사위/펠트/벽) + 컵 흔들기 원격 동기화 + 궤적 재생
   ========================================================================== */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import * as CANNON from 'https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js';

// 주사위 로컬 6면 매핑 (마주보는 면 합 = 7, +Y가 1)
// Three.js BoxGeometry material index: 0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z
const FACE_VALUES = [3, 4, 1, 6, 2, 5];
const FACE_NORMALS = [
  new THREE.Vector3(1, 0, 0),   // 3
  new THREE.Vector3(-1, 0, 0),  // 4
  new THREE.Vector3(0, 1, 0),   // 1
  new THREE.Vector3(0, -1, 0),  // 6
  new THREE.Vector3(0, 0, 1),   // 2
  new THREE.Vector3(0, 0, -1)   // 5
];

// 각 눈(1~6)이 정확히 윗면(+Y)을 보도록 만드는 깔끔한 정렬용 쿼터니언
const FACE_UP_QUAT = {
  1: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)),
  2: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
  3: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)),
  4: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2)),
  5: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
  6: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0))
};

const DIE_SIZE = 1.12;
const DIE_HALF = DIE_SIZE / 2;
const TRAY_W = 8.4;   // 내부 X 폭
const TRAY_D = 6.2;   // 내부 Z 깊이
const WALL_H = 1.65;

// 약한 던지기(꼼수) 방지 임계치
const MIN_DRAG_DIST = 68;     // px
const MIN_THROW_SPEED = 0.42; // px/ms

// ---------------------------------------------------------------------------
// 프로시저럴 텍스처 생성기 (아이보리 주사위 6면, 벨벳 펠트, 네이비 가죽)
// ---------------------------------------------------------------------------
function createDieFaceTexture(num) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  // 따뜻한 아이보리 바탕 + 미세한 둥근 베벨 음영
  const bg = ctx.createRadialGradient(118, 108, 16, 128, 128, 165);
  bg.addColorStop(0, '#fffdf7');
  bg.addColorStop(0.75, '#f5ebd6');
  bg.addColorStop(1, '#dfd0b4');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // 부드러운 모서리 테두리
  ctx.strokeStyle = 'rgba(130, 105, 70, 0.25)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);

  const pos = {
    tl: [68, 68],   tr: [188, 68],
    ml: [68, 128],  mc: [128, 128], mr: [188, 128],
    bl: [68, 188],  br: [188, 188]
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
  const r = isOne ? 31 : 21;

  for (const key of layouts[num]) {
    const [x, y] = pos[key];
    // 음각 테두리
    ctx.beginPath();
    ctx.arc(x, y + 2, r + 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();

    // 주사위 눈 (1은 클래식 크림슨 레드, 2~6은 깊은 다크 차콜)
    const pipGrad = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
    if (isOne) {
      pipGrad.addColorStop(0, '#e63946');
      pipGrad.addColorStop(0.7, '#b51725');
      pipGrad.addColorStop(1, '#7a0c16');
    } else {
      pipGrad.addColorStop(0, '#363b47');
      pipGrad.addColorStop(0.7, '#1b1e26');
      pipGrad.addColorStop(1, '#0c0e13');
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = pipGrad;
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createVelvetTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // 깊은 와인 레드 벨벳 그라데이션
  const grad = ctx.createRadialGradient(256, 256, 30, 256, 256, 360);
  grad.addColorStop(0, '#8d192b');
  grad.addColorStop(0.65, '#6a1020');
  grad.addColorStop(1, '#460813');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // 벨벳 미세 섬유 질감
  for (let i = 0; i < 9500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,210,210,0.035)' : 'rgba(20,0,5,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  // 은은한 골드 내측 보더라인
  ctx.strokeStyle = 'rgba(229, 193, 108, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, 468, 468);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLeatherTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#1e3557');
  grad.addColorStop(0.5, '#152742');
  grad.addColorStop(1, '#0e1b30');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // 가죽 미세 엠보싱
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(130,170,220,0.05)' : 'rgba(5,10,22,0.09)';
    ctx.beginPath();
    ctx.arc(x, y, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 골드 스티치 라인
  ctx.strokeStyle = 'rgba(229, 193, 108, 0.5)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(0, 28); ctx.lineTo(256, 28);
  ctx.moveTo(0, 228); ctx.lineTo(256, 228);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// 메인 3D 트레이 & 가죽 컵 물리 컨트롤러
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
    onDragVisual: options.onDragVisual || (() => {})
  };

  let destroyed = false;
  let rafId = null;

  // 상태
  let canThrow = false;
  let canClickDice = false;
  let heldFlags = [false, false, false, false, false];
  let currentFaces = [1, 2, 3, 4, 5];
  let highlightedSet = new Set();

  let simMode = 'idle'; // 'idle' | 'rolling' | 'aligning' | 'playback'
  let simElapsed = 0;
  let settleAccum = 0;
  let activeUnheldIndices = [];
  let recordedFrames = [];
  let lastFrameSampleTime = 0;
  let alignStartTime = 0;
  let alignTargets = []; // { idx, startPos, endPos, startQuat, endQuat }
  let playbackData = null;
  let playbackStartTime = 0;

  // 컵 포즈 (로컬 드래그 + 원격 보간 + 투척 연출)
  const cupRestPos = new THREE.Vector3(2.95, 1.35, 2.25);
  const cupRestRot = new THREE.Euler(-0.32, 0.35, 0.18);
  let cupTargetPos = cupRestPos.clone();
  let cupTargetRot = cupRestRot.clone();
  let cupTipAnim = 0; // > 0 일 때 컵을 앞으로 쏟아붓는 애니메이션 진행
  let cupTipDir = new THREE.Vector2(-1, -1);

  // 드래그 제스처 추적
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

  // 자이로 센서 추적
  let gyroEnabled = false;
  let gyroShakeEnergy = 0;
  let gyroCooldownUntil = 0;
  let gyroListener = null;

  // 1) Three.js Renderer & Scene
  const scene = new THREE.Scene();
  scene.background = null; // 투명 배경으로 깊은 네이비 CSS 무대와 자연스럽게 융합

  const width = Math.max(240, container.clientWidth || 560);
  const height = Math.max(220, container.clientHeight || 420);

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';
  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  function updateCameraForSize(w, h) {
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    if (aspect < 0.92) {
      // 모바일 세로형: 트레이 + 하단 가죽 컵이 한눈에 꽉 차도록
      camera.fov = 44;
      camera.position.set(0, 13.8, 7.6);
      camera.lookAt(0, -0.25, 0.65);
      cupRestPos.set(0.0, 1.35, 3.25);
      cupRestRot.set(-0.38, 0.0, 0.0);
    } else if (aspect < 1.25) {
      camera.fov = 40;
      camera.position.set(0, 12.6, 7.2);
      camera.lookAt(0, -0.2, 0.35);
      cupRestPos.set(2.55, 1.35, 2.35);
      cupRestRot.set(-0.32, 0.35, 0.18);
    } else {
      // PC 가로형: 트레이 + 우측 하단 가죽 컵
      camera.fov = 38;
      camera.position.set(0, 11.4, 6.7);
      camera.lookAt(0, -0.2, 0.25);
      cupRestPos.set(3.05, 1.35, 2.15);
      cupRestRot.set(-0.32, 0.38, 0.20);
    }
    if (!dragging && cupTipAnim <= 0) {
      cupTargetPos.copy(cupRestPos);
      cupTargetRot.copy(cupRestRot);
    }
    camera.updateProjectionMatrix();
  }
  updateCameraForSize(width, height);

  // 2) 조명 (고급 라운지 카지노·보드게임 테이블 조명)
  const hemiLight = new THREE.HemisphereLight(0xfff5e4, 0x16243d, 0.88);
  scene.add(hemiLight);

  const mainLight = new THREE.DirectionalLight(0xfff4df, 1.45);
  mainLight.position.set(3.5, 13.5, 5.2);
  mainLight.castShadow = true;
  mainLight.shadow.mapSize.width = 1024;
  mainLight.shadow.mapSize.height = 1024;
  mainLight.shadow.camera.near = 2;
  mainLight.shadow.camera.far = 26;
  mainLight.shadow.camera.left = -7.5;
  mainLight.shadow.camera.right = 7.5;
  mainLight.shadow.camera.top = 7.5;
  mainLight.shadow.camera.bottom = -7.5;
  mainLight.shadow.bias = -0.0006;
  scene.add(mainLight);

  const goldRimLight = new THREE.PointLight(0xffd27d, 1.1, 22);
  goldRimLight.position.set(-5.5, 5.5, -4.0);
  scene.add(goldRimLight);

  // 3) 레드 벨벳 트레이 + 네이비/골드 프레임 메시
  const trayGroup = new THREE.Group();
  scene.add(trayGroup);

  const velvetTex = createVelvetTexture();
  const leatherTex = createLeatherTexture();

  const feltMat = new THREE.MeshStandardMaterial({
    map: velvetTex,
    roughness: 0.88,
    metalness: 0.04
  });
  const navyFrameMat = new THREE.MeshStandardMaterial({
    map: leatherTex,
    roughness: 0.55,
    metalness: 0.12
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9b25f,
    roughness: 0.28,
    metalness: 0.82
  });

  // 바닥 펠트
  const feltGeo = new THREE.BoxGeometry(TRAY_W + 0.2, 0.3, TRAY_D + 0.2);
  const feltMesh = new THREE.Mesh(feltGeo, feltMat);
  feltMesh.position.set(0, -0.15, 0);
  feltMesh.receiveShadow = true;
  trayGroup.add(feltMesh);

  // 외곽 네이비 쿠션 테두리 4면 + 골드 상단 몰딩
  const rimThick = 0.58;
  const rimHeight = 0.86;
  const wallSpecs = [
    { w: TRAY_W + rimThick * 2, d: rimThick, x: 0, z: -(TRAY_D / 2 + rimThick / 2) },
    { w: TRAY_W + rimThick * 2, d: rimThick, x: 0, z:  (TRAY_D / 2 + rimThick / 2) },
    { w: rimThick, d: TRAY_D, x: -(TRAY_W / 2 + rimThick / 2), z: 0 },
    { w: rimThick, d: TRAY_D, x:  (TRAY_W / 2 + rimThick / 2), z: 0 }
  ];
  wallSpecs.forEach(ws => {
    const wMesh = new THREE.Mesh(new THREE.BoxGeometry(ws.w, rimHeight, ws.d), navyFrameMat);
    wMesh.position.set(ws.x, rimHeight / 2 - 0.12, ws.z);
    wMesh.castShadow = true;
    wMesh.receiveShadow = true;
    trayGroup.add(wMesh);

    // 골드 상단 라인
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(ws.w + 0.04, 0.07, ws.d + 0.04),
      goldMat
    );
    trim.position.set(ws.x, rimHeight - 0.11, ws.z);
    trayGroup.add(trim);
  });

  // 4개 모서리 메탈릭 골드 브래킷 (시안과 동일한 고급 디테일)
  const cornerX = TRAY_W / 2 + rimThick * 0.55;
  const cornerZ = TRAY_D / 2 + rimThick * 0.55;
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.82, rimHeight + 0.08, 0.82), goldMat);
    cap.position.set(sx * cornerX, rimHeight / 2 - 0.08, sz * cornerZ);
    cap.castShadow = true;
    trayGroup.add(cap);
  });

  // 4) 3D 네이비 가죽 주사위 통 (골드 림 포함)
  const cupGroup = new THREE.Group();
  const cupOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.76, 2.05, 32, 1, true),
    new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.48, metalness: 0.12, side: THREE.DoubleSide })
  );
  cupOuter.castShadow = true;
  cupGroup.add(cupOuter);

  const cupInner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.89, 0.72, 2.0, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x520b18, roughness: 0.9, side: THREE.BackSide })
  );
  cupGroup.add(cupInner);

  const cupBottom = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76, 0.76, 0.12, 28),
    new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.55 })
  );
  cupBottom.position.y = -1.0;
  cupBottom.castShadow = true;
  cupGroup.add(cupBottom);

  // 골드 상단 테두리 링 + 하단 골드 밴드
  const cupRim = new THREE.Mesh(new THREE.TorusGeometry(0.94, 0.068, 16, 36), goldMat);
  cupRim.rotation.x = Math.PI / 2;
  cupRim.position.y = 1.02;
  cupRim.castShadow = true;
  cupGroup.add(cupRim);

  const cupBottomRing = new THREE.Mesh(new THREE.TorusGeometry(0.77, 0.045, 12, 32), goldMat);
  cupBottomRing.rotation.x = Math.PI / 2;
  cupBottomRing.position.y = -0.94;
  cupGroup.add(cupBottomRing);

  cupGroup.position.copy(cupRestPos);
  cupGroup.rotation.copy(cupRestRot);
  scene.add(cupGroup);

  // 5) 5개 3D 아이보리 주사위 + 골드 하이라이트 링
  const dieFaceMats = FACE_VALUES.map(num => new THREE.MeshStandardMaterial({
    map: createDieFaceTexture(num),
    roughness: 0.26,
    metalness: 0.06
  }));
  const dieGeo = new THREE.BoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE);

  const diceMeshes = [];
  const highlightRings = [];
  const ringGeo = new THREE.RingGeometry(0.74, 0.92, 32);

  for (let i = 0; i < 5; i++) {
    const mesh = new THREE.Mesh(dieGeo, dieFaceMats);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.dieIndex = i;
    mesh.visible = false; // 첫 굴림 전에는 컵 안에 들어가 있음
    scene.add(mesh);
    diceMeshes.push(mesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd54f,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    ring.visible = false;
    scene.add(ring);
    highlightRings.push(ring);
  }

  // 6) cannon-es 순수 물리 월드
  const world = new CANNON.World();
  world.gravity.set(0, -30, 0);
  world.broadphase = new CANNON.NaiveBroadphase();
  world.solver.iterations = 14;

  const dicePhysMat = new CANNON.Material('dice');
  const feltPhysMat = new CANNON.Material('felt');
  const wallPhysMat = new CANNON.Material('wall');

  world.addContactMaterial(new CANNON.ContactMaterial(dicePhysMat, feltPhysMat, {
    friction: 0.36,
    restitution: 0.34
  }));
  world.addContactMaterial(new CANNON.ContactMaterial(dicePhysMat, wallPhysMat, {
    friction: 0.25,
    restitution: 0.56
  }));
  world.addContactMaterial(new CANNON.ContactMaterial(dicePhysMat, dicePhysMat, {
    friction: 0.18,
    restitution: 0.46
  }));

  // 바닥 평면
  const floorBody = new CANNON.Body({ mass: 0, material: feltPhysMat });
  floorBody.addShape(new CANNON.Plane());
  floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  floorBody.userData = { surface: 'felt' };
  world.addBody(floorBody);

  // 천장 평면 (주사위가 밖으로 튀어나가는 것 원천 방지)
  const ceilBody = new CANNON.Body({ mass: 0, material: wallPhysMat });
  ceilBody.addShape(new CANNON.Plane());
  ceilBody.position.set(0, 6.2, 0);
  ceilBody.quaternion.setFromEuler(Math.PI / 2, 0, 0);
  ceilBody.userData = { surface: 'wall' };
  world.addBody(ceilBody);

  // 트레이 4면 내벽
  const halfW = TRAY_W / 2 - 0.05;
  const halfD = TRAY_D / 2 - 0.05;
  const wallBodiesSpec = [
    { pos: [0, WALL_H / 2, -halfD - 0.25], half: [halfW + 0.5, WALL_H * 2, 0.25] },
    { pos: [0, WALL_H / 2,  halfD + 0.25], half: [halfW + 0.5, WALL_H * 2, 0.25] },
    { pos: [-halfW - 0.25, WALL_H / 2, 0], half: [0.25, WALL_H * 2, halfD + 0.5] },
    { pos: [ halfW + 0.25, WALL_H / 2, 0], half: [0.25, WALL_H * 2, halfD + 0.5] }
  ];
  wallBodiesSpec.forEach(w => {
    const b = new CANNON.Body({ mass: 0, material: wallPhysMat });
    b.addShape(new CANNON.Box(new CANNON.Vec3(w.half[0], w.half[1], w.half[2])));
    b.position.set(w.pos[0], w.pos[1], w.pos[2]);
    b.userData = { surface: 'wall' };
    world.addBody(b);
  });

  // 주사위 강체 5개 + 실시간 충돌음 콜백
  const diceBodies = [];
  for (let i = 0; i < 5; i++) {
    const body = new CANNON.Body({
      mass: 1.0,
      material: dicePhysMat,
      linearDamping: 0.14,
      angularDamping: 0.16
    });
    body.addShape(new CANNON.Box(new CANNON.Vec3(DIE_HALF, DIE_HALF, DIE_HALF)));
    body.position.set(0, -10 - i * 2, 0);
    body.sleep();
    body.userData = { surface: 'dice', dieIndex: i };

    body.addEventListener('collide', (e) => {
      if (simMode !== 'rolling') return;
      const other = e.body;
      const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (impact < 0.65) return;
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

  // -------------------------------------------------------------------------
  // 유틸리티: 정지한 주사위의 실제 윗면(1~6) 순수 물리 판독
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

  // 오름차순 일렬 정렬 위치 계산 (트레이 중앙)
  function computeAlignedPositions(unheldList) {
    const n = unheldList.length;
    const spacing = n >= 5 ? 1.46 : 1.58;
    const startX = -((n - 1) * spacing) / 2;
    const map = {};
    unheldList.forEach((entry, order) => {
      map[entry.idx] = new THREE.Vector3(startX + order * spacing, DIE_HALF, -0.15);
    });
    return map;
  }

  function startAscendingAlignment(unheldIndices, faces) {
    const sorted = unheldIndices
      .map(idx => ({ idx, val: faces[idx] }))
      .sort((a, b) => a.val - b.val || a.idx - b.idx);
    const posMap = computeAlignedPositions(sorted);

    alignTargets = sorted.map(item => {
      const m = diceMeshes[item.idx];
      return {
        idx: item.idx,
        startPos: m.position.clone(),
        endPos: posMap[item.idx],
        startQuat: m.quaternion.clone(),
        endQuat: FACE_UP_QUAT[item.val].clone()
      };
    });
    alignStartTime = performance.now();
    simMode = 'aligning';
  }

  // -------------------------------------------------------------------------
  // 공정 투척 실행 (터치 드래그 / 자이로 / AI 봇 모두 동일한 물리 파이프라인!)
  // -------------------------------------------------------------------------
  function launchThrow(dirX, dirZ, power) {
    if (simMode !== 'idle') return false;
    const unheld = [];
    for (let i = 0; i < 5; i++) {
      if (!heldFlags[i]) unheld.push(i);
    }
    if (unheld.length === 0) return false;

    const p = Math.max(0.45, Math.min(1.0, power || 0.72));
    // 방향 벡터 정규화 + 미세 랜덤 각도 지터 (패턴 조작 꼼수 방지)
    let vx = Number.isFinite(dirX) ? dirX : -0.55;
    let vz = Number.isFinite(dirZ) ? dirZ : -0.85;
    const mag = Math.hypot(vx, vz) || 1;
    vx /= mag;
    vz /= mag;

    // 트레이 중앙 쪽을 향하도록 안전 보정 + 랜덤 편차
    const jitterAngle = (Math.random() - 0.5) * 0.34;
    const cosA = Math.cos(jitterAngle);
    const sinA = Math.sin(jitterAngle);
    const rx = vx * cosA - vz * sinA;
    const rz = vx * sinA + vz * cosA;

    // 컵이 앞으로 쏟아붓는 연출 시작
    cupTipAnim = 1.0;
    cupTipDir.set(rx, rz);
    audio && audio.sfxCupThrow && audio.sfxCupThrow(p);

    // 컵 입구 근처에서 주사위 발사 (서로 겹치지 않도록 미세 오프셋 + 완전 랜덤 초기 회전)
    const originX = THREE.MathUtils.clamp(cupRestPos.x * 0.55, -2.4, 2.4);
    const originZ = THREE.MathUtils.clamp(cupRestPos.z * 0.65, -1.6, 2.1);

    activeUnheldIndices = unheld;
    recordedFrames = [];
    lastFrameSampleTime = 0;
    simElapsed = 0;
    settleAccum = 0;
    simMode = 'rolling';

    // 보유(HOLD) 중인 주사위는 물리 공간 밖으로 치우고 숨김
    for (let i = 0; i < 5; i++) {
      if (heldFlags[i]) {
        diceMeshes[i].visible = false;
        highlightRings[i].visible = false;
        diceBodies[i].sleep();
        diceBodies[i].position.set(0, -12 - i * 2, 0);
        diceBodies[i].velocity.set(0, 0, 0);
        diceBodies[i].angularVelocity.set(0, 0, 0);
      }
    }

    unheld.forEach((idx, k) => {
      const body = diceBodies[idx];
      const mesh = diceMeshes[idx];
      body.wakeUp();

      // 컵 입구에서 살짝 흩어져 출발
      const spreadX = (k - (unheld.length - 1) / 2) * 0.58 + (Math.random() - 0.5) * 0.25;
      const spreadZ = (Math.random() - 0.5) * 0.45;
      const startX = THREE.MathUtils.clamp(originX + spreadX, -halfW + 0.85, halfW - 0.85);
      const startZ = THREE.MathUtils.clamp(originZ + spreadZ, -halfD + 0.85, halfD - 0.85);
      const startY = 2.45 + k * 0.36 + Math.random() * 0.3;

      body.position.set(startX, startY, startZ);

      // 완전 무작위 초기 쿼터니언 (6면 균등 확률 보장)
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      ));
      body.quaternion.set(q.x, q.y, q.z, q.w);

      // 트레이 중앙 방향으로 힘 + 미세 랜덤 노이즈(±12%)
      const toCenterX = (-startX * 0.35 + rx * 2.4);
      const toCenterZ = (-startZ * 0.35 + rz * 2.4);
      const speedScale = (3.4 + p * 3.8) * (0.88 + Math.random() * 0.24);
      const normC = Math.hypot(toCenterX, toCenterZ) || 1;
      body.velocity.set(
        (toCenterX / normC) * speedScale + (Math.random() - 0.5) * 2.2,
        2.0 + Math.random() * 2.2,
        (toCenterZ / normC) * speedScale + (Math.random() - 0.5) * 2.2
      );

      // 충분한 3축 텀블링 스핀 (최소 각속도 보장 → 약하게 떨어뜨려 눈 맞추기 원천 차단)
      const spinSign = () => (Math.random() < 0.5 ? -1 : 1);
      body.angularVelocity.set(
        spinSign() * (10 + Math.random() * 14),
        spinSign() * (9 + Math.random() * 14),
        spinSign() * (10 + Math.random() * 14)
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
      : [0, 1, 2, 3, 4].filter(i => !heldFlags[i]);

    // 숨길 주사위 처리
    for (let i = 0; i < 5; i++) {
      const isUnheld = unheld.includes(i);
      diceMeshes[i].visible = isUnheld;
      highlightRings[i].visible = false;
    }

    cupTipAnim = 1.0;
    cupTipDir.set(-0.4, -0.9);
    audio && audio.sfxCupThrow && audio.sfxCupThrow(0.75);

    const frames = Array.isArray(payload.frames) ? payload.frames : [];
    if (frames.length >= 2) {
      playbackData = {
        frames,
        unheld,
        faces: payload.faces.slice()
      };
      playbackStartTime = performance.now();
      simMode = 'playback';
      // 재생 중 적당한 충돌 사운드 연출
      setTimeout(() => audio && audio.sfxDiceHitFelt && audio.sfxDiceHitFelt(5.5), 210);
      setTimeout(() => audio && audio.sfxDiceHitDice && audio.sfxDiceHitDice(4.2), 340);
      setTimeout(() => audio && audio.sfxDiceHitFelt && audio.sfxDiceHitFelt(3.0), 520);
    } else {
      // 키프레임이 없으면 즉시 최종 눈 정렬 연출
      currentFaces = payload.faces.slice();
      unheld.forEach(idx => {
        diceMeshes[idx].position.set((Math.random() - 0.5) * 4, 2.2, (Math.random() - 0.5) * 2.5);
        diceMeshes[idx].quaternion.copy(FACE_UP_QUAT[currentFaces[idx]] || FACE_UP_QUAT[1]);
        diceMeshes[idx].visible = true;
      });
      startAscendingAlignment(unheld, currentFaces);
    }
  }

  // -------------------------------------------------------------------------
  // 터치 / 마우스 드래그로 가죽 컵 흔들기 & 던지기 + 주사위 클릭 HOLD
  // -------------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function hitTestDice(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const visibleMeshes = diceMeshes.filter(m => m.visible);
    const hits = raycaster.intersectObjects(visibleMeshes, false);
    if (hits.length > 0) {
      return hits[0].object.userData.dieIndex;
    }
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
    if (simMode !== 'idle') return;

    // 1) 정렬된 주사위를 직접 클릭하면 HOLD 토글 우선 처리
    if (canClickDice) {
      const hitIdx = hitTestDice(e.clientX, e.clientY);
      if (hitIdx >= 0) {
        callbacks.onDieClick(hitIdx);
        return;
      }
    }

    // 2) 내 턴이고 아직 굴릴 수 있으면 가죽 컵 잡기 시작!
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

    // 컵이 손가락/마우스를 따라 생동감 있게 흔들림!
    const normX = THREE.MathUtils.clamp(totalDx / 110, -1.6, 1.6);
    const normY = THREE.MathUtils.clamp(totalDy / 110, -1.6, 1.6);
    cupTargetPos.set(
      THREE.MathUtils.clamp(cupRestPos.x + normX * 1.45, -3.5, 3.6),
      cupRestPos.y + 0.35 + Math.min(0.45, stepDist * 0.015),
      THREE.MathUtils.clamp(cupRestPos.z + normY * 1.15, -1.5, 3.8)
    );
    cupTargetRot.set(
      cupRestRot.x + normY * 0.42 + (stepY * 0.014),
      cupRestRot.y - normX * 0.25,
      cupRestRot.z - normX * 0.48 - (stepX * 0.016)
    );

    // 움직임이 감지되면 컵 속 주사위 달그락 소리 + 약한 진동!
    dragShakeAccum += stepDist;
    if (dragShakeAccum > 18) {
      const intensity = Math.min(1, stepDist / 26);
      audio && audio.sfxCupRattle && audio.sfxCupRattle(intensity);
      dragShakeAccum = 0;
    }

    emitCupPoseThrottled(normX, normY, true);

    const speed = Math.hypot(dragVelX, dragVelY);
    const ready = totalDist >= MIN_DRAG_DIST || speed >= MIN_THROW_SPEED;
    const power = Math.min(1, Math.max(totalDist / 165, speed / 1.15));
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

    // 약하게 떨어뜨리기 꼼수 방지 체크!
    if (totalDist < MIN_DRAG_DIST && speed < MIN_THROW_SPEED) {
      cupTargetPos.copy(cupRestPos);
      cupTargetRot.copy(cupRestRot);
      audio && audio.sfxWeakThrow && audio.sfxWeakThrow();
      callbacks.onWeakThrow();
      return;
    }

    // 드래그 해제 속도 또는 변위 방향을 3D 투척 벡터로 변환
    const useVel = speed > 0.28;
    const dirX = useVel ? dragVelX : totalDx;
    const dirZ = useVel ? dragVelY : totalDy;
    const power = Math.max(0.48, Math.min(1.0, Math.max(totalDist / 170, speed / 1.2)));
    launchThrow(dirX, dirZ, power);
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', (e) => finishDrag(e, false));
  renderer.domElement.addEventListener('pointercancel', (e) => finishDrag(e, true));

  // -------------------------------------------------------------------------
  // 모바일 자이로/가속도 센서 흔들기 → 손목 스냅 투척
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

    // iOS 13+ 권한 요청
    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        const res = await DeviceMotionEvent.requestPermission();
        if (res !== 'granted') {
          return { ok: false, enabled: false, reason: 'denied' };
        }
      } catch (_) {
        return { ok: false, enabled: false, reason: 'denied' };
      }
    }

    if (!gyroListener) {
      gyroListener = (ev) => {
        if (!gyroEnabled || !canThrow || simMode !== 'idle' || dragging) return;
        const now = performance.now();
        if (now < gyroCooldownUntil) return;

        const acc = ev.acceleration || ev.accelerationIncludingGravity;
        if (!acc) return;
        const ax = acc.x || 0;
        const ay = acc.y || 0;
        const az = acc.z || 0;
        // 중력 포함 센서일 경우 9.8 보정
        const rawMag = Math.hypot(ax, ay, az);
        const mag = ev.acceleration && (ev.acceleration.x !== null)
          ? rawMag
          : Math.abs(rawMag - 9.8);

        if (mag > 4.2) {
          audio && audio.unlock && audio.unlock();
          const normX = THREE.MathUtils.clamp(ax / 10, -1.3, 1.3);
          const normY = THREE.MathUtils.clamp(ay / 10, -1.3, 1.3);
          cupTargetPos.set(
            cupRestPos.x + normX * 1.1,
            cupRestPos.y + 0.3,
            cupRestPos.z + normY * 0.8
          );
          cupTargetRot.set(cupRestRot.x + normY * 0.4, cupRestRot.y, cupRestRot.z - normX * 0.5);
          audio && audio.sfxCupRattle && audio.sfxCupRattle(Math.min(1, mag / 14));
          emitCupPoseThrottled(normX, normY, true);
          gyroShakeEnergy = Math.min(30, gyroShakeEnergy + mag * 0.35);

          // 충분한 손목 스냅 충격 시 실제 투척 발동!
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
  // 메인 애니메이션 & 고정 스텝 물리 루프
  // -------------------------------------------------------------------------
  let lastLoopTime = performance.now();
  const FIXED_DT = 1 / 120;
  let physAccum = 0;

  function animate(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);

    const frameDt = Math.min(0.05, (now - lastLoopTime) / 1000);
    lastLoopTime = now;

    // 1) 물리 굴림 시뮬레이션
    if (simMode === 'rolling') {
      simElapsed += frameDt;
      physAccum += frameDt;
      let steps = 0;
      while (physAccum >= FIXED_DT && steps < 8) {
        world.step(FIXED_DT);
        physAccum -= FIXED_DT;
        steps++;
      }

      let allStill = true;
      for (const idx of activeUnheldIndices) {
        const b = diceBodies[idx];
        const m = diceMeshes[idx];
        m.position.set(b.position.x, b.position.y, b.position.z);
        m.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);

        const linSpd = b.velocity.length();
        const angSpd = b.angularVelocity.length();
        if (linSpd > 0.14 || angSpd > 0.22 || b.position.y > DIE_HALF + 0.18) {
          allStill = false;
        }
      }

      // 온라인 동기화용 키프레임 샘플링 (~45ms 간격, 소수점 2자리 경량화)
      if (simElapsed - lastFrameSampleTime >= 0.045 && recordedFrames.length < 55) {
        lastFrameSampleTime = simElapsed;
        const snap = {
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
        };
        recordedFrames.push(snap);
      }

      if (allStill && simElapsed > 0.45) {
        settleAccum += frameDt;
      } else {
        settleAccum = 0;
      }

      // 완전 정지 판정 (또는 최대 2.6초 후 강제 판독)
      if (settleAccum >= 0.22 || simElapsed >= 2.6) {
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

    // 2) 원격 궤적 재생 모드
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
        // 선형/구면 보간으로 부드럽게 재생
        let fi = 0;
        while (fi < frames.length - 2 && frames[fi + 1].t < elapsedMs) fi++;
        const f0 = frames[fi];
        const f1 = frames[fi + 1];
        const span = Math.max(1, f1.t - f0.t);
        const alpha = Math.max(0, Math.min(1, (elapsedMs - f0.t) / span));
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

    // 3) 오름차순 일렬 정렬 애니메이션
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
        syncHighlightRings();
      }
    }

    // 4) 가죽 컵 애니메이션 (투척 시 앞으로 기울였다가 부드럽게 복귀)
    if (cupTipAnim > 0) {
      cupTipAnim = Math.max(0, cupTipAnim - frameDt * 2.1);
      const tipWave = Math.sin(cupTipAnim * Math.PI);
      cupTargetPos.set(
        cupRestPos.x + cupTipDir.x * 1.15 * tipWave,
        cupRestPos.y + 0.9 * tipWave,
        cupRestPos.z + cupTipDir.y * 1.15 * tipWave
      );
      cupTargetRot.set(
        cupRestRot.x - 1.35 * tipWave,
        cupRestRot.y,
        cupRestRot.z + 0.75 * tipWave
      );
      if (cupTipAnim <= 0) {
        cupTargetPos.copy(cupRestPos);
        cupTargetRot.copy(cupRestRot);
      }
    }

    // 컵 부드러운 보간
    const lerpRate = dragging ? 0.32 : 0.16;
    cupGroup.position.lerp(cupTargetPos, lerpRate);
    cupGroup.rotation.x = THREE.MathUtils.lerp(cupGroup.rotation.x, cupTargetRot.x, lerpRate);
    cupGroup.rotation.y = THREE.MathUtils.lerp(cupGroup.rotation.y, cupTargetRot.y, lerpRate);
    cupGroup.rotation.z = THREE.MathUtils.lerp(cupGroup.rotation.z, cupTargetRot.z, lerpRate);

    // 대기 상태에서 내 턴이면 컵에 미세한 숨쉬기 부유 효과
    if (canThrow && !dragging && cupTipAnim <= 0 && simMode === 'idle') {
      cupGroup.position.y = cupRestPos.y + Math.sin(now * 0.004) * 0.08;
    }

    // 골드 하이라이트 링 펄스
    if (highlightedSet.size > 0 && simMode === 'idle') {
      const pulse = 0.94 + Math.sin(now * 0.01) * 0.08;
      highlightRings.forEach((ring, i) => {
        if (ring.visible) {
          ring.scale.set(pulse, pulse, 1);
        }
      });
    }

    renderer.render(scene, camera);
  }
  rafId = requestAnimationFrame(animate);

  function syncHighlightRings() {
    for (let i = 0; i < 5; i++) {
      const m = diceMeshes[i];
      const ring = highlightRings[i];
      if (m.visible && highlightedSet.has(i) && simMode === 'idle') {
        ring.position.set(m.position.x, 0.04, m.position.z);
        ring.visible = true;
      } else {
        ring.visible = false;
      }
    }
  }

  // 리사이즈 대응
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
    /** 현재 턴 상태·HOLD 상태·눈을 트레이에 즉시 반영 */
    syncDisplay(opts) {
      if (typeof opts.canThrow === 'boolean') canThrow = opts.canThrow;
      if (typeof opts.canClickDice === 'boolean') canClickDice = opts.canClickDice;
      if (Array.isArray(opts.held)) heldFlags = opts.held.slice(0, 5);
      if (Array.isArray(opts.faces)) currentFaces = opts.faces.slice(0, 5);

      // 컵 표시 여부: 굴릴 수 있으면 선명, 3/3 완료면 살짝 뒤로 물러남
      cupGroup.visible = opts.rollsUsed < 3 || simMode !== 'idle';

      if (simMode !== 'idle') return;

      if (!opts.rollsUsed || opts.rollsUsed === 0) {
        // 새 턴 시작(0/3): 모든 주사위가 컵 속에 들어가 있으므로 트레이는 깨끗하게 비움
        for (let i = 0; i < 5; i++) {
          diceMeshes[i].visible = false;
          highlightRings[i].visible = false;
        }
        return;
      }

      // 1/3 이상 굴린 상태: HOLD 안 된 주사위만 트레이 중앙에 오름차순 정렬 표시
      const unheldSorted = [];
      for (let i = 0; i < 5; i++) {
        if (!heldFlags[i]) unheldSorted.push({ idx: i, val: currentFaces[i] });
        else {
          diceMeshes[i].visible = false;
          highlightRings[i].visible = false;
        }
      }
      unheldSorted.sort((a, b) => a.val - b.val || a.idx - b.idx);
      const posMap = computeAlignedPositions(unheldSorted);
      unheldSorted.forEach(item => {
        const m = diceMeshes[item.idx];
        m.position.copy(posMap[item.idx]);
        m.quaternion.copy(FACE_UP_QUAT[item.val] || FACE_UP_QUAT[1]);
        m.visible = true;
      });
      syncHighlightRings();
    },

    /** 봇 또는 타임아웃 자동 투척 시 (플레이어와 동일한 순수 물리 엔진 실행!) */
    triggerPhysicsThrow(power) {
      const ang = -Math.PI * 0.65 + (Math.random() - 0.5) * 0.7;
      return launchThrow(Math.cos(ang), Math.sin(ang), power || (0.65 + Math.random() * 0.25));
    },

    /** 봇이 던지기 전에 컵을 살짝 흔드는 생동감 있는 연출 */
    playBotShakePreview(durationMs) {
      const start = performance.now();
      const dur = durationMs || 480;
      const step = () => {
        if (destroyed || simMode !== 'idle') return;
        const t = performance.now() - start;
        if (t >= dur) {
          cupTargetPos.copy(cupRestPos);
          cupTargetRot.copy(cupRestRot);
          return;
        }
        const wave = Math.sin(t * 0.045);
        cupTargetPos.set(cupRestPos.x + wave * 0.65, cupRestPos.y + 0.35, cupRestPos.z + Math.cos(t * 0.04) * 0.35);
        cupTargetRot.set(cupRestRot.x + 0.2, cupRestRot.y, cupRestRot.z - wave * 0.45);
        audio && audio.sfxCupRattle && audio.sfxCupRattle(0.55);
        requestAnimationFrame(step);
      };
      step();
    },

    /** 원격 상대방 컵 흔들기 실시간 반영 */
    setRemoteCupPose(pose) {
      if (dragging || cupTipAnim > 0 || !pose) return;
      if (!pose.shaking) {
        cupTargetPos.copy(cupRestPos);
        cupTargetRot.copy(cupRestRot);
        return;
      }
      cupTargetPos.set(
        THREE.MathUtils.clamp(cupRestPos.x + (pose.dx || 0) * 1.25, -3.4, 3.5),
        cupRestPos.y + 0.35,
        THREE.MathUtils.clamp(cupRestPos.z + (pose.dy || 0) * 1.0, -1.4, 3.6)
      );
      cupTargetRot.set(
        cupRestRot.x + (pose.dy || 0) * 0.36,
        cupRestRot.y,
        cupRestRot.z - (pose.dx || 0) * 0.44
      );
      audio && audio.sfxCupRattle && audio.sfxCupRattle(0.4);
    },

    playRemoteRoll,

    /** 점수표 칸 호버 시 해당 족보에 쓰이는 트레이 주사위 골드 테두리 강조 */
    setHighlightedIndices(indices) {
      highlightedSet = new Set(Array.isArray(indices) ? indices : []);
      syncHighlightRings();
    },

    setGyroEnabled,
    isBusy() { return simMode !== 'idle'; },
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

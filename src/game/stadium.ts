import * as T from 'three';

export const PITCH_W = 84;
export const PITCH_H = 54;
export const PITCH_HALF_W = PITCH_W / 2; // 42
export const PITCH_HALF_H = PITCH_H / 2; // 27

export const GOAL_W = 7.4;
export const GOAL_HALF_W = GOAL_W / 2; // 3.7
export const GOAL_H = 2.55;
export const GOAL_DEPTH = 2.3;

export const PENALTY_BOX_DEPTH = 13.2; // x >= 28.8 or x <= -28.8
export const PENALTY_BOX_HALF_Z = 16.0;
export const GOAL_AREA_DEPTH = 4.6;
export const GOAL_AREA_HALF_Z = 7.4;
export const PENALTY_SPOT_OFFSET = 8.8; // x = +-33.2

export interface StadiumRefs {
  group: T.Group;
  leftNet: T.Mesh;
  rightNet: T.Mesh;
  flags: T.Mesh[];
  offsideLine: T.Mesh;
  update: (time: number, netPulseLeft: number, netPulseRight: number) => void;
}

function buildPitchTexture(): T.CanvasTexture {
  const cw = 2048;
  const ch = 1344;
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  // Margin around pitch for apron
  const padX = 140;
  const padY = 120;
  const fieldW = cw - padX * 2;
  const fieldH = ch - padY * 2;
  const sx = fieldW / PITCH_W;
  const sy = fieldH / PITCH_H;

  // Base deep turf apron
  ctx.fillStyle = '#1e5f31';
  ctx.fillRect(0, 0, cw, ch);

  // Mowed vertical grass stripes across pitch + apron
  const stripes = 18;
  for (let i = 0; i < stripes; i++) {
    const x0 = padX + (i * fieldW) / stripes;
    ctx.fillStyle = i % 2 === 0 ? '#27813f' : '#217136';
    ctx.fillRect(x0, padY - 35, fieldW / stripes + 1, fieldH + 70);
  }

  // Subtle horizontal mower sheen
  for (let j = 0; j < 10; j++) {
    ctx.fillStyle = j % 2 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.018)';
    ctx.fillRect(padX - 35, padY + (j * fieldH) / 10, fieldW + 70, fieldH / 10);
  }

  // Subtle turf grain
  for (let i = 0; i < 9000; i++) {
    const gx = Math.random() * cw;
    const gy = Math.random() * ch;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,25,8,0.04)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  // Helper to convert world (x, z) -> canvas (px, py)
  const wx = (x: number) => padX + (x + PITCH_HALF_W) * sx;
  const wz = (z: number) => padY + (z + PITCH_HALF_H) * sy;

  ctx.strokeStyle = 'rgba(248, 252, 255, 0.94)';
  ctx.fillStyle = 'rgba(248, 252, 255, 0.96)';
  ctx.lineWidth = 4.6;
  ctx.lineJoin = 'round';

  // Outer touchlines & goal lines
  ctx.strokeRect(wx(-PITCH_HALF_W), wz(-PITCH_HALF_H), fieldW, fieldH);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(wx(0), wz(-PITCH_HALF_H));
  ctx.lineTo(wx(0), wz(PITCH_HALF_H));
  ctx.stroke();

  // Center circle & center spot
  ctx.beginPath();
  ctx.ellipse(wx(0), wz(0), 7.3 * sx, 7.3 * sy, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(wx(0), wz(0), 6.5, 0, Math.PI * 2);
  ctx.fill();

  // Both ends: Penalty Area, Goal Area, Penalty Spot, Penalty Arc
  for (const side of [-1, 1]) {
    const goalX = side * PITCH_HALF_W;
    const boxX = side * (PITCH_HALF_W - PENALTY_BOX_DEPTH);
    const areaX = side * (PITCH_HALF_W - GOAL_AREA_DEPTH);
    const spotX = side * (PITCH_HALF_W - PENALTY_SPOT_OFFSET);

    // Penalty box
    ctx.strokeRect(
      Math.min(wx(goalX), wx(boxX)),
      wz(-PENALTY_BOX_HALF_Z),
      PENALTY_BOX_DEPTH * sx,
      PENALTY_BOX_HALF_Z * 2 * sy
    );

    // 6-yard goal area
    ctx.strokeRect(
      Math.min(wx(goalX), wx(areaX)),
      wz(-GOAL_AREA_HALF_Z),
      GOAL_AREA_DEPTH * sx,
      GOAL_AREA_HALF_Z * 2 * sy
    );

    // Penalty spot
    ctx.beginPath();
    ctx.arc(wx(spotX), wz(0), 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Penalty D-arc outside the penalty box
    ctx.save();
    ctx.beginPath();
    if (side === -1) {
      ctx.rect(wx(boxX), 0, cw, ch);
    } else {
      ctx.rect(0, 0, wx(boxX), ch);
    }
    ctx.clip();
    ctx.beginPath();
    ctx.ellipse(wx(spotX), wz(0), 7.3 * sx, 7.3 * sy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4 Corner arcs
  const cr = 1.15 * sx;
  const corners: [number, number, number, number][] = [
    [-PITCH_HALF_W, -PITCH_HALF_H, 0, Math.PI * 0.5],
    [PITCH_HALF_W, -PITCH_HALF_H, Math.PI * 0.5, Math.PI],
    [PITCH_HALF_W, PITCH_HALF_H, Math.PI, Math.PI * 1.5],
    [-PITCH_HALF_W, PITCH_HALF_H, Math.PI * 1.5, Math.PI * 2],
  ];
  for (const [cx, cz, a0, a1] of corners) {
    ctx.beginPath();
    ctx.arc(wx(cx), wz(cz), cr, a0, a1);
    ctx.stroke();
  }

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildAdboardTexture(): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const panels = [
    { bg: '#0c1c38', fg: '#75c5f0', text: '★ ★ ★  ARGENTINA  •  SELECCIÓN OFICIAL' },
    { bg: '#102a6b', fg: '#f8fafc', text: 'MUNDIAL 2026  •  PARTIDO OFICIAL 3D' },
    { bg: '#152e75', fg: '#fbbf24', text: '★ ★  FRANCIA  •  LES BLEUS' },
    { bg: '#0f172a', fg: '#38bdf8', text: 'REGLAS FIFA  •  MOTOR C++ & GLB 3D' },
  ];

  const pw = canvas.width / panels.length;
  panels.forEach((p, i) => {
    ctx.fillStyle = p.bg;
    ctx.fillRect(i * pw, 0, pw, canvas.height);
    ctx.fillStyle = '#e11d48';
    ctx.fillRect(i * pw, 0, 8, canvas.height);
    ctx.fillStyle = p.fg;
    ctx.font = '900 38px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, i * pw + pw / 2, canvas.height / 2 + 2);
  });

  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = T.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function buildCrowdTexture(): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#141e30';
  ctx.fillRect(0, 0, 512, 256);

  const palette = [
    '#74c3f0',
    '#f8fafc',
    '#74c3f0',
    '#153b8a',
    '#dc2626',
    '#f8fafc',
    '#fbbf24',
    '#1e293b',
  ];
  for (let y = 6; y < 252; y += 8) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, y + 5, 512, 2);
    for (let x = 4; x < 508; x += 6) {
      const col = palette[Math.floor(Math.random() * palette.length)];
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x + (Math.random() - 0.5) * 2, y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new T.CanvasTexture(canvas);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(8, 2);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function createGoal(side: -1 | 1): { group: T.Group; net: T.Mesh } {
  const g = new T.Group();
  const postMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.25,
    metalness: 0.35,
  });
  const frameMat = new T.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.45,
    metalness: 0.4,
  });

  const postR = 0.085;
  const gx = side * PITCH_HALF_W;
  const backX = side * (PITCH_HALF_W + GOAL_DEPTH);

  // Two vertical front goalposts
  for (const sz of [-1, 1]) {
    const post = new T.Mesh(new T.CylinderGeometry(postR, postR, GOAL_H, 14), postMat);
    post.position.set(gx, GOAL_H / 2, sz * GOAL_HALF_W);
    post.castShadow = true;
    g.add(post);

    // Back bottom & back support stanchions
    const backPost = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, GOAL_H, 10), frameMat);
    backPost.position.set(backX, GOAL_H / 2, sz * GOAL_HALF_W);
    g.add(backPost);

    const topBar = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, GOAL_DEPTH, 8), frameMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.set(gx + (side * GOAL_DEPTH) / 2, GOAL_H, sz * GOAL_HALF_W);
    g.add(topBar);

    const botBar = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, GOAL_DEPTH, 8), frameMat);
    botBar.rotation.z = Math.PI / 2;
    botBar.position.set(gx + (side * GOAL_DEPTH) / 2, 0.05, sz * GOAL_HALF_W);
    g.add(botBar);
  }

  // Front crossbar
  const crossbar = new T.Mesh(
    new T.CylinderGeometry(postR, postR, GOAL_W + postR * 2, 14),
    postMat
  );
  crossbar.rotation.x = Math.PI / 2;
  crossbar.position.set(gx, GOAL_H, 0);
  crossbar.castShadow = true;
  g.add(crossbar);

  const backCross = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, GOAL_W, 8), frameMat);
  backCross.rotation.x = Math.PI / 2;
  backCross.position.set(backX, 0.05, 0);
  g.add(backCross);

  // Net box (open only on the pitch-facing side)
  const netCanvas = document.createElement('canvas');
  netCanvas.width = 128;
  netCanvas.height = 128;
  const nctx = netCanvas.getContext('2d')!;
  nctx.strokeStyle = 'rgba(245, 250, 255, 0.72)';
  nctx.lineWidth = 3;
  for (let i = 0; i <= 128; i += 16) {
    nctx.beginPath();
    nctx.moveTo(i, 0);
    nctx.lineTo(i, 128);
    nctx.stroke();
    nctx.beginPath();
    nctx.moveTo(0, i);
    nctx.lineTo(128, i);
    nctx.stroke();
  }
  const netTex = new T.CanvasTexture(netCanvas);
  netTex.wrapS = T.RepeatWrapping;
  netTex.wrapT = T.RepeatWrapping;
  netTex.repeat.set(8, 5);

  const netMat = new T.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.78,
    side: T.DoubleSide,
    depthWrite: false,
  });
  const invisMat = new T.MeshBasicMaterial({ visible: false });

  // BoxGeometry face order: +x (0), -x (1), +y (2), -y (3), +z (4), -z (5)
  const openFace = side === -1 ? 0 : 1;
  const mats = [0, 1, 2, 3, 4, 5].map((idx) =>
    idx === openFace || idx === 3 ? invisMat : netMat
  );
  const netGeo = new T.BoxGeometry(GOAL_DEPTH, GOAL_H, GOAL_W, 4, 4, 8);
  const net = new T.Mesh(netGeo, mats);
  net.position.set(gx + (side * GOAL_DEPTH) / 2, GOAL_H / 2, 0);
  g.add(net);

  return { group: g, net };
}

export function createStadium(): StadiumRefs {
  const group = new T.Group();

  // 1. Pitch plane (includes outer apron matching padX/padY ratio)
  const totalW = PITCH_W * (2048 / (2048 - 280));
  const totalH = PITCH_H * (1344 / (1344 - 240));
  const pitchMat = new T.MeshStandardMaterial({
    map: buildPitchTexture(),
    roughness: 0.88,
    metalness: 0.02,
  });
  const pitch = new T.Mesh(new T.PlaneGeometry(totalW, totalH), pitchMat);
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  group.add(pitch);

  // Outer stadium dark concrete track surround
  const surround = new T.Mesh(
    new T.RingGeometry(52, 95, 64),
    new T.MeshStandardMaterial({ color: 0x162235, roughness: 0.92 })
  );
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = -0.02;
  group.add(surround);

  // 2. Goals
  const leftGoal = createGoal(-1);
  const rightGoal = createGoal(1);
  group.add(leftGoal.group, rightGoal.group);

  // 3. Corner flags
  const flags: T.Mesh[] = [];
  const poleMat = new T.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pole = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 1.45, 8), poleMat);
      pole.position.set(sx * PITCH_HALF_W, 0.725, sz * PITCH_HALF_H);
      group.add(pole);

      const flagMat = new T.MeshStandardMaterial({
        color: sx === -1 ? 0x6fc4f1 : 0xe11d48,
        side: T.DoubleSide,
        roughness: 0.6,
      });
      const flag = new T.Mesh(new T.PlaneGeometry(0.48, 0.34, 4, 2), flagMat);
      flag.position.set(sx * PITCH_HALF_W + 0.24, 1.26, sz * PITCH_HALF_H);
      group.add(flag);
      flags.push(flag);
    }
  }

  // 4. Perimeter LED Adboards
  const adTex = buildAdboardTexture();
  const adMat = new T.MeshStandardMaterial({
    map: adTex,
    emissive: 0xffffff,
    emissiveMap: adTex,
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });

  const northBoard = new T.Mesh(new T.BoxGeometry(PITCH_W + 8, 1.05, 0.25), adMat);
  northBoard.position.set(0, 0.52, -PITCH_HALF_H - 3.6);
  group.add(northBoard);

  const southBoard = new T.Mesh(new T.BoxGeometry(PITCH_W + 8, 1.05, 0.25), adMat);
  southBoard.position.set(0, 0.52, PITCH_HALF_H + 3.6);
  group.add(southBoard);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const sideSeg = new T.Mesh(new T.BoxGeometry(0.25, 1.05, 22), adMat);
      sideSeg.position.set(sx * (PITCH_HALF_W + 4.4), 0.52, sz * 16.5);
      group.add(sideSeg);
    }
  }

  // 5. Stadium Grandstands & Floodlights
  const crowdMat = new T.MeshStandardMaterial({
    map: buildCrowdTexture(),
    roughness: 0.85,
  });
  const wallMat = new T.MeshStandardMaterial({ color: 0x0f1c33, roughness: 0.7 });
  const roofMat = new T.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.3,
  });

  // North, East, West full grandstands (South kept low so broadcast camera has unobstructed view)
  const northStand = new T.Mesh(new T.PlaneGeometry(106, 17), crowdMat);
  northStand.position.set(0, 7.2, -PITCH_HALF_H - 11.5);
  northStand.rotation.x = 0.48;
  group.add(northStand);

  const northRoof = new T.Mesh(new T.BoxGeometry(110, 0.8, 11), roofMat);
  northRoof.position.set(0, 15.2, -PITCH_HALF_H - 13);
  northRoof.rotation.x = 0.08;
  group.add(northRoof);

  for (const sx of [-1, 1]) {
    const endStand = new T.Mesh(new T.PlaneGeometry(72, 16), crowdMat);
    endStand.position.set(sx * (PITCH_HALF_W + 13.5), 6.8, 0);
    endStand.rotation.y = -sx * (Math.PI / 2);
    endStand.rotation.order = 'YXZ';
    endStand.rotation.x = 0.48;
    group.add(endStand);

    const lowWall = new T.Mesh(new T.BoxGeometry(0.8, 2.2, 74), wallMat);
    lowWall.position.set(sx * (PITCH_HALF_W + 6.5), 1.1, 0);
    group.add(lowWall);
  }

  // 4 Floodlight Stanchions at stadium corners
  const towerMat = new T.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 });
  const bulbMat = new T.MeshBasicMaterial({ color: 0xfffbeb });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tx = sx * (PITCH_HALF_W + 14);
      const tz = sz * (PITCH_HALF_H + 12);
      const pylon = new T.Mesh(new T.CylinderGeometry(0.45, 0.8, 28, 8), towerMat);
      pylon.position.set(tx, 14, tz);
      group.add(pylon);

      const head = new T.Mesh(new T.BoxGeometry(5.2, 2.8, 0.9), bulbMat);
      head.position.set(tx - sx * 0.8, 27.5, tz - sz * 0.8);
      head.lookAt(0, 0, 0);
      group.add(head);
    }
  }

  // 6. VAR / Offside Line indicator on grass
  const offsideLine = new T.Mesh(
    new T.PlaneGeometry(0.28, PITCH_H),
    new T.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    })
  );
  offsideLine.rotation.x = -Math.PI / 2;
  offsideLine.position.y = 0.03;
  offsideLine.visible = false;
  group.add(offsideLine);

  const update = (time: number, netPulseLeft: number, netPulseRight: number) => {
    flags.forEach((f, idx) => {
      f.rotation.y = Math.sin(time * 5.2 + idx) * 0.22;
    });
    leftGoal.net.scale.set(
      1 + netPulseLeft * 0.14,
      1 + netPulseLeft * 0.04,
      1 + netPulseLeft * 0.06
    );
    rightGoal.net.scale.set(
      1 + netPulseRight * 0.14,
      1 + netPulseRight * 0.04,
      1 + netPulseRight * 0.06
    );
  };

  return {
    group,
    leftNet: leftGoal.net,
    rightNet: rightGoal.net,
    flags,
    offsideLine,
    update,
  };
}

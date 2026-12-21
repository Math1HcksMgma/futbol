import * as T from 'three';
import { ANIMATION_NAMES } from '../data/squadsData.js';

const rad = Math.PI / 180;
const WHITE = 0xf8faff;
const ARG_BLUE = 0x6fc4f1;
const ARG_NAVY = 0x10203a;
const FRA_BLUE = 0x143884;
const FRA_DARK = 0x0d255c;
const FRA_RED = 0xd62436;
const BLACK = 0x0c101b;
const GOLD = 0xf7bf4c;

const SEGMENTS = {
  A: [0, 3.6, 3.6, 1.05],
  B: [1.3, 1.8, 1.05, 4.3],
  C: [1.3, -1.8, 1.05, 4.3],
  D: [0, -3.6, 3.6, 1.05],
  E: [-1.3, -1.8, 1.05, 4.3],
  F: [-1.3, 1.8, 1.05, 4.3],
  G: [0, 0, 3.5, 1.02],
};

const DIGIT_MAP = {
  '0': ['A', 'B', 'C', 'D', 'E', 'F'],
  '2': ['A', 'B', 'G', 'E', 'D'],
  '3': ['A', 'B', 'G', 'C', 'D'],
  '4': ['F', 'G', 'B', 'C'],
  '5': ['A', 'F', 'G', 'C', 'D'],
  '6': ['A', 'F', 'E', 'D', 'C', 'G'],
  '7': ['A', 'B', 'C'],
  '8': ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
  '9': ['A', 'B', 'C', 'D', 'F', 'G'],
};

function darken(hex, factor = 0.78) {
  const c = new T.Color(hex);
  c.multiplyScalar(factor);
  return c.getHex();
}

export function createMundialBall(subdivisions = 24) {
  const pos = [];
  const colors = [];
  const sphere = new T.IcosahedronGeometry(11, subdivisions);
  const a = sphere.attributes.position.array;

  function pushVertex(v, col) {
    pos.push(v[0] / 100, v[1] / 100, v[2] / 100);
    const c = new T.Color(col);
    colors.push(c.r, c.g, c.b);
  }

  for (let i = 0; i < a.length; i += 9) {
    const [x, y, z] = a.slice(i, i + 3);
    const u = Math.atan2(x, z) + 2 * Math.sin(y / 9);
    const v = ((u * 3) / Math.PI + 9) % 1;
    const l = Math.abs(y) / 11;
    const edge = Math.abs(v - 0.5);
    const col = [0xe72432, 0x1863d8, 0x05ae79][Math.floor((u * 3) / Math.PI + 9) % 3];
    let c = edge < 0.25 * (1 - l) + 0.08 ? col : WHITE;
    if (edge < 0.04 || (edge > 0.29 - 0.18 * l && edge < 0.36 - 0.18 * l) || l > 0.94) {
      c = ARG_NAVY;
    }
    if (edge > 0.477 || Math.abs(l - 0.66) < 0.012) c = 0x98a5b4;
    if (edge < 0.21 && Math.sin(55 * v + 2 * y) > 0.65) c = WHITE;
    pushVertex(a.slice(i, i + 3), c);
    pushVertex(a.slice(i + 3, i + 6), c);
    pushVertex(a.slice(i + 6, i + 9), c);
  }

  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const normals = g.attributes.position.clone();
  for (let i = 0; i < normals.count; i++) {
    const v = new T.Vector3().fromBufferAttribute(normals, i).normalize();
    normals.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('normal', normals);

  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.06,
  });
  const ball = new T.Mesh(g, mat);
  ball.name = 'Balon';
  ball.castShadow = true;
  ball.receiveShadow = true;
  return ball;
}

export function createPlayerRig(spec, detail = 'match') {
  const hi = detail === 'high';
  const ringSeg = hi ? 16 : 10;
  const torsoSeg = hi ? 48 : 24;
  const headSeg = hi ? 20 : 12;
  const ovalSub = hi ? 1 : 0;

  let pos = [];
  let colors = [];
  let indices = [];
  let weights = [];
  let bones = [];
  let B = null;

  const skin = spec.skin ?? 0xd48c65;
  const lip = darken(skin, 0.72);
  const noseShade = darken(skin, 0.92);
  const hair = spec.hairColor ?? 0x2b1c18;
  const beard = spec.beardColor ?? hair;
  const kit = spec.kit ?? 'arg';

  // Kit palette
  const isArg = kit === 'arg';
  const isFra = kit === 'fra';
  const isArgGk = kit === 'arg_gk';
  const isFraGk = kit === 'fra_gk';
  const isRef = kit === 'ref';

  const shortsCol = isFra
    ? WHITE
    : isArgGk
      ? 0x0c5e34
      : isFraGk
        ? 0xd96b0c
        : isRef
          ? BLACK
          : ARG_NAVY;
  const shortsTrim = isFra
    ? FRA_BLUE
    : isArg
      ? ARG_BLUE
      : isArgGk
        ? 0x4ade80
        : isFraGk
          ? BLACK
          : 0xfde047;
  const sockCol = isFra
    ? FRA_RED
    : isArgGk
      ? 0x12874a
      : isFraGk
        ? 0xea7612
        : isRef
          ? BLACK
          : ARG_NAVY;
  const sockBand = isFra
    ? WHITE
    : isArg
      ? ARG_BLUE
      : isArgGk
        ? WHITE
        : isFraGk
          ? BLACK
          : 0xfde047;
  const numCol = isFra
    ? GOLD
    : isArgGk
      ? WHITE
      : isFraGk
        ? BLACK
        : BLACK;
  const shortsNumCol = isFra ? FRA_BLUE : WHITE;
  const collarCol = isFra ? FRA_DARK : BLACK;
  const sleeveBase = isArg
    ? WHITE
    : isFra
      ? FRA_BLUE
      : isArgGk
        ? 0x129a56
        : isFraGk
          ? 0xf58216
          : 0xfacc15;
  const forearmCol =
    spec.sleeves === 'long'
      ? isArg
        ? WHITE
        : sleeveBase
      : skin;

  function bone(name, parent, x, y, z = 0) {
    const b = new T.Bone();
    b.name = name;
    b.position.set(x, y, z);
    if (parent) parent.add(b);
    bones.push(b);
    B = b;
    b.updateWorldMatrix(true, false);
    return b;
  }

  function vertex(v, col) {
    const p = new T.Vector3(v[0], v[1], v[2]);
    if (B) p.applyMatrix4(B.matrixWorld);
    pos.push(p.x / 100, p.y / 100, p.z / 100);
    const c = new T.Color(col);
    colors.push(c.r, c.g, c.b);
    indices.push(bones.indexOf(B), 0, 0, 0);
    weights.push(1, 0, 0, 0);
  }

  function tri(a, b, c, col) {
    vertex(a, col);
    vertex(b, col);
    vertex(c, col);
  }

  function geo(g, col, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed();
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      vertex([a[i], a[i + 1], a[i + 2]], col);
    }
    g.dispose();
  }

  const oval = (c, x, y, z, w, h, d, n = ovalSub, rx = 0, ry = 0, rz = 0) =>
    geo(new T.DodecahedronGeometry(1, n).scale(w, h, d), c, x, y, z, rx, ry, rz);
  const box = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) =>
    geo(new T.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz);

  function rings(rows, col, n = ringSeg) {
    let last;
    for (const [j, [y, w, d, z = 0, x = 0]] of rows.entries()) {
      const row = Array.from({ length: n }, (_, i) => [
        x + w * Math.sin((i * 2 * Math.PI) / n),
        y,
        z + d * Math.cos((i * 2 * Math.PI) / n),
      ]);
      if (last) {
        for (let i = 0; i < n; i++) {
          const k = (i + 1) % n;
          const c = typeof col === 'function' ? col(i, j, n) : col;
          tri(last[i], last[k], row[i], c);
          tri(row[i], last[k], row[k], c);
        }
      }
      last = row;
    }
  }

  function drawNumber(num, cx, cy, z, flip, scale, col, depth = 0.45) {
    if (!num || num <= 0) return;
    const str = String(num);
    const spacing = 4.9;
    const start = -((str.length - 1) * spacing) / 2;
    for (let idx = 0; idx < str.length; idx++) {
      const ch = str[idx];
      const ox = cx + (start + idx * spacing) * scale * flip;
      if (ch === '1') {
        box(col, ox, cy, z, 1.25 * scale, 8.2 * scale, depth);
        box(col, ox - 0.75 * scale * flip, cy + 3.1 * scale, z, 1.5 * scale, 1.05 * scale, depth);
      } else {
        const segs = DIGIT_MAP[ch] || DIGIT_MAP['0'];
        for (const key of segs) {
          const [sx, sy, sw, sh] = SEGMENTS[key];
          box(
            col,
            ox + sx * scale * flip,
            cy + sy * scale,
            z,
            sw * scale,
            sh * scale,
            depth
          );
        }
      }
    }
  }

  // 1. HIPS & TORSO
  const hips = bone('Cadera', null, 0, 94);
  oval(shortsCol, 0, 0, 0, 17, 11, 11);

  const chest = bone('Torso', hips, 0, 2);
  rings(
    [
      [-4, 0, 0],
      [-4, 18.5, 12],
      [-2, 18, 12],
      [2, 18.8, 12.5],
      [6, 17.6, 11.6],
      [13, 17, 11],
      [23, 18.5, 12],
      [32, 21, 13.7, 1],
      [40, 22, 13.5, 1],
      [46, 22, 11],
      [50, 17, 9],
      [53, 8, 7],
      [53, 0, 0],
    ],
    (i, j, n) => {
      if (isArg) {
        const half = n / 2;
        const d = Math.abs((((i + 0.5) * (24 / half)) % 24) - 12);
        return d < 2 || (d >= 5 && d < 8) || d >= 10 ? ARG_BLUE : WHITE;
      }
      if (isFra) {
        return j === 7 || j === 9 ? FRA_DARK : FRA_BLUE;
      }
      if (isArgGk) {
        return j >= 6 && j <= 9 && i % 2 === 0 ? 0x0c733f : 0x129a56;
      }
      if (isFraGk) {
        return j >= 6 && j <= 9 && i % 2 === 0 ? 0xd96b0c : 0xf58216;
      }
      return j >= 10 ? BLACK : 0xfacc15;
    },
    torsoSeg
  );

  // Collar & Neck
  rings(
    [
      [50.6, 10, 9],
      [52, 9, 8],
      [53.5, 8, 7],
      [53.6, 6, 6],
    ],
    collarCol,
    Math.max(12, torsoSeg / 2)
  );
  if (isFra) {
    box(FRA_RED, 0, 51.2, 8.9, 3.4, 0.8, 0.6);
    box(WHITE, 0, 52.0, 8.5, 3.4, 0.7, 0.6);
  }
  rings(
    [
      [52, 7, 6],
      [58, 6, 6, 1],
      [64, 7, 7, 1],
    ],
    skin,
    ringSeg
  );

  // Jersey Numbers (Chest + Back)
  if (!isRef) {
    drawNumber(spec.number, 0, 31.5, 14.55, 1, 0.96, numCol, 0.45);
    drawNumber(spec.number, 0, 30.0, -13.1, -1, 1.82, numCol, 0.5);
  } else {
    // Referee pocket + yellow/red card peek
    box(BLACK, 8.5, 39, 13.4, 5.2, 6.0, 0.5, 0, 0.25);
    box(0xef4444, 8.5, 42.6, 13.45, 3.4, 2.2, 0.4, 0, 0.25);
  }

  // Shoulder stripes & Crests
  if (isArg || isArgGk) {
    for (const h of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        box(BLACK, h * 15, 50, 1 + k * 1.55, 15, 0.65, 0.85, 0, 0, -h * 0.32);
      }
    }
    // Adidas logo + 3 Golden Stars + AFA Crest
    for (let i = 0; i < 3; i++) {
      box(isArgGk ? WHITE : BLACK, -9.5 + i * 1.2, 40 + i * 0.43, 13.2 + i * 0.42, 0.95, 1.7 + i, 1, 0, -0.4, 0.54);
      oval(GOLD, 8 + i * 1.6, 45.2 + (i === 1 ? 0.75 : 0), 11.9 - i * 0.44, 0.68, 0.68, 0.6, 0);
    }
    box(GOLD, 9.6, 40.6, 13.15, 4.9, 5.3, 0.5, 0, 0.45);
    box(WHITE, 9.75, 40.8, 13.52, 3.8, 4, 0.25, 0, 0.45);
    box(ARG_BLUE, 9.8, 40.7, 13.65, 1.2, 3.4, 0.3, 0, 0.45);
  } else if (isFra || isFraGk) {
    // Swoosh + 2 Stars + FFF Crest
    box(GOLD, -9.2, 40.6, 13.3, 4.2, 1.1, 0.6, 0, -0.35, 0.25);
    for (let i = 0; i < 2; i++) {
      oval(GOLD, 8.7 + i * 2.1, 45.3, 11.8 - i * 0.45, 0.7, 0.7, 0.6, 0);
    }
    box(GOLD, 9.6, 40.6, 13.15, 4.8, 5.4, 0.5, 0, 0.45);
    box(FRA_DARK, 9.75, 40.8, 13.52, 3.8, 4.1, 0.25, 0, 0.45);
    oval(GOLD, 9.8, 40.9, 13.7, 1.2, 1.8, 0.3, 0);
  }

  // 2. HEAD, FACE, BEARD & HAIR
  bone('Cabeza', chest, 0, 57, 2);
  rings(
    [
      [-0.5, 3, 4, 4],
      [1, 5.6, 6.6, 2.8],
      [5, 7.4, 8, 1.4],
      [10, 8.6, 9, 0.5],
      [13, 8.2, 8.9, 0.4],
      [18, 8.4, 9],
      [22, 6.6, 7],
      [24, 1, 2],
    ],
    skin,
    headSeg
  );

  // Beard styles
  const bs = spec.beardStyle ?? 'none';
  if (bs === 'messi' || bs === 'full') {
    rings(
      [
        [-1, 1, 2, 6],
        [0, 4.5, 5.5, 4],
        [2.6, 6.5, 7.5, 2.4],
        [5.6, 7.9, 8.7, 1.1],
        [7.2, 8.1, 8.4, 1],
      ],
      (_, j) => (j === 2 ? darken(beard, 0.85) : beard),
      headSeg
    );
    for (const h of [-1, 1]) {
      oval(beard, h * 2, 6.05, 9.94, 2.4, 0.68, 0.62, 0, 0, h * 0.22, -h * 0.3);
      oval(beard, h * 7, 8, 4.3, 0.9, 3.8, 1.05, 0, 0, 0, -h * 0.25);
    }
  } else if (bs === 'light') {
    const lightBeard = darken(beard, 1.05);
    rings(
      [
        [0.1, 4.2, 5.2, 3.9],
        [2.6, 6.2, 7.2, 2.3],
        [5.1, 7.6, 8.4, 1.1],
      ],
      lightBeard,
      headSeg
    );
    for (const h of [-1, 1]) {
      oval(lightBeard, h * 1.9, 6.0, 9.85, 2.1, 0.52, 0.5, 0, 0, h * 0.2, -h * 0.25);
    }
  } else if (bs === 'goatee') {
    oval(beard, 0, 1.8, 8.4, 2.8, 2.2, 1.8, 0);
    for (const h of [-1, 1]) {
      oval(beard, h * 1.9, 6.05, 9.9, 2.2, 0.58, 0.55, 0, 0, h * 0.2, -h * 0.28);
    }
  }

  // Mouth, Nose, Eyes, Ears, Brows
  oval(skin, 0, 7, 9, 4.9, 2.8, 1.1);
  oval(lip, 0, 4.97, 10, 2.5, 0.5, 0.34);
  for (const h of [-1, 1]) {
    oval(skin, h * 8.35, 10, 0.5, 1.45, 2.54, 1.48);
    oval(WHITE, h * 3.48, 11.92, 8.58, 1.68, 0.68, 0.49, 0, 0, h * 0.37);
    oval(0x22150f, h * 3.25, 11.94, 9.03, 0.66, 0.7, 0.28, 0);
    oval(hair, h * 3.6, 13.42, 8.58, 2.74, 0.62, 0.65, 0, 0, h * 0.34, h * 0.14);
  }
  oval(skin, 0, 10, 9.45, 1.24, 3.26, 1.5);
  oval(noseShade, 0, 8.42, 10, 1.9, 1, 1.45);

  // Hair styles
  const hs = spec.hairStyle ?? 'short';
  if (hs === 'buzz') {
    oval(hair, 0, 16.5, -1.2, 8.75, 8.4, 8.9);
    oval(hair, 0, 20.5, 0.3, 8.4, 4.6, 9.0);
  } else if (hs === 'fade') {
    oval(darken(hair, 0.85), 0, 15.8, -2.5, 8.5, 7.5, 7.8);
    oval(hair, 0, 21.6, 0.8, 7.9, 4.8, 9.4);
    for (let i = -2; i <= 2; i++) {
      oval(hair, i * 2.4, 22.4, 4.6, 2.3, 2.5, 4.4, 0, -0.15);
    }
  } else if (hs === 'tupe') {
    oval(hair, 0, 16, -3.5, 8.9, 8.8, 7.2);
    oval(hair, 0, 21.8, 0.8, 8.8, 5.8, 9.8);
    oval(lighten(hair, 1.12), 0, 23.6, 5.6, 6.8, 3.6, 4.8, 0, -0.35);
    for (const h of [-1, 1]) oval(hair, h * 7.7, 15.8, -0.8, 1.35, 5.5, 6.2);
  } else if (hs === 'wavy') {
    oval(hair, 0, 15.5, -3.5, 9.5, 9.6, 8.0);
    oval(hair, 0, 21.2, 0.2, 9.8, 5.8, 10.2);
    for (const h of [-1, 1]) {
      oval(hair, h * 8.4, 14.8, -0.5, 2.1, 6.8, 7.2);
      oval(lighten(hair, 1.1), h * 4.5, 20.5, 5.4, 3.6, 2.8, 4.5, 0, -0.2, h * 0.3);
    }
  } else if (hs === 'curly') {
    oval(hair, 0, 16.5, -2.8, 9.2, 9.2, 8.2);
    for (let ix = -2; ix <= 2; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        oval(hair, ix * 3.1, 22.2 - Math.abs(ix) * 0.7, iz * 3.2 + 0.5, 3.1, 3.2, 3.2, 0);
      }
    }
  } else if (hs === 'dreads' || hs === 'longDreads') {
    oval(hair, 0, 17, -2.5, 9.1, 9.0, 8.4);
    oval(hair, 0, 21.8, 0.4, 9.2, 5.2, 9.6);
    const count = hs === 'longDreads' ? 12 : 8;
    for (let i = 0; i < count; i++) {
      const ang = ((i / count) * 1.35 - 0.675) * Math.PI + Math.PI;
      const rx = Math.sin(ang) * 8.2;
      const rz = Math.cos(ang) * 8.2 - 1.2;
      const len = hs === 'longDreads' ? 9.5 : 4.8;
      oval(hair, rx, hs === 'longDreads' ? 11.5 : 15.5, rz, 1.55, len, 1.65, 0, 0.22);
      if (hs === 'longDreads') {
        oval(0x6b442a, rx * 1.04, 4.2, rz - 1.2, 1.25, 2.4, 1.3, 0, 0.25);
      }
    }
  } else if (hs === 'messi') {
    for (const h of [-1, 1]) {
      oval(hair, h * 7.76, 16, -0.8, 1.43, 5.8, 6.6);
      oval(hair, h * 8, 14, 3.6, 0.77, 2.6, 1);
    }
    oval(hair, 0, 16, -4, 9, 9, 7);
    oval(hair, 0, 21, 0, 9.5, 5.9, 10);
    for (let i = 0; i < 10; i++) {
      oval(
        [hair, 0x38251c, 0x442e22, 0x32211a][i % 4],
        -7 + i * 1.53,
        20 + 3 * Math.sin(i * 0.36),
        5,
        2.55,
        3.45,
        5.9,
        ovalSub,
        -0.18,
        0.25,
        -0.65
      );
    }
  } else {
    // 'short'
    for (const h of [-1, 1]) oval(hair, h * 7.6, 16, -0.8, 1.35, 5.4, 6.2);
    oval(hair, 0, 16, -3.6, 8.9, 8.8, 7.2);
    oval(hair, 0, 21.0, 0.4, 9.1, 5.3, 9.6);
    for (let i = -2; i <= 2; i++) {
      oval(hair, i * 2.5, 20.8, 5.2, 2.4, 2.5, 4.2, 0, -0.18);
    }
  }

  // 3. ARMS, HANDS/GLOVES, LEGS & BOOTS
  for (let j = 0; j < 2; j++) {
    const h = j ? 1 : -1;
    bone('Brazo' + j, chest, h * 21, 42);
    oval(sleeveBase, 0, -1, 0, 7.4, 7.7, 8);
    rings(
      [
        [-33, 5, 5],
        [-24, 5.7, 5.8],
        [-21, 6.4, 6.4],
        [-20, 7.3, 7.5],
        [-18, 7.4, 7.6],
        [-8, 7.8, 8],
        [0, 7, 7],
        [4, 5, 6],
      ],
      (_, k) => {
        if (k <= 2 && spec.sleeves !== 'long') return skin;
        if (k === 4) return isFra ? GOLD : BLACK;
        return sleeveBase;
      },
      ringSeg
    );

    // Captain armband on left arm (j === 1)
    if (j && spec.captain) {
      rings(
        [
          [-17, 7.6, 7.8],
          [-16, 7.7, 7.9],
          [-10, 8, 8.2],
          [-9, 8, 8.2],
        ],
        (_, k) => (k === 2 ? GOLD : isFra ? WHITE : BLACK),
        ringSeg
      );
    }

    bone('Codo' + j, B, 0, -30);
    oval(forearmCol, 0, 0, 0, 5.3, 5.3, 5.3);
    rings(
      [
        [-26, 3.5, 3.8],
        [-22, 4.1, 4.6],
        [-9, 5.3, 5.6],
        [0, 5, 5],
      ],
      forearmCol,
      ringSeg
    );

    bone('Mano' + j, B, 0, -25);
    if (spec.gloves) {
      const gloveCol = WHITE;
      const strapCol = isArgGk ? 0x16a34a : 0xf97316;
      box(strapCol, 0, -0.5, 0, 7.2, 3.2, 7.6);
      oval(gloveCol, 0, -4.5, 0, 4.4, 6.8, 5.2);
      for (let i = 0; i < 4; i++) {
        oval(gloveCol, -h, -8.8 + i * 0.2, -2.8 + i * 1.85, 2.6, 3.5, 1.5);
      }
      oval(gloveCol, -h * 2.5, -5.2, 3.4, 2.6, 4.2, 2.0, 0, -0.5);
    } else {
      oval(skin, 0, -4, 0, 3.28, 6, 4);
      for (let i = 0; i < 4; i++) {
        oval(skin, -h, -8 + i * 0.23, -2.6 + i * 1.74, 2.2, 3, 1.14);
      }
      oval(skin, -h * 2.3, -5, 3, 2.2, 3.8, 1.65, 0, -0.5);
    }

    // Thigh & Shorts
    bone('Muslo' + j, hips, h * 9, 0);
    rings(
      [
        [-45, 5, 6],
        [-42, 6.9, 7],
        [-34, 7.6, 8.6],
        [-20, 9.2, 10],
        [-6, 9, 10],
      ],
      skin,
      ringSeg
    );
    rings(
      [
        [-30, 8, 8],
        [-29.5, 10, 10.5],
        [-28, 10, 10.8],
        [-23, 9.7, 11],
        [-12, 10, 11.7],
        [-6, 10, 11.5],
        [2, 8.9, 10],
        [5, 6, 6],
      ],
      (i, k, n) => {
        const sideIdx = Math.round((j ? 0.25 : 0.75) * n);
        if (Math.abs(i - sideIdx) <= 0 && k < 6) return shortsTrim;
        return shortsCol;
      },
      ringSeg
    );

    if (!isRef) {
      if (!j) {
        oval(GOLD, -2, -21, 10.7, 2.4, 2.9, 0.5, 0);
      } else {
        drawNumber(spec.number, 1.0, -21, 11.15, 1, 0.55, shortsNumCol, 0.35);
      }
    }

    // Knee, Calf & Socks
    bone('Rodilla' + j, B, 0, -43);
    oval(skin, 0, 0, 0.6, 6.86, 7, 7);
    rings(
      [
        [-13, 5, 6],
        [-5, 6, 6],
        [0, 6.6, 7],
      ],
      skin,
      ringSeg
    );
    rings(
      [
        [-44, 4, 4],
        [-39, 4.4, 4.7],
        [-28, 4.8, 5.4, -1],
        [-19, 6.5, 7, -1.4],
        [-10, 6.2, 6.5],
        [-8, 6.6, 6.6],
        [-6, 6.4, 6.4],
      ],
      (_, k) => (k === 5 ? sockBand : sockCol),
      ringSeg
    );

    // Foot & Boots
    const bootMain = spec.boots ?? 0x182943;
    const bootStripe = bootMain === 0xf8fafc ? FRA_BLUE : WHITE;
    bone('Pie' + j, B, 0, -43);
    oval(BLACK, 0, -2, 4, 5.35, 5.8, 11);
    oval(bootMain, 0, -3, 10, 5.7, 4.55, 10.6);
    oval(BLACK, 0, -6, 6.6, 5.8, 2, 14);
    for (let k = 0; k < 3; k++) {
      box(bootStripe, h * 5, -3, 4 + k * 2, 0.84, 5, 1, 0.6);
    }
  }

  for (const b of bones) b.position.multiplyScalar(0.01);

  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4));
  g.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  g.computeVertexNormals();

  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.76,
    side: T.DoubleSide,
  });

  const player = new T.SkinnedMesh(g, mat);
  player.name = `${spec.team}_${spec.number}_${spec.name.replace(/\s+/g, '')}`;
  player.castShadow = true;
  player.receiveShadow = false;
  player.frustumCulled = false;
  player.add(hips);
  player.updateMatrixWorld(true);
  player.bind(new T.Skeleton(bones));

  const root = new T.Group();
  root.name = player.name + '_Root';
  const s = spec.height ?? 1.0;
  root.scale.set(0.98 + (s - 1) * 0.45, s, 0.98 + (s - 1) * 0.45);
  root.add(player);

  const boneMap = {};
  for (const b of bones) boneMap[b.name] = b;

  return { root, mesh: player, bones, boneMap };
}

function lighten(hex, factor = 1.15) {
  const c = new T.Color(hex);
  c.r = Math.min(1, c.r * factor);
  c.g = Math.min(1, c.g * factor);
  c.b = Math.min(1, c.b * factor);
  return c.getHex();
}

const _euler = new T.Euler(0, 0, 0, 'YXZ');
const _q = new T.Quaternion();

export function applyPoseFrame(boneMap, frame, blend = 1.0, lockRootXZ = true) {
  const [x, y, z, turn, lean, twist, roll] = frame;
  const cadera = boneMap.Cadera;
  if (cadera) {
    const tx = lockRootXZ ? 0 : x / 100;
    const ty = y / 100;
    const tz = lockRootXZ ? 0 : z / 100;
    if (blend >= 0.999) {
      cadera.position.set(tx, ty, tz);
    } else {
      cadera.position.x += (tx - cadera.position.x) * blend;
      cadera.position.y += (ty - cadera.position.y) * blend;
      cadera.position.z += (tz - cadera.position.z) * blend;
    }
    setRot(cadera, 0, lockRootXZ ? turn * 0.35 : turn, 0, blend);
  }
  setRot(boneMap.Torso, lean, twist, roll, blend);
  setRot(boneMap.Cabeza, -lean * 0.7, -twist * 0.83, -roll * 0.7, blend);

  for (let j = 0; j < 2; j++) {
    const off = 11 + j * 8;
    const hip = frame[off];
    const knee = frame[off + 1];
    const side = frame[off + 2];
    const arm = frame[off + 3];
    const spread = frame[off + 4];
    const elbow = frame[off + 5];
    const foot = frame[off + 6];
    const toe = frame[off + 7];
    const h = j ? 1 : -1;
    setRot(boneMap['Muslo' + j], hip, 0, side + h * 3, blend);
    setRot(boneMap['Rodilla' + j], knee, 0, 0, blend);
    setRot(boneMap['Pie' + j], foot, toe + h * 6, 0, blend);
    setRot(boneMap['Brazo' + j], arm, -h * 10, h * spread, blend);
    setRot(boneMap['Codo' + j], elbow, 0, -h * 6, blend);
  }
}

function setRot(bone, rx, ry, rz, blend) {
  if (!bone) return;
  _euler.set(rx * rad, ry * rad, rz * rad, 'YXZ');
  _q.setFromEuler(_euler);
  if (blend >= 0.999) {
    bone.quaternion.copy(_q);
  } else {
    bone.quaternion.slerp(_q, blend);
  }
}

export function buildAnimationClips(poses, framesPerClip = 61, includeBall = false) {
  const durations = [1.4, 0.76, 1.15, 0.95, 2.2, 1.1, 0.95, 1.05, 1.1];
  return ANIMATION_NAMES.map((name, i) => {
    const duration = durations[i] || 1.45;
    const tracks = {};
    const times = [];
    for (let k = 0; k < framesPerClip; k++) {
      const row = poses[i * framesPerClip + k];
      const [x, y, z, turn, lean, twist, roll, bx, by, bz, spin, ...r] = row;
      times.push((duration * k) / (framesPerClip - 1));
      const add = (n, ...a) => (tracks[n] ??= []).push(...a);
      const rot = (n, rx, ry = 0, rz = 0) => {
        _euler.set(rx * rad, ry * rad, rz * rad, 'YXZ');
        add(n + '.quaternion', ..._q.setFromEuler(_euler).toArray());
      };
      add('Cadera.position', x / 100, y / 100, z / 100);
      rot('Cadera', 0, turn, 0);
      rot('Torso', lean, twist, roll);
      rot('Cabeza', -lean * 0.7, -twist * 0.83, -roll * 0.7);
      if (includeBall) {
        add('Balon.position', bx / 100, by / 100, bz / 100);
        rot('Balon', spin, 0, -bx * 4);
      }
      for (const j of [0, 1]) {
        const [hip, knee, side, arm, spread, elbow, foot, toe] = r.slice(j * 8);
        const h = j ? 1 : -1;
        rot('Muslo' + j, hip, 0, side + h * 3);
        rot('Rodilla' + j, knee);
        rot('Pie' + j, foot, toe + h * 6);
        rot('Brazo' + j, arm, -h * 10, h * spread);
        rot('Codo' + j, elbow, 0, -h * 6);
      }
    }
    return new T.AnimationClip(
      name,
      duration,
      Object.entries(tracks).map(([key, v]) =>
        key.endsWith('position')
          ? new T.VectorKeyframeTrack(key, times, v)
          : new T.QuaternionKeyframeTrack(key, times, v)
      )
    );
  });
}

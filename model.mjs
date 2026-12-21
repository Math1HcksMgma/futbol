import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ARGENTINA_SQUAD, FRANCE_SQUAD, ANIMATION_NAMES } from './src/data/squadsData.js';
import {
  createMundialBall,
  createPlayerRig,
  applyPoseFrame,
  buildAnimationClips,
} from './src/models/characterFactory.js';

globalThis.FileReader = class {
  readAsArrayBuffer(b) {
    b.arrayBuffer().then((x) => {
      this.result = x;
      this.onloadend();
    });
  }
};

const saveGlb = async (obj, name, animations = []) => {
  const buf = await new GLTFExporter().parseAsync(obj, { binary: true, animations });
  fs.writeFileSync(`public/${name}.glb`, Buffer.from(buf));
};

// 1. Compile C++17 motion generator & capture poses
execFileSync('g++', ['-std=c++17', '-O2', 'public/motion.cpp', '-o', '/tmp/motion']);
const raw = execFileSync('/tmp/motion').toString().trim().split('\n');
const poses = raw.map((line) => line.trim().split(/\s+/).map(Number));

// 2. Write compact Base64 Float32Array pose data (chunked lines) for instant Rollup/Vite build
const flatF32 = new Float32Array(poses.flat());
const b64 = Buffer.from(flatF32.buffer).toString('base64').match(/.{1,96}/g).join(' ');
const tsContent = `// Generado automáticamente desde public/motion.cpp (g++ -std=c++17)
export const FRAMES_PER_CLIP = 61;
export const FLOATS_PER_FRAME = 27;
export const TOTAL_CLIPS = ${ANIMATION_NAMES.length};
const RAW = "${b64}".replace(/ /g, "");
const bin = atob(RAW);
const bytes = new Uint8Array(bin.length);
for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
export const CPP_POSES = new Float32Array(bytes.buffer);
`;
fs.mkdirSync('src/data', { recursive: true });
fs.writeFileSync('src/data/cppPoses.ts', tsContent);

// 3. Export Mundial-2026.glb
const ballHigh = createMundialBall(28);
await saveGlb(ballHigh, 'Mundial-2026');

// 4. Export Messi-10.glb (High detail + all 29 C++ animations)
const messiSpec = ARGENTINA_SQUAD.find((p) => p.number === 10);
const messiRig = createPlayerRig(messiSpec, 'high');
const messiScene = new T.Scene();
const messiBall = createMundialBall(20);
messiBall.position.set(0.24, 0.11, 0.66);
messiScene.add(messiRig.mesh, messiBall);
const allClips = buildAnimationClips(poses, 61, true);
await saveGlb(messiScene, 'Messi-10', allClips);

// 5. Export full 11-player Selección Argentina & Selección de Francia GLBs
const rad = Math.PI / 180;
const euler = new T.Euler(0, 0, 0, 'YXZ');
const quat = new T.Quaternion();

function buildSquadSceneAndClips(squad, teamTag) {
  const scene = new T.Scene();
  scene.name = `Seleccion_${teamTag}`;
  const ball = createMundialBall(16);
  ball.position.set(0, 0.11, 1.3);
  scene.add(ball);

  const prefixes = [];
  squad.forEach((spec, idx) => {
    const rig = createPlayerRig(spec, 'match');
    const prefix = `${spec.team}${spec.number}_`;
    prefixes.push(prefix);
    for (const b of rig.bones) {
      b.name = prefix + b.name;
    }
    // Position in 4-3-3 showcase formation (meters)
    const fx = spec.formation[1] * 11.5;
    const fz = spec.formation[0] * 14.0 + 5.5;
    rig.root.position.set(fx, 0, fz);
    applyPoseFrame(
      Object.fromEntries(rig.bones.map((b) => [b.name.replace(prefix, ''), b])),
      poses[idx % 2 === 0 ? 0 : 12],
      1.0,
      true
    );
    scene.add(rig.root);
  });

  // Embed core 6 actions + representative dribbles across all 11 rigged skeletons
  const exportedClipIndices = [0, 1, 2, 3, 4, 5, 9, 13, 15, 19];
  const durations = { 0: 1.4, 1: 0.76, 2: 1.15, 3: 0.95, 4: 2.2, 5: 1.1 };
  const squadClips = exportedClipIndices.map((clipIdx) => {
    const dur = durations[clipIdx] || 1.45;
    const times = [];
    for (let k = 0; k < 61; k += 2) {
      times.push((dur * k) / 60);
    }
    const allTracks = [];
    for (const prefix of prefixes) {
      const tracks = {};
      const add = (n, ...a) => (tracks[n] ??= []).push(...a);
      const rot = (n, rx, ry = 0, rz = 0) => {
        euler.set(rx * rad, ry * rad, rz * rad, 'YXZ');
        add(prefix + n + '.quaternion', ...quat.setFromEuler(euler).toArray());
      };
      for (let k = 0; k < 61; k += 2) {
        const [x, y, z, turn, lean, twist, roll, , , , , ...r] = poses[clipIdx * 61 + k];
        add(prefix + 'Cadera.position', x / 100, y / 100, z / 100);
        rot('Cadera', 0, turn, 0);
        rot('Torso', lean, twist, roll);
        rot('Cabeza', -lean * 0.7, -twist * 0.83, -roll * 0.7);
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
      for (const [key, vals] of Object.entries(tracks)) {
        allTracks.push(
          key.endsWith('position')
            ? new T.VectorKeyframeTrack(key, times, vals)
            : new T.QuaternionKeyframeTrack(key, times, vals)
        );
      }
    }
    return new T.AnimationClip(ANIMATION_NAMES[clipIdx], dur, allTracks);
  });

  return { scene, squadClips };
}

const argPack = buildSquadSceneAndClips(ARGENTINA_SQUAD, 'Argentina');
await saveGlb(argPack.scene, 'Argentina-XI', argPack.squadClips);

const fraPack = buildSquadSceneAndClips(FRANCE_SQUAD, 'Francia');
await saveGlb(fraPack.scene, 'Francia-XI', fraPack.squadClips);

console.log('Generated Mundial-2026.glb, Messi-10.glb, Argentina-XI.glb, Francia-XI.glb, and src/data/cppPoses.ts');

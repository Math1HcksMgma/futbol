import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  ARGENTINA_SQUAD,
  FRANCE_SQUAD,
  ANIMATION_NAMES,
  PlayerSpec,
  TeamId,
} from '../data/squads';
import { CPP_POSES, FRAMES_PER_CLIP, FLOATS_PER_FRAME } from '../data/cppPoses';
import {
  createMundialBall,
  createPlayerRig,
  applyPoseFrame,
  buildAnimationClips,
  RigInstance,
} from '../models/characterFactory.js';
import {
  createStadium,
  PITCH_HALF_W,
  PITCH_HALF_H,
  GOAL_HALF_W,
  GOAL_H,
  GOAL_DEPTH,
  PENALTY_BOX_DEPTH,
  PENALTY_BOX_HALF_Z,
  GOAL_AREA_DEPTH,
  PENALTY_SPOT_OFFSET,
} from './stadium';
import { sound } from './sound';

export type MatchPhase =
  | 'PREMATCH'
  | 'KICKOFF'
  | 'LIVE'
  | 'GOAL'
  | 'THROW_IN'
  | 'CORNER_KICK'
  | 'GOAL_KICK'
  | 'FREE_KICK'
  | 'PENALTY'
  | 'HALFTIME'
  | 'SHOOTOUT'
  | 'FULLTIME';

export type BannerIcon = 'ball' | 'flag' | 'card-yellow' | 'card-red' | 'glove' | 'whistle' | 'trophy';

export interface MatchBanner {
  title: string;
  subtitle: string;
  accent: 'arg' | 'fra' | 'gold' | 'red';
  icon: BannerIcon;
}

export interface MatchEventLog {
  minute: number;
  team: TeamId;
  type: 'goal' | 'yellow' | 'red';
  player: string;
}

export interface RadarDot {
  x: number; // -1..1
  z: number; // -1..1
  team: TeamId | 'REF';
  active: boolean;
  gk: boolean;
  sentOff?: boolean;
}

export interface HudSnapshot {
  phase: MatchPhase;
  userTeam: TeamId;
  scoreArg: number;
  scoreFra: number;
  penArg: number;
  penFra: number;
  penRound: number;
  penUserTurn: boolean;
  clockMinutes: number;
  clockSeconds: number;
  addedMinutes: number;
  half: 1 | 2;
  paused: boolean;
  activePlayerName: string;
  activePlayerNumber: number;
  activePlayerRole: string;
  activeTeam: TeamId;
  stamina: number;
  shotPower: number;
  currentDribbleIndex: number;
  currentDribbleName: string;
  skillToast: string;
  banner: MatchBanner | null;
  redCardsArg: number;
  redCardsFra: number;
  possessionArg: number;
  shotsArg: number;
  shotsFra: number;
  foulsArg: number;
  foulsFra: number;
  cornersArg: number;
  cornersFra: number;
  events: MatchEventLog[];
  radarPlayers: RadarDot[];
  radarBall: { x: number; z: number };
}

interface SimPlayer {
  index: number;
  spec: PlayerSpec;
  team: TeamId;
  rig: RigInstance;
  shadow: T.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  stamina: number;
  animIndex: number;
  animTime: number;
  actionLock: number;
  evadeTimer: number;
  stunTimer: number;
  yellowCards: number;
  sentOff: boolean;
}

function getPoseSlice(clipIdx: number, normTime: number): Float32Array {
  const f = Math.min(
    FRAMES_PER_CLIP - 1,
    Math.max(0, Math.round(normTime * (FRAMES_PER_CLIP - 1)))
  );
  const start = (clipIdx * FRAMES_PER_CLIP + f) * FLOATS_PER_FRAME;
  return CPP_POSES.subarray(start, start + FLOATS_PER_FRAME);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function shortestAngle(from: number, to: number) {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function createMatchEngine(
  container: HTMLDivElement,
  onHud: (snap: HudSnapshot) => void
) {
  // 1. Scene, Renderer & Camera
  const scene = new T.Scene();
  scene.background = new T.Color(0x0b1526);
  scene.fog = new T.Fog(0x0b1526, 78, 155);

  const camera = new T.PerspectiveCamera(36, 16 / 9, 0.25, 220);
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  container.appendChild(renderer.domElement);

  // Lighting
  scene.add(new T.HemisphereLight(0xeef6ff, 0x1d4d28, 1.35));
  const sun = new T.DirectionalLight(0xfff9eb, 2.05);
  sun.position.set(18, 44, 28);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -50;
  sun.shadow.camera.right = 50;
  sun.shadow.camera.top = 34;
  sun.shadow.camera.bottom = -34;
  sun.shadow.camera.near = 8;
  sun.shadow.camera.far = 110;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const fillLight = new T.DirectionalLight(0xcbe2ff, 0.75);
  fillLight.position.set(-28, 24, -22);
  scene.add(fillLight);

  // Stadium
  const stadium = createStadium();
  scene.add(stadium.group);

  // Soft blob shadow texture for crisp grounding
  const shCanvas = document.createElement('canvas');
  shCanvas.width = shCanvas.height = 64;
  const sctx = shCanvas.getContext('2d')!;
  const sgrad = sctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  sgrad.addColorStop(0, 'rgba(5, 18, 8, 0.55)');
  sgrad.addColorStop(1, 'rgba(5, 18, 8, 0)');
  sctx.fillStyle = sgrad;
  sctx.fillRect(0, 0, 64, 64);
  const shadowTex = new T.CanvasTexture(shCanvas);

  const makeShadow = (radius: number) => {
    const m = new T.Mesh(
      new T.PlaneGeometry(radius * 2, radius * 2),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.018;
    scene.add(m);
    return m;
  };

  // World Cup 2026 Ball (scaled slightly for crisp broadcast visibility, FIFA style)
  const BALL_R = 0.16;
  const ballMesh = createMundialBall(20);
  ballMesh.scale.setScalar(1.45);
  scene.add(ballMesh);
  const ballShadow = makeShadow(0.44);

  // Active player indicator ring & pass target ring (FIFA style)
  const activeRingGeo = new T.RingGeometry(0.56, 0.72, 32);
  const activeRingMat = new T.MeshBasicMaterial({
    color: 0x38bdf8,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const activeRing = new T.Mesh(activeRingGeo, activeRingMat);
  activeRing.rotation.x = -Math.PI / 2;
  activeRing.position.y = 0.026;
  scene.add(activeRing);

  const aimArrow = new T.Mesh(
    new T.ConeGeometry(0.18, 0.36, 3),
    new T.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9, depthWrite: false })
  );
  aimArrow.rotation.x = Math.PI / 2;
  aimArrow.position.y = 0.03;
  scene.add(aimArrow);

  const targetRing = new T.Mesh(
    new T.RingGeometry(0.48, 0.58, 24),
    new T.MeshBasicMaterial({
      color: 0xffffff,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  targetRing.rotation.x = -Math.PI / 2;
  targetRing.position.y = 0.024;
  targetRing.visible = false;
  scene.add(targetRing);

  // 2. Build all 22 rigged players (Argentina XI + Francia XI) + 3D Referee
  const players: SimPlayer[] = [];
  const buildTeam = (squad: PlayerSpec[], team: TeamId) => {
    squad.forEach((spec) => {
      const rig = createPlayerRig(spec, 'match');
      scene.add(rig.root);
      const shadow = makeShadow(0.62);
      players.push({
        index: players.length,
        spec,
        team,
        rig,
        shadow,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vz: 0,
        yaw: team === 'ARG' ? Math.PI / 2 : -Math.PI / 2,
        stamina: 1,
        animIndex: 0,
        animTime: Math.random(),
        actionLock: 0,
        evadeTimer: 0,
        stunTimer: 0,
        yellowCards: 0,
        sentOff: false,
      });
    });
  };

  buildTeam(ARGENTINA_SQUAD, 'ARG');
  buildTeam(FRANCE_SQUAD, 'FRA');

  // 3D Referee
  const refRig = createPlayerRig(
    {
      id: 'ref-1',
      team: 'REF',
      number: 0,
      name: 'Árbitro',
      kit: 'ref',
      gloves: false,
      captain: false,
      height: 1.0,
      skin: 0xd5926b,
      hairStyle: 'short',
      hairColor: 0x1e1612,
      beardStyle: 'none',
      sleeves: 'short',
      boots: 0x0f172a,
    },
    'match'
  );
  scene.add(refRig.root);
  const refShadow = makeShadow(0.58);
  const refState = { x: 0, z: -6, yaw: 0, animIndex: 0, animTime: 0 };

  // 3. Match & Ball Simulation State
  let userTeam: TeamId = 'ARG';
  let phase: MatchPhase = 'PREMATCH';
  let paused = false;
  let half: 1 | 2 = 1;
  let matchSeconds = 0; // 0..5400 (90 mins * 60)
  let addedMinutes = 2;
  let phaseTimer = 0;

  let scoreArg = 0;
  let scoreFra = 0;
  let shotsArg = 0;
  let shotsFra = 0;
  let foulsArg = 0;
  let foulsFra = 0;
  let cornersArg = 0;
  let cornersFra = 0;
  let possTicksArg = 1;
  let possTicksFra = 1;
  const events: MatchEventLog[] = [];

  // Penalty Shootout state (if tied at 90')
  let penArg = 0;
  let penFra = 0;
  let penRound = 1;
  let penTurnTeam: TeamId = 'ARG';
  let penSubStep = 0; // 0 = first team in round, 1 = second team in round

  // Set piece context
  let restartTeam: TeamId = 'ARG';
  let setPieceTaker: SimPlayer | null = null;
  let setPieceSpot = { x: 0, z: 0 };
  let isIndirectFreeKick = false;

  // Ball physics
  const ball = {
    x: 0,
    y: 0.11,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spinY: 0,
    carrier: null as SimPlayer | null,
    lastTouchTeam: 'ARG' as TeamId,
    lastTouchPlayer: null as SimPlayer | null,
    pickupCooldown: 0,
  };

  // Offside tracking
  let offsideSet = new Set<number>();
  let offsideLineX = 0;
  let offsideShowTimer = 0;

  // Controls & UI state
  let activeIdx = 8; // #10 L. Messi default
  let selectedDribbleOffset = 0; // 0..19 -> anim 9..28
  let shotCharging = false;
  let shotCharge = 0;
  let skillToast = '';
  let skillToastTimer = 0;
  let banner: MatchBanner | null = null;
  let bannerTimer = 0;
  let netPulseLeft = 0;
  let netPulseRight = 0;
  let aiDecisionTimer = 0;
  let celebrator: SimPlayer | null = null;

  const keys = new Set<string>();
  const virtualInput = { x: 0, y: 0, sprint: false };

  function attackDir(team: TeamId): 1 | -1 {
    const firstHalfDir = team === 'ARG' ? 1 : -1;
    return half === 1 ? firstHalfDir : ((-firstHalfDir) as 1 | -1);
  }

  function defendGoalX(team: TeamId): number {
    return -attackDir(team) * PITCH_HALF_W;
  }

  function opponentOf(team: TeamId): TeamId {
    return team === 'ARG' ? 'FRA' : 'ARG';
  }

  function teamPlayers(team: TeamId, includeSentOff = false) {
    return players.filter((p) => p.team === team && (includeSentOff || !p.sentOff));
  }

  function getGoalkeeper(team: TeamId): SimPlayer {
    return players.find((p) => p.team === team && p.spec.role === 'POR' && !p.sentOff) || teamPlayers(team)[0];
  }

  function showBanner(
    title: string,
    subtitle: string,
    accent: MatchBanner['accent'],
    duration = 2.6,
    icon: BannerIcon = 'whistle'
  ) {
    banner = { title, subtitle, accent, icon };
    bannerTimer = duration;
  }

  function currentMinute() {
    return Math.max(1, Math.min(90 + addedMinutes, Math.floor(matchSeconds / 60) + 1));
  }

  function homeTargetPosition(p: SimPlayer, kickOffMode = false): { x: number; z: number } {
    const dir = attackDir(p.team);
    const [fx, fz] = p.spec.formation; // fx in [-0.93..-0.08], fz in [-0.62..0.62]
    if (kickOffMode) {
      return {
        x: fx * PITCH_HALF_W * dir,
        z: fz * PITCH_HALF_H * dir,
      };
    }
    // Dynamic tactical shift with ball
    const ballNormX = ball.x / PITCH_HALF_W; // -1..1
    if (p.spec.role === 'POR') {
      const gkBase = -0.94 * PITCH_HALF_W * dir;
      const push = clamp(ballNormX * dir, -0.2, 0.5) * 4.2 * dir;
      return {
        x: gkBase + push,
        z: clamp(ball.z * 0.22, -GOAL_HALF_W * 0.85, GOAL_HALF_W * 0.85),
      };
    }

    // Outfield players shift forward when attacking and compact when defending
    const hasPossession = ball.lastTouchTeam === p.team;
    const baseLine = (fx + 0.52) * 34 * dir; // centered around midfield
    const ballFollow = ball.x * 0.54 + (hasPossession ? 7.5 * dir : -4.5 * dir);
    const rawX = clamp(baseLine + ballFollow, -PITCH_HALF_W + 4.5, PITCH_HALF_W - 4.0);
    const rawZ = clamp(fz * (PITCH_HALF_H - 3.5) * dir + ball.z * 0.22, -PITCH_HALF_H + 2.2, PITCH_HALF_H - 2.2);
    return { x: rawX, z: rawZ };
  }

  function selectBestUserPlayer(preferNearBall = true) {
    const candidates = teamPlayers(userTeam).filter((p) => p.spec.role !== 'POR');
    if (!candidates.length) return;
    if (ball.carrier && ball.carrier.team === userTeam) {
      activeIdx = ball.carrier.index;
      return;
    }
    if (!preferNearBall) return;
    let best = candidates[0];
    let bestDist = Infinity;
    for (const p of candidates) {
      const d = Math.hypot(p.x - ball.x, p.z - ball.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    activeIdx = best.index;
  }

  function setupKickoff(kickingTeam: TeamId) {
    phase = 'KICKOFF';
    restartTeam = kickingTeam;
    phaseTimer = 0;
    shotCharging = false;
    shotCharge = 0;
    offsideSet.clear();
    ball.carrier = null;
    ball.x = 0;
    ball.y = 0.11;
    ball.z = 0;
    ball.vx = ball.vy = ball.vz = 0;
    ball.lastTouchTeam = kickingTeam;

    for (const p of players) {
      if (p.sentOff) {
        p.x = 0;
        p.z = PITCH_HALF_H + 6;
        p.rig.root.visible = false;
        p.shadow.visible = false;
        continue;
      }
      p.rig.root.visible = true;
      p.shadow.visible = true;
      const pos = homeTargetPosition(p, true);
      p.x = pos.x;
      p.z = pos.z;
      p.vx = 0;
      p.vz = 0;
      p.yaw = attackDir(p.team) === 1 ? Math.PI / 2 : -Math.PI / 2;
      p.animIndex = 0;
      p.actionLock = 0;
    }

    // Place striker at center spot with ball, #10 nearby to receive
    const teamList = teamPlayers(kickingTeam).filter((p) => p.spec.role !== 'POR');
    const taker = teamList.find((p) => p.spec.role === 'DC') || teamList[teamList.length - 1];
    const partner = teamList.find((p) => p.spec.number === 10 && p !== taker) || teamList[0];

    if (taker) {
      const dir = attackDir(kickingTeam);
      taker.x = -0.45 * dir;
      taker.z = 0.15;
      taker.yaw = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      setPieceTaker = taker;
      ball.carrier = taker;
    }
    if (partner) {
      const dir = attackDir(kickingTeam);
      partner.x = -1.2 * dir;
      partner.z = 3.6;
    }

    if (kickingTeam === userTeam && taker) {
      activeIdx = taker.index;
    } else {
      selectBestUserPlayer(true);
    }
  }

  // Place players immediately for pre-match stadium showcase
  setupKickoff('ARG');
  phase = 'PREMATCH';

  function recordOffsideSnapshot(passer: SimPlayer) {
    offsideSet.clear();
    const dir = attackDir(passer.team);
    const opps = teamPlayers(opponentOf(passer.team));
    if (opps.length < 2) return;
    const sorted = [...opps].sort((a, b) => b.x * dir - a.x * dir);
    const secondLast = sorted[1];
    const lineProj = secondLast.x * dir;
    offsideLineX = secondLast.x;

    const ballProj = ball.x * dir;
    for (const mate of teamPlayers(passer.team)) {
      if (mate === passer) continue;
      const mProj = mate.x * dir;
      if (mProj > 0.4 && mProj > ballProj + 0.45 && mProj > lineProj + 0.42) {
        offsideSet.add(mate.index);
      }
    }
  }

  function releaseBall(
    kicker: SimPlayer,
    vx: number,
    vy: number,
    vz: number,
    anim: number,
    checkOffside: boolean
  ) {
    if (checkOffside && phase === 'LIVE') {
      recordOffsideSnapshot(kicker);
    } else {
      offsideSet.clear();
    }
    ball.carrier = null;
    ball.lastTouchTeam = kicker.team;
    ball.lastTouchPlayer = kicker;
    ball.pickupCooldown = 0.24;
    ball.vx = vx;
    ball.vy = vy;
    ball.vz = vz;
    ball.spinY = (Math.random() - 0.5) * 8;
    kicker.animIndex = anim;
    kicker.animTime = 0.22;
    kicker.actionLock = 0.36;
    sound.kick(clamp(Math.hypot(vx, vy, vz) / 28, 0.25, 1));
    if (phase !== 'LIVE' && phase !== 'SHOOTOUT') {
      phase = 'LIVE';
      setPieceTaker = null;
      isIndirectFreeKick = false;
    }
  }

  function findBestTeammateForPass(passer: SimPlayer, dirX: number, dirZ: number, longPass = false): SimPlayer | null {
    const mates = teamPlayers(passer.team).filter((m) => m !== passer);
    if (!mates.length) return null;
    const hasAim = Math.hypot(dirX, dirZ) > 0.15;
    const ax = hasAim ? dirX / Math.hypot(dirX, dirZ) : Math.sin(passer.yaw);
    const az = hasAim ? dirZ / Math.hypot(dirX, dirZ) : Math.cos(passer.yaw);

    let best: SimPlayer | null = null;
    let bestScore = -Infinity;
    for (const m of mates) {
      const dx = m.x - passer.x;
      const dz = m.z - passer.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.5 || dist > (longPass ? 46 : 34)) continue;
      const dot = (dx * ax + dz * az) / dist;
      if (hasAim && dot < -0.15) continue;
      const idealDist = longPass ? 22 : 12;
      const distScore = -Math.abs(dist - idealDist) * 0.045;
      const forwardBonus = (dx * attackDir(passer.team)) * 0.015;
      const score = dot * 2.1 + distScore + forwardBonus;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best || mates[0];
  }

  function executePass(passer: SimPlayer, aimX: number, aimZ: number, lob = false) {
    const target = findBestTeammateForPass(passer, aimX, aimZ, lob);
    const fromThrowIn = phase === 'THROW_IN';
    let tx = passer.x + (Math.hypot(aimX, aimZ) > 0.1 ? aimX * 14 : Math.sin(passer.yaw) * 14);
    let tz = passer.z + (Math.hypot(aimX, aimZ) > 0.1 ? aimZ * 14 : Math.cos(passer.yaw) * 14);

    if (target) {
      // Lead the pass slightly ahead of moving teammate
      tx = target.x + target.vx * 0.36 + (lob ? attackDir(passer.team) * 2.6 : 0);
      tz = target.z + target.vz * 0.36;
      if (passer.team === userTeam && target.spec.role !== 'POR') {
        activeIdx = target.index;
      }
    }

    const dx = tx - ball.x;
    const dz = tz - ball.z;
    const dist = Math.max(2, Math.hypot(dx, dz));
    passer.yaw = Math.atan2(dx, dz);

    if (fromThrowIn) {
      const spd = clamp(9 + dist * 0.48, 10, 20);
      ball.y = 1.72 * passer.spec.height;
      releaseBall(passer, (dx / dist) * spd, 3.6 + dist * 0.08, (dz / dist) * spd, 8, false);
      return;
    }

    const checkOff = phase === 'LIVE';
    if (lob) {
      const spd = clamp(12 + dist * 0.45, 13, 25);
      const vy = clamp(5.8 + dist * 0.18, 6.2, 11.5);
      releaseBall(passer, (dx / dist) * spd, vy, (dz / dist) * spd, 3, checkOff);
    } else {
      const spd = clamp(14 + dist * 0.58, 15, 27);
      releaseBall(passer, (dx / dist) * spd, 0.45, (dz / dist) * spd, 3, checkOff);
    }
  }

  function executeShot(shooter: SimPlayer, power01: number, aimX: number, aimZ: number) {
    if (isIndirectFreeKick && phase === 'FREE_KICK') {
      // Indirect free kick (offside): convert into driven pass into box
      executePass(shooter, aimX, aimZ, true);
      return;
    }

    const dir = attackDir(shooter.team);
    const goalX = dir * PITCH_HALF_W;
    // Aim along Z inside goal mouth based on directional input
    let targetZ = clamp(aimZ * (GOAL_HALF_W * 0.92), -GOAL_HALF_W * 0.95, GOAL_HALF_W * 0.95);
    if (Math.abs(aimZ) < 0.08) {
      // Slight corner preference for skilled finishers
      const gk = getGoalkeeper(opponentOf(shooter.team));
      targetZ = (gk.z > 0 ? -1 : 1) * GOAL_HALF_W * (0.58 + Math.random() * 0.24);
    }

    // Accuracy dispersion (higher shot stat = tighter corner placement)
    const accuracy = shooter.spec.stats.shot / 100;
    const spread = (1 - accuracy) * 2.2;
    targetZ += (Math.random() - 0.5) * spread;

    const dx = goalX - ball.x;
    const dz = targetZ - ball.z;
    const dist = Math.max(3, Math.hypot(dx, dz));
    shooter.yaw = Math.atan2(dx, dz);

    const p = clamp(power01, 0.22, 1.0);
    const shotSpeed = 22 + p * 14 + accuracy * 4;
    // Overcharging > 0.94 can lift over crossbar just like FIFA!
    const heightFactor = p > 0.94 ? 1.28 : 0.35 + p * 0.68;
    const flightTime = dist / shotSpeed;
    const desiredY = GOAL_H * heightFactor;
    const vy = (desiredY - ball.y + 0.5 * 17.5 * flightTime * flightTime * 0.58) / Math.max(0.22, flightTime);

    const isHeaderOrVolley = ball.y > 0.65;
    if (shooter.team === 'ARG') shotsArg++;
    else shotsFra++;

    const wasPenalty = phase === 'PENALTY' || phase === 'SHOOTOUT';
    releaseBall(
      shooter,
      (dx / dist) * shotSpeed,
      clamp(vy, 1.4, 13.5),
      (dz / dist) * shotSpeed,
      isHeaderOrVolley ? 2 : 5,
      false
    );

    if (wasPenalty) {
      triggerGoalkeeperPenaltyDive(opponentOf(shooter.team), targetZ);
    }
  }

  function triggerGoalkeeperPenaltyDive(gkTeam: TeamId, shotTargetZ: number, forcedDir?: -1 | 0 | 1) {
    const gk = getGoalkeeper(gkTeam);
    const diveSign =
      forcedDir !== undefined
        ? forcedDir
        : Math.random() < 0.45
          ? (Math.sign(shotTargetZ) as -1 | 0 | 1)
          : ([-1, 0, 1][Math.floor(Math.random() * 3)] as -1 | 0 | 1);

    if (diveSign !== 0) {
      gk.vz = diveSign * 8.6;
      gk.animIndex = 7;
      gk.animTime = 0.08;
      gk.actionLock = 0.85;
    }
  }

  function performDribbleSkill(p: SimPlayer, customIndex?: number) {
    if (p.actionLock > 0.1) return;
    const clipIdx = customIndex ?? (9 + (selectedDribbleOffset % 20));
    selectedDribbleOffset = (selectedDribbleOffset + 1) % 20;

    p.animIndex = clipIdx;
    p.animTime = 0;
    p.actionLock = 0.58;
    p.evadeTimer = 0.82;

    const skillName = ANIMATION_NAMES[clipIdx];
    skillToast = `REGATE: ${skillName.toUpperCase()}`;
    skillToastTimer = 1.6;

    // Physical burst & ball flick for Sombrero / Arcoíris / Elástica
    const burst = 2.8 + (p.spec.stats.dribble / 100) * 1.8;
    p.vx += Math.sin(p.yaw) * burst;
    p.vz += Math.cos(p.yaw) * burst;
    sound.kick(0.32);

    if (clipIdx === 9 || clipIdx === 10) {
      // Sombrero / Arcoíris: loft ball up and forward over defender!
      ball.carrier = null;
      ball.lastTouchTeam = p.team;
      ball.lastTouchPlayer = p;
      ball.pickupCooldown = 0.35;
      ball.y = 0.35;
      ball.vx = Math.sin(p.yaw) * 7.8;
      ball.vy = 6.9;
      ball.vz = Math.cos(p.yaw) * 7.8;
    }
  }

  function commitFoul(offender: SimPlayer, victim: SimPlayer, slide: boolean) {
    sound.whistle('double');
    if (offender.team === 'ARG') foulsArg++;
    else foulsFra++;

    offender.vx = offender.vz = 0;
    victim.stunTimer = 0.8;
    ball.carrier = null;
    ball.vx = ball.vz = ball.vy = 0;

    // Referee card decision
    const dir = attackDir(victim.team);
    const inBox =
      victim.x * dir >= PITCH_HALF_W - PENALTY_BOX_DEPTH &&
      Math.abs(victim.z) <= PENALTY_BOX_HALF_Z;

    let cardLabel = '';
    let cardIcon: BannerIcon = 'whistle';
    const cardRoll = Math.random() + (slide ? 0.32 : 0) + (inBox ? 0.18 : 0);
    if (cardRoll > 1.18) {
      offender.sentOff = true;
      cardIcon = 'card-red';
      cardLabel = ` • TARJETA ROJA (${offender.spec.name})`;
      events.push({ minute: currentMinute(), team: offender.team, type: 'red', player: offender.spec.name });
    } else if (cardRoll > 0.68) {
      offender.yellowCards += 1;
      if (offender.yellowCards >= 2) {
        offender.sentOff = true;
        cardIcon = 'card-red';
        cardLabel = ` • DOBLE AMARILLA / ROJA (${offender.spec.name})`;
        events.push({ minute: currentMinute(), team: offender.team, type: 'red', player: offender.spec.name });
      } else {
        cardIcon = 'card-yellow';
        cardLabel = ` • TARJETA AMARILLA (${offender.spec.name})`;
        events.push({ minute: currentMinute(), team: offender.team, type: 'yellow', player: offender.spec.name });
      }
    }

    if (offender.sentOff) {
      offender.rig.root.visible = false;
      offender.shadow.visible = false;
      if (activeIdx === offender.index) selectBestUserPlayer(true);
    }

    if (inBox) {
      setupPenaltyKick(victim.team);
      showBanner('¡PENAL!', `Falta dentro del área sobre ${victim.spec.name}${cardLabel}`, victim.team === 'ARG' ? 'arg' : 'fra', 3.0, cardIcon);
    } else {
      setupFreeKick(victim.team, victim.x, victim.z, false);
      showBanner(
        'FALTA — TIRO LIBRE',
        `Tiro libre directo para ${victim.team === 'ARG' ? 'Argentina' : 'Francia'}${cardLabel}`,
        cardIcon === 'card-red' ? 'red' : 'gold',
        2.6,
        cardIcon
      );
    }
  }

  function attemptTackle(tackler: SimPlayer, slide: boolean) {
    if (tackler.actionLock > 0.05) return;
    tackler.animIndex = slide ? 6 : 3;
    tackler.animTime = 0.08;
    tackler.actionLock = slide ? 0.68 : 0.42;

    const burst = slide ? 8.8 : 4.2;
    tackler.vx = Math.sin(tackler.yaw) * burst;
    tackler.vz = Math.cos(tackler.yaw) * burst;

    const carrier = ball.carrier;
    if (!carrier || carrier.team === tackler.team) {
      // Loose ball lunge
      if (Math.hypot(tackler.x - ball.x, tackler.z - ball.z) < (slide ? 2.1 : 1.5) && ball.y < 1.1) {
        ball.carrier = tackler;
        ball.lastTouchTeam = tackler.team;
        ball.lastTouchPlayer = tackler;
        sound.kick(0.4);
      }
      return;
    }

    const distToBall = Math.hypot(tackler.x - ball.x, tackler.z - ball.z);
    const distToPlayer = Math.hypot(tackler.x - carrier.x, tackler.z - carrier.z);
    const reach = slide ? 2.25 : 1.55;

    if (distToBall > reach && distToPlayer > reach) return;

    // Evaded if carrier is mid-skill move!
    if (carrier.evadeTimer > 0) {
      skillToast = '¡REGATE LIMPIO!';
      skillToastTimer = 1.2;
      return;
    }

    // Check angle of approach (tackling from behind risks foul!)
    const approachDot =
      Math.sin(tackler.yaw) * Math.sin(carrier.yaw) +
      Math.cos(tackler.yaw) * Math.cos(carrier.yaw);
    const defSkill = tackler.spec.stats.defend / 100;
    const foulChance = (slide ? 0.28 : 0.08) + (approachDot > 0.45 ? 0.28 : 0) - defSkill * 0.14;

    if (Math.random() < foulChance) {
      commitFoul(tackler, carrier, slide);
    } else {
      // Clean tackle!
      carrier.stunTimer = 0.52;
      ball.carrier = tackler;
      ball.lastTouchTeam = tackler.team;
      ball.lastTouchPlayer = tackler;
      if (tackler.team === userTeam) activeIdx = tackler.index;
      sound.kick(0.5);
    }
  }

  function setupThrowIn(team: TeamId, outX: number, outZ: number) {
    phase = 'THROW_IN';
    restartTeam = team;
    phaseTimer = 0;
    offsideSet.clear();
    const tx = clamp(outX, -PITCH_HALF_W + 2, PITCH_HALF_W - 2);
    const tz = Math.sign(outZ || 1) * PITCH_HALF_H;
    setPieceSpot = { x: tx, z: tz };

    const mates = teamPlayers(team).filter((p) => p.spec.role !== 'POR');
    mates.sort((a, b) => Math.hypot(a.x - tx, a.z - tz) - Math.hypot(b.x - tx, b.z - tz));
    const taker = mates[0];
    setPieceTaker = taker;

    taker.x = tx;
    taker.z = tz + Math.sign(tz) * 0.35;
    taker.vx = taker.vz = 0;
    taker.yaw = tz > 0 ? Math.PI : 0;
    taker.animIndex = 8;
    taker.animTime = 0.25;

    // Bring 2 teammates nearby to receive throw-in, push opponents 4m away
    if (mates[1]) {
      mates[1].x = clamp(tx + attackDir(team) * 6.5, -PITCH_HALF_W + 2, PITCH_HALF_W - 2);
      mates[1].z = tz - Math.sign(tz) * 6.0;
    }
    if (mates[2]) {
      mates[2].x = clamp(tx - attackDir(team) * 5.0, -PITCH_HALF_W + 2, PITCH_HALF_W - 2);
      mates[2].z = tz - Math.sign(tz) * 8.5;
    }
    for (const opp of teamPlayers(opponentOf(team))) {
      if (Math.hypot(opp.x - tx, opp.z - tz) < 4.5) {
        opp.z = tz - Math.sign(tz) * 5.2;
      }
    }

    ball.carrier = taker;
    ball.x = tx;
    ball.y = 1.75;
    ball.z = tz;
    ball.vx = ball.vy = ball.vz = 0;
    if (team === userTeam) activeIdx = taker.index;
    sound.whistle('short');
    showBanner('SAQUE DE BANDA', `Posesión para ${team === 'ARG' ? 'Argentina' : 'Francia'}`, team === 'ARG' ? 'arg' : 'fra', 1.9);
  }

  function setupCornerKick(team: TeamId, endSide: -1 | 1, zSide: -1 | 1) {
    phase = 'CORNER_KICK';
    restartTeam = team;
    phaseTimer = 0;
    offsideSet.clear();
    if (team === 'ARG') cornersArg++;
    else cornersFra++;

    const cx = endSide * (PITCH_HALF_W - 0.35);
    const cz = zSide * (PITCH_HALF_H - 0.35);
    setPieceSpot = { x: cx, z: cz };

    const mates = teamPlayers(team).filter((p) => p.spec.role !== 'POR');
    const taker = mates.find((p) => p.spec.number === 10 || p.spec.number === 7) || mates[0];
    setPieceTaker = taker;

    taker.x = cx - endSide * 0.5;
    taker.z = cz + zSide * 0.5;
    taker.vx = taker.vz = 0;
    taker.yaw = Math.atan2(-endSide * 6, -zSide * PITCH_HALF_H);
    taker.animIndex = 0;

    // Pack attackers & defenders into the penalty area for headers!
    const boxAttackers = mates.filter((m) => m !== taker);
    boxAttackers.slice(0, 5).forEach((m, idx) => {
      m.x = endSide * (PITCH_HALF_W - 6.5 - (idx % 3) * 2.6);
      m.z = (idx - 2) * 3.1;
      m.vx = m.vz = 0;
    });

    const defs = teamPlayers(opponentOf(team)).filter((p) => p.spec.role !== 'POR');
    defs.slice(0, 6).forEach((d, idx) => {
      d.x = endSide * (PITCH_HALF_W - 5.2 - (idx % 3) * 2.4);
      d.z = (idx - 2.5) * 2.6;
      d.vx = d.vz = 0;
    });

    ball.carrier = taker;
    ball.x = cx;
    ball.y = 0.11;
    ball.z = cz;
    ball.vx = ball.vy = ball.vz = 0;
    if (team === userTeam) activeIdx = taker.index;
    sound.whistle('short');
    showBanner('TIRO DE ESQUINA', `Ejecuta ${taker.spec.name}`, team === 'ARG' ? 'arg' : 'fra', 2.2, 'flag');
  }

  function setupGoalKick(team: TeamId, endSide: -1 | 1) {
    phase = 'GOAL_KICK';
    restartTeam = team;
    phaseTimer = 0;
    offsideSet.clear();
    const gx = endSide * (PITCH_HALF_W - GOAL_AREA_DEPTH + 0.6);
    const gz = 2.2;
    setPieceSpot = { x: gx, z: gz };

    for (const p of players) {
      if (p.sentOff) continue;
      const home = homeTargetPosition(p, true);
      p.x = home.x;
      p.z = home.z;
      p.vx = p.vz = 0;
    }

    const gk = getGoalkeeper(team);
    setPieceTaker = gk;
    gk.x = gx - endSide * 0.7;
    gk.z = gz;
    gk.yaw = endSide === -1 ? Math.PI / 2 : -Math.PI / 2;

    ball.carrier = gk;
    ball.x = gx;
    ball.y = 0.11;
    ball.z = gz;
    ball.vx = ball.vy = ball.vz = 0;
    if (team === userTeam) activeIdx = gk.index;
    sound.whistle('short');
    showBanner('SAQUE DE ARCO', `${gk.spec.name} reanuda desde el área chica`, team === 'ARG' ? 'arg' : 'fra', 2.0);
  }

  function setupFreeKick(team: TeamId, fx: number, fz: number, indirect: boolean) {
    phase = 'FREE_KICK';
    restartTeam = team;
    isIndirectFreeKick = indirect;
    phaseTimer = 0;
    offsideSet.clear();

    const spotX = clamp(fx, -PITCH_HALF_W + 3, PITCH_HALF_W - 3);
    const spotZ = clamp(fz, -PITCH_HALF_H + 2.5, PITCH_HALF_H - 2.5);
    setPieceSpot = { x: spotX, z: spotZ };

    const dir = attackDir(team);
    const goalX = dir * PITCH_HALF_W;
    const mates = teamPlayers(team).filter((p) => p.spec.role !== 'POR');
    const taker =
      (!indirect && spotX * dir > 4
        ? mates.find((p) => p.spec.number === 10 || p.spec.number === 7)
        : null) ||
      mates.sort((a, b) => Math.hypot(a.x - spotX, a.z - spotZ) - Math.hypot(b.x - spotX, b.z - spotZ))[0];

    setPieceTaker = taker;
    const toGoalX = goalX - spotX;
    const toGoalZ = 0 - spotZ;
    const gDist = Math.max(1, Math.hypot(toGoalX, toGoalZ));
    const nx = toGoalX / gDist;
    const nz = toGoalZ / gDist;

    taker.x = spotX - nx * 0.9;
    taker.z = spotZ - nz * 0.9;
    taker.vx = taker.vz = 0;
    taker.yaw = Math.atan2(nx, nz);

    // Form 3-player defensive wall 7.5m away if direct free kick in attacking half
    const opps = teamPlayers(opponentOf(team)).filter((p) => p.spec.role !== 'POR');
    for (const opp of opps) {
      if (Math.hypot(opp.x - spotX, opp.z - spotZ) < 7.5) {
        opp.x = spotX + nx * 7.8;
        opp.z = spotZ + nz * 7.8;
      }
    }
    if (!indirect && spotX * dir > -4 && opps.length >= 3) {
      const px = -nz;
      const pz = nx;
      for (let w = 0; w < 3; w++) {
        opps[w].x = spotX + nx * 7.5 + px * (w - 1) * 0.82;
        opps[w].z = spotZ + nz * 7.5 + pz * (w - 1) * 0.82;
        opps[w].vx = opps[w].vz = 0;
        opps[w].yaw = Math.atan2(-nx, -nz);
      }
    }

    ball.carrier = taker;
    ball.x = spotX;
    ball.y = 0.11;
    ball.z = spotZ;
    ball.vx = ball.vy = ball.vz = 0;
    if (team === userTeam) activeIdx = taker.index;
  }

  function setupPenaltyKick(team: TeamId, shootoutMode = false) {
    phase = shootoutMode ? 'SHOOTOUT' : 'PENALTY';
    restartTeam = team;
    phaseTimer = 0;
    offsideSet.clear();

    const dir = shootoutMode ? 1 : attackDir(team);
    const goalX = dir * PITCH_HALF_W;
    const spotX = dir * (PITCH_HALF_W - PENALTY_SPOT_OFFSET);
    setPieceSpot = { x: spotX, z: 0 };

    // Move everyone outside penalty box
    for (const p of players) {
      if (p.sentOff) continue;
      p.vx = p.vz = 0;
      p.animIndex = 0;
      if (shootoutMode) {
        p.x = (p.team === 'ARG' ? -3 : 3);
        p.z = (p.index % 11 - 5) * 1.4;
        p.yaw = Math.PI / 2;
      } else {
        p.x = dir * (PITCH_HALF_W - PENALTY_BOX_DEPTH - 2.8 - (p.index % 4) * 1.4);
        p.z = ((p.index % 7) - 3) * 3.5;
        p.yaw = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      }
    }

    const mates = teamPlayers(team).filter((p) => p.spec.role !== 'POR');
    const taker =
      shootoutMode
        ? mates[(penRound - 1) % mates.length]
        : mates.find((p) => p.spec.number === 10) || mates[0];
    const oppGk = getGoalkeeper(opponentOf(team));

    setPieceTaker = taker;
    taker.x = spotX - dir * 1.85;
    taker.z = -0.25;
    taker.yaw = dir === 1 ? Math.PI / 2 : -Math.PI / 2;

    oppGk.x = goalX - dir * 0.35;
    oppGk.z = 0;
    oppGk.yaw = dir === 1 ? -Math.PI / 2 : Math.PI / 2;

    ball.carrier = taker;
    ball.x = spotX;
    ball.y = 0.11;
    ball.z = 0;
    ball.vx = ball.vy = ball.vz = 0;

    if (team === userTeam) activeIdx = taker.index;
    else activeIdx = oppGk.index;
  }

  function startShootout() {
    penArg = 0;
    penFra = 0;
    penRound = 1;
    penSubStep = 0;
    penTurnTeam = 'ARG';
    setupPenaltyKick('ARG', true);
    sound.whistle('long');
    showBanner(
      'TANDA DE PENALES',
      'Empate tras los 90 minutos — Definición desde los 12 pasos',
      'gold',
      3.4,
      'trophy'
    );
  }

  function resolveShootoutKick(scored: boolean) {
    if (scored) {
      if (penTurnTeam === 'ARG') penArg++;
      else penFra++;
    }
    showBanner(
      scored ? '¡GOL DE PENAL!' : '¡ATAJADO / AFUERA!',
      `Serie de Penales: ARG ${penArg} - ${penFra} FRA`,
      scored ? (penTurnTeam === 'ARG' ? 'arg' : 'fra') : 'red',
      2.2,
      scored ? 'ball' : 'glove'
    );

    if (penSubStep === 0) {
      penSubStep = 1;
      penTurnTeam = 'FRA';
    } else {
      penSubStep = 0;
      penTurnTeam = 'ARG';
      // Check if shootout is mathematically decided
      const roundsDone = penRound;
      if (roundsDone <= 5) {
        const rem = 5 - roundsDone;
        if (penArg > penFra + rem || penFra > penArg + rem) {
          phase = 'FULLTIME';
          sound.whistle('long');
          sound.goalRoar();
          return;
        }
      } else if (penArg !== penFra) {
        phase = 'FULLTIME';
        sound.whistle('long');
        sound.goalRoar();
        return;
      }
      penRound++;
    }

    setTimeout(() => {
      if (phase === 'SHOOTOUT') {
        setupPenaltyKick(penTurnTeam, true);
      }
    }, 1800);
  }

  // 4. Camera-relative directional input
  function getMoveVector(): { x: number; z: number; sprinting: boolean } {
    let rawX = virtualInput.x;
    let rawY = virtualInput.y;
    if (keys.has('KeyD') || keys.has('ArrowRight')) rawX += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) rawX -= 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) rawY += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) rawY -= 1;

    const len = Math.hypot(rawX, rawY);
    if (len < 0.05) return { x: 0, z: 0, sprinting: false };
    rawX /= len;
    rawY /= len;

    // Transform screen (Right, Up) into camera XZ plane
    const fwd = new T.Vector3();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 0.001) fwd.set(0, 0, -1);
    fwd.normalize();
    const right = new T.Vector3(-fwd.z, 0, fwd.x);

    const wx = right.x * rawX + fwd.x * rawY;
    const wz = right.z * rawX + fwd.z * rawY;
    const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight') || virtualInput.sprint;
    return { x: wx, z: wz, sprinting };
  }

  // 5. Keyboard Listeners
  function onKeyDown(e: KeyboardEvent) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    sound.unlock();
    keys.add(e.code);

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (phase !== 'PREMATCH' && phase !== 'FULLTIME') {
        paused = !paused;
      }
      return;
    }
    if (paused || phase === 'PREMATCH' || phase === 'GOAL' || phase === 'HALFTIME' || phase === 'FULLTIME') {
      return;
    }

    const userP = players[activeIdx];
    const mv = getMoveVector();

    // Switch player (`Q`)
    if (e.code === 'KeyQ') {
      if (!ball.carrier || ball.carrier.team !== userTeam) {
        const mates = teamPlayers(userTeam)
          .filter((p) => p.spec.role !== 'POR' && p.index !== activeIdx)
          .sort((a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z));
        if (mates[0]) activeIdx = mates[0].index;
      }
      return;
    }

    // Set piece handling when user's team has restart
    if (['KICKOFF', 'THROW_IN', 'CORNER_KICK', 'GOAL_KICK', 'FREE_KICK'].includes(phase)) {
      if (restartTeam === userTeam && setPieceTaker) {
        if (e.code === 'Space' || e.code === 'KeyJ') {
          executePass(setPieceTaker, mv.x, mv.z, phase === 'CORNER_KICK' || phase === 'GOAL_KICK');
        } else if (e.code === 'KeyC' || e.code === 'KeyL') {
          executePass(setPieceTaker, mv.x, mv.z, true);
        } else if ((e.code === 'KeyF' || e.code === 'KeyK') && phase !== 'THROW_IN') {
          shotCharging = true;
          shotCharge = 0.25;
        }
      }
      return;
    }

    // Penalty / Shootout input
    if (phase === 'PENALTY' || phase === 'SHOOTOUT') {
      if (restartTeam === userTeam && setPieceTaker && ball.carrier === setPieceTaker) {
        if (e.code === 'KeyF' || e.code === 'KeyK' || e.code === 'Space') {
          shotCharging = true;
          shotCharge = 0.3;
        }
      } else if (restartTeam !== userTeam) {
        // User controls goalkeeper dive!
        if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
          const gk = getGoalkeeper(userTeam);
          const dir = phase === 'SHOOTOUT' ? 1 : attackDir(restartTeam);
          gk.vz = (dir === 1 ? -1 : 1) * 7.5;
          gk.animIndex = 7;
          gk.animTime = 0.1;
          gk.actionLock = 0.8;
        } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
          const gk = getGoalkeeper(userTeam);
          const dir = phase === 'SHOOTOUT' ? 1 : attackDir(restartTeam);
          gk.vz = (dir === 1 ? 1 : -1) * 7.5;
          gk.animIndex = 7;
          gk.animTime = 0.1;
          gk.actionLock = 0.8;
        }
      }
      return;
    }

    // Open play (`LIVE`)
    const userHasBall = ball.carrier && ball.carrier.team === userTeam;
    if (userHasBall && ball.carrier) {
      const c = ball.carrier;
      activeIdx = c.index;
      if (e.code === 'Space' || e.code === 'KeyJ') {
        executePass(c, mv.x, mv.z, false);
      } else if (e.code === 'KeyC' || e.code === 'KeyL') {
        executePass(c, mv.x, mv.z, true);
      } else if (e.code === 'KeyF' || e.code === 'KeyK') {
        shotCharging = true;
        shotCharge = 0.18;
      } else if (e.code === 'KeyE' || e.code === 'KeyU') {
        performDribbleSkill(c);
      }
    } else if (userP) {
      // Without ball: Switch / Stand Tackle / Slide Tackle / Header-Volley on loose ball
      const distBall = Math.hypot(userP.x - ball.x, userP.z - ball.z);
      if (e.code === 'Space' || e.code === 'KeyJ') {
        selectBestUserPlayer(true);
      } else if (e.code === 'KeyF' || e.code === 'KeyK') {
        if (!ball.carrier && distBall < 2.2) {
          // First-time volley / header!
          executeShot(userP, 0.72, mv.x, mv.z);
        } else {
          attemptTackle(userP, false);
        }
      } else if (e.code === 'KeyC' || e.code === 'KeyL') {
        attemptTackle(userP, true);
      }
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    keys.delete(e.code);
    if ((e.code === 'KeyF' || e.code === 'KeyK' || e.code === 'Space') && shotCharging) {
      shotCharging = false;
      const mv = getMoveVector();
      const shooter =
        (phase === 'LIVE' ? ball.carrier : setPieceTaker) || players[activeIdx];
      if (shooter && (ball.carrier === shooter || Math.hypot(shooter.x - ball.x, shooter.z - ball.z) < 2.4)) {
        // Map screen input onto goal Z
        const aimZ =
          phase === 'PENALTY' || phase === 'SHOOTOUT'
            ? (keys.has('KeyD') || keys.has('ArrowRight') ? 0.85 : keys.has('KeyA') || keys.has('ArrowLeft') ? -0.85 : mv.z)
            : mv.z;
        executeShot(shooter, shotCharge, mv.x, aimZ);
      }
      shotCharge = 0;
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // 6. Main Simulation Step (60 Hz)
  function stepSimulation(dt: number) {
    phaseTimer += dt;
    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) banner = null;
    }
    if (skillToastTimer > 0) {
      skillToastTimer -= dt;
      if (skillToastTimer <= 0) skillToast = '';
    }
    if (offsideShowTimer > 0) {
      offsideShowTimer -= dt;
      stadium.offsideLine.visible = offsideShowTimer > 0;
    }
    netPulseLeft = Math.max(0, netPulseLeft - dt * 2.4);
    netPulseRight = Math.max(0, netPulseRight - dt * 2.4);

    if (shotCharging) {
      shotCharge = Math.min(1.0, shotCharge + dt * 1.65);
    }

    // Pre-match stadium idle preview
    if (phase === 'PREMATCH') {
      for (const p of players) {
        if (p.sentOff) continue;
        p.animTime = (p.animTime + dt * 0.7) % 1;
        applyPoseFrame(p.rig.boneMap, getPoseSlice(0, p.animTime), 0.25, true);
        p.rig.root.position.set(p.x, 0, p.z);
        p.rig.root.rotation.y = p.yaw;
        p.shadow.position.set(p.x, 0.018, p.z);
      }
      ballMesh.position.set(0, 0.11, 0);
      return;
    }

    // Goal celebration state
    if (phase === 'GOAL') {
      updatePlayersVisualsOnly(dt);
      stepBallPhysics(dt, false);
      if (phaseTimer > 3.5) {
        celebrator = null;
        setupKickoff(restartTeam);
      }
      return;
    }

    if (phase === 'HALFTIME' || phase === 'FULLTIME') {
      updatePlayersVisualsOnly(dt);
      return;
    }

    // Set piece AI & shot-clock handling
    if (['KICKOFF', 'THROW_IN', 'CORNER_KICK', 'GOAL_KICK', 'FREE_KICK'].includes(phase)) {
      const autoLimit = restartTeam === userTeam ? 5.2 : 1.15;
      if (phaseTimer >= autoLimit && setPieceTaker) {
        if (phase === 'CORNER_KICK') {
          executePass(setPieceTaker, -Math.sign(setPieceSpot.x), -Math.sign(setPieceSpot.z) * 0.7, true);
        } else if (phase === 'FREE_KICK' && !isIndirectFreeKick && setPieceSpot.x * attackDir(restartTeam) > 17) {
          executeShot(setPieceTaker, 0.74, attackDir(restartTeam), (Math.random() - 0.5) * 1.4);
        } else {
          executePass(setPieceTaker, attackDir(restartTeam), 0, phase === 'GOAL_KICK');
        }
      }
      updatePlayersVisualsOnly(dt);
      return;
    }

    // Penalty / Shootout state
    if (phase === 'PENALTY' || phase === 'SHOOTOUT') {
      if (ball.carrier && setPieceTaker === ball.carrier) {
        const waitTime = restartTeam === userTeam ? 6.0 : 1.75;
        if (phaseTimer >= waitTime) {
          executeShot(setPieceTaker, 0.72, 1, (Math.random() - 0.5) * 1.7);
        }
        updatePlayersVisualsOnly(dt);
      } else {
        // Ball is in flight toward penalty goal!
        stepGoalkeepers(dt, true);
        stepBallPhysics(dt, true);
        updatePlayersVisualsOnly(dt);
        if (phase === 'SHOOTOUT' && phaseTimer > 4.2 && Math.hypot(ball.vx, ball.vz) < 1.5) {
          resolveShootoutKick(false);
        }
      }
      return;
    }

    // === LIVE MATCH CLOCK ===
    // ~45 game mins in 108 real seconds (25x clock speed)
    matchSeconds += dt * 25;
    const halfLimit = (half === 1 ? 45 + addedMinutes : 90 + addedMinutes) * 60;
    if (matchSeconds >= halfLimit && Math.abs(ball.x) < PITCH_HALF_W - 11) {
      if (half === 1) {
        half = 2;
        matchSeconds = 45 * 60;
        addedMinutes = 2 + Math.floor(Math.random() * 2);
        phase = 'HALFTIME';
        phaseTimer = 0;
        sound.whistle('long');
        showBanner('FIN DEL 1ER TIEMPO', `Descanso • ARG ${scoreArg} - ${scoreFra} FRA`, 'gold', 3.0, 'whistle');
        return;
      } else {
        if (scoreArg === scoreFra) {
          startShootout();
        } else {
          phase = 'FULLTIME';
          sound.whistle('long');
          sound.goalRoar();
        }
        return;
      }
    }

    // Possession stats & crowd excitement
    if (ball.lastTouchTeam === 'ARG') possTicksArg++;
    else possTicksFra++;
    sound.setExcitement(Math.max(0, (Math.abs(ball.x) - 14) / 28));

    // Step AI + User Movement for all 22 players
    stepLivePlayers(dt);
    stepGoalkeepers(dt, false);
    stepReferee(dt);
    stepBallPhysics(dt, true);
  }

  function stepGoalkeepers(dt: number, penaltyOnly: boolean) {
    for (const team of ['ARG', 'FRA'] as TeamId[]) {
      const gk = getGoalkeeper(team);
      if (gk.sentOff) continue;

      const dir = phase === 'SHOOTOUT' ? (team === restartTeam ? 1 : -1) : attackDir(team);
      const goalX = -dir * PITCH_HALF_W;

      if (gk.actionLock > 0) {
        gk.actionLock -= dt;
        gk.x = clamp(gk.x + gk.vx * dt, -PITCH_HALF_W - 0.5, PITCH_HALF_W + 0.5);
        gk.z = clamp(gk.z + gk.vz * dt, -GOAL_HALF_W - 0.8, GOAL_HALF_W + 0.8);
        gk.vz *= 0.92;
      } else if (!penaltyOnly && ball.carrier !== gk) {
        const home = homeTargetPosition(gk, false);
        const dx = home.x - gk.x;
        const dz = home.z - gk.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.12) {
          const spd = Math.min(6.4, dist * 5.0);
          gk.vx = (dx / dist) * spd;
          gk.vz = (dz / dist) * spd;
          gk.x += gk.vx * dt;
          gk.z += gk.vz * dt;
          gk.animIndex = spd > 1.5 ? 1 : 0;
        } else {
          gk.vx = gk.vz = 0;
          gk.animIndex = 0;
        }
        gk.yaw = Math.atan2(ball.x - gk.x, ball.z - gk.z);

        // Reflex dive if fast shot approaches goal!
        const shotTowardGoal =
          (goalX < 0 && ball.vx < -9 && ball.x < -20) ||
          (goalX > 0 && ball.vx > 9 && ball.x > 20);
        if (shotTowardGoal && !ball.carrier) {
          const tToGoal = (goalX - ball.x) / ball.vx;
          if (tToGoal > 0.04 && tToGoal < 0.65) {
            const predZ = ball.z + ball.vz * tToGoal;
            if (Math.abs(predZ) < GOAL_HALF_W + 1.2) {
              const dzDive = predZ - gk.z;
              if (Math.abs(dzDive) > 0.55) {
                gk.vz = clamp(dzDive * 4.5, -8.8, 8.8);
                gk.animIndex = 7;
                gk.animTime = 0.06;
                gk.actionLock = 0.65;
              }
            }
          }
        }
      }

      // Goalkeeper save / catch check!
      if (!ball.carrier && ball.pickupCooldown <= 0) {
        const reachZ = gk.animIndex === 7 ? 1.65 : 1.08;
        const reachY = 2.25;
        if (
          Math.abs(ball.x - gk.x) < 1.05 &&
          Math.abs(ball.z - gk.z) < reachZ &&
          ball.y < reachY
        ) {
          const shotSpd = Math.hypot(ball.vx, ball.vz);
          const gkReflex = gk.spec.stats.defend / 100;
          if (shotSpd > 29 && Math.random() > gkReflex * 0.92) {
            // Too powerful — slips past fingertips!
          } else if (shotSpd > 21 || phase === 'SHOOTOUT' || phase === 'PENALTY') {
            // Parry away!
            ball.vx = -ball.vx * 0.48 + dir * 5.5;
            ball.vz += (Math.random() - 0.5) * 9.5;
            ball.vy = Math.max(2.2, ball.vy * 0.5);
            ball.lastTouchTeam = gk.team;
            ball.lastTouchPlayer = gk;
            ball.pickupCooldown = 0.28;
            sound.kick(0.75);
            showBanner('¡ATAJADÓN!', `${gk.spec.name} salva su arco`, gk.team === 'ARG' ? 'arg' : 'fra', 1.7, 'glove');
            if (phase === 'SHOOTOUT') {
              resolveShootoutKick(false);
            } else if (phase === 'PENALTY') {
              phase = 'LIVE';
            }
          } else {
            // Clean catch & quick distribution
            ball.carrier = gk;
            ball.lastTouchTeam = gk.team;
            ball.lastTouchPlayer = gk;
            ball.vx = ball.vy = ball.vz = 0;
            if (gk.team === userTeam) activeIdx = gk.index;
          }
        }
      }
    }
  }

  function stepLivePlayers(dt: number) {
    const mv = getMoveVector();
    aiDecisionTimer -= dt;

    // Identify closest defender per team to press the ball
    const pressers: Record<TeamId, SimPlayer | null> = { ARG: null, FRA: null };
    for (const t of ['ARG', 'FRA'] as TeamId[]) {
      const list = teamPlayers(t).filter((p) => p.spec.role !== 'POR' && p.index !== activeIdx);
      list.sort((a, b) => Math.hypot(a.x - ball.x, a.z - ball.z) - Math.hypot(b.x - ball.x, b.z - ball.z));
      pressers[t] = list[0] || null;
    }

    // Auto-switch user to ball carrier if user team gains ball
    if (ball.carrier && ball.carrier.team === userTeam && activeIdx !== ball.carrier.index) {
      activeIdx = ball.carrier.index;
    }

    for (const p of players) {
      if (p.sentOff) continue;
      if (p.spec.role === 'POR' && p.index !== activeIdx) continue;

      if (p.evadeTimer > 0) p.evadeTimer -= dt;
      if (p.stunTimer > 0) {
        p.stunTimer -= dt;
        p.vx *= 0.85;
        p.vz *= 0.85;
        continue;
      }

      const isUserControlled = p.index === activeIdx && p.team === userTeam;
      const baseMaxSpeed = 6.5 + (p.spec.stats.pace / 100) * 2.55;

      if (p.actionLock > 0) {
        p.actionLock -= dt;
        p.x = clamp(p.x + p.vx * dt, -PITCH_HALF_W - 1.5, PITCH_HALF_W + 1.5);
        p.z = clamp(p.z + p.vz * dt, -PITCH_HALF_H - 1.5, PITCH_HALF_H + 1.5);
        p.vx *= 0.9;
        p.vz *= 0.9;
      } else if (isUserControlled) {
        const inputLen = Math.hypot(mv.x, mv.z);
        const sprinting = mv.sprinting && p.stamina > 0.08 && inputLen > 0.1;
        if (sprinting) p.stamina = Math.max(0, p.stamina - dt * 0.18);
        else p.stamina = Math.min(1, p.stamina + dt * 0.11);

        const topSpd = baseMaxSpeed * (sprinting ? 1.24 : 0.96) * (ball.carrier === p ? 0.94 : 1.0);
        if (inputLen > 0.08) {
          const tx = (mv.x / inputLen) * topSpd;
          const tz = (mv.z / inputLen) * topSpd;
          p.vx += (tx - p.vx) * Math.min(1, dt * 13);
          p.vz += (tz - p.vz) * Math.min(1, dt * 13);
          const desiredYaw = Math.atan2(p.vx, p.vz);
          p.yaw += shortestAngle(p.yaw, desiredYaw) * Math.min(1, dt * 15);
          p.animIndex = 1;
        } else {
          p.vx *= Math.pow(0.05, dt);
          p.vz *= Math.pow(0.05, dt);
          if (Math.hypot(p.vx, p.vz) < 0.35) p.animIndex = 0;
        }
        p.x = clamp(p.x + p.vx * dt, -PITCH_HALF_W - 1.2, PITCH_HALF_W + 1.2);
        p.z = clamp(p.z + p.vz * dt, -PITCH_HALF_H - 1.2, PITCH_HALF_H + 1.2);
      } else {
        // === TACTICAL AI FOR CPU & NON-ACTIVE TEAMMATES ===
        p.stamina = Math.min(1, p.stamina + dt * 0.08);
        if (ball.carrier === p) {
          // AI Ball Carrier Logic (CPU or GK)
          if (p.spec.role === 'POR') {
            if (aiDecisionTimer <= 0) {
              executePass(p, attackDir(p.team), (Math.random() - 0.5) * 0.8, false);
              aiDecisionTimer = 0.35;
            }
          } else {
            const dir = attackDir(p.team);
            const goalX = dir * PITCH_HALF_W;
            const distToGoal = Math.hypot(goalX - p.x, 0 - p.z);

            // Nearest opposing defender
            const opps = teamPlayers(opponentOf(p.team));
            let nearestOppDist = 99;
            let nearestOpp: SimPlayer | null = null;
            for (const o of opps) {
              const d = Math.hypot(o.x - p.x, o.z - p.z);
              if (d < nearestOppDist) {
                nearestOppDist = d;
                nearestOpp = o;
              }
            }

            // Drive toward opponent goal avoiding nearest defender
            let driveX = goalX - p.x;
            let driveZ = p.z * -0.35;
            if (nearestOpp && nearestOppDist < 5.5) {
              driveZ += (p.z > nearestOpp.z ? 1 : -1) * 5.0;
            }
            const dLen = Math.max(0.1, Math.hypot(driveX, driveZ));
            const spd = baseMaxSpeed * 0.98;
            p.vx += ((driveX / dLen) * spd - p.vx) * Math.min(1, dt * 9);
            p.vz += ((driveZ / dLen) * spd - p.vz) * Math.min(1, dt * 9);
            p.yaw += shortestAngle(p.yaw, Math.atan2(p.vx, p.vz)) * Math.min(1, dt * 12);
            p.x = clamp(p.x + p.vx * dt, -PITCH_HALF_W + 1, PITCH_HALF_W - 1);
            p.z = clamp(p.z + p.vz * dt, -PITCH_HALF_H + 1, PITCH_HALF_H - 1);
            p.animIndex = 1;

            if (aiDecisionTimer <= 0 && p.team !== userTeam) {
              if (distToGoal < 19.5 && Math.abs(p.z) < 13.5) {
                // AI shoots at goal!
                executeShot(p, 0.58 + Math.random() * 0.3, dir, (Math.random() - 0.5) * 1.5);
                aiDecisionTimer = 0.45;
              } else if (nearestOppDist < 3.1 && Math.random() < 0.36) {
                // AI performs signature C++ dribble skill (Mbappé, Dembélé, Griezmann, etc.)!
                performDribbleSkill(p, p.spec.skillIndex);
                aiDecisionTimer = 0.55;
              } else if (nearestOppDist < 4.2 || Math.random() < 0.24) {
                // AI passes forward to open teammate!
                executePass(p, dir, (Math.random() - 0.5) * 0.9, Math.random() < 0.22);
                aiDecisionTimer = 0.42;
              } else {
                aiDecisionTimer = 0.24;
              }
            }
          }
        } else {
          // Off-ball AI movement (pressing ball or holding 4-3-3 tactical shape / making runs)
          let target = homeTargetPosition(p, false);
          const isPresser =
            pressers[p.team] === p &&
            (!ball.carrier || ball.carrier.team !== p.team);

          if (isPresser || (!ball.carrier && Math.hypot(p.x - ball.x, p.z - ball.z) < 9)) {
            target = { x: ball.x + ball.vx * 0.22, z: ball.z + ball.vz * 0.22 };
            // CPU defender attempts tackle when close!
            if (
              p.team !== userTeam &&
              ball.carrier &&
              ball.carrier.team === userTeam &&
              Math.hypot(p.x - ball.carrier.x, p.z - ball.carrier.z) < 1.65 &&
              Math.random() < dt * 2.8
            ) {
              p.yaw = Math.atan2(ball.carrier.x - p.x, ball.carrier.z - p.z);
              attemptTackle(p, Math.random() < 0.22);
            }
          }

          const dx = target.x - p.x;
          const dz = target.z - p.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.45) {
            const urgency = isPresser ? 1.05 : clamp(dist * 0.22, 0.42, 0.92);
            const spd = baseMaxSpeed * urgency;
            p.vx += ((dx / dist) * spd - p.vx) * Math.min(1, dt * 7);
            p.vz += ((dz / dist) * spd - p.vz) * Math.min(1, dt * 7);
            p.x += p.vx * dt;
            p.z += p.vz * dt;
            p.yaw += shortestAngle(p.yaw, Math.atan2(p.vx, p.vz)) * Math.min(1, dt * 10);
            p.animIndex = Math.hypot(p.vx, p.vz) > 1.2 ? 1 : 0;
          } else {
            p.vx *= 0.82;
            p.vz *= 0.82;
            p.yaw += shortestAngle(p.yaw, Math.atan2(ball.x - p.x, ball.z - p.z)) * Math.min(1, dt * 6);
            p.animIndex = 0;
          }
        }
      }

      // Soft player-player separation so models never overlap
      for (const other of players) {
        if (other === p || other.sentOff) continue;
        const dx = p.x - other.x;
        const dz = p.z - other.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.78) {
          const push = (0.78 - d) * 0.5;
          p.x += (dx / d) * push;
          p.z += (dz / d) * push;
        }
      }

      // Ball pickup check if ball is loose!
      if (!ball.carrier && ball.pickupCooldown <= 0 && ball.y < 1.28) {
        const dBall = Math.hypot(p.x - ball.x, p.z - ball.z);
        if (dBall < 0.92) {
          // Check Offside Rule!!
          if (p.team === ball.lastTouchTeam && offsideSet.has(p.index)) {
            offsideSet.clear();
            sound.whistle('double');
            stadium.offsideLine.position.x = offsideLineX;
            offsideShowTimer = 3.2;
            const defTeam = opponentOf(p.team);
            setupFreeKick(defTeam, p.x, p.z, true);
            showBanner(
              'FUERA DE JUEGO',
              `Posición adelantada de ${p.spec.name} • Tiro libre indirecto`,
              'gold',
              2.8,
              'flag'
            );
            return;
          }
          offsideSet.clear();
          ball.carrier = p;
          ball.lastTouchTeam = p.team;
          ball.lastTouchPlayer = p;
          ball.vx = ball.vy = ball.vz = 0;
          if (p.team === userTeam) activeIdx = p.index;
        }
      }
    }

    updatePlayersVisualsOnly(dt);
  }

  function stepReferee(dt: number) {
    const targetX = clamp(ball.x * 0.72, -32, 32);
    const targetZ = clamp(ball.z > 0 ? ball.z - 8.5 : ball.z + 8.5, -22, 22);
    const dx = targetX - refState.x;
    const dz = targetZ - refState.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.6) {
      const spd = Math.min(7.2, dist * 2.2);
      refState.x += (dx / dist) * spd * dt;
      refState.z += (dz / dist) * spd * dt;
      refState.yaw += shortestAngle(refState.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
      refState.animIndex = spd > 1.4 ? 1 : 0;
      refState.animTime = (refState.animTime + dt * 1.25) % 1;
    } else {
      refState.animIndex = 0;
      refState.animTime = (refState.animTime + dt * 0.7) % 1;
      refState.yaw += shortestAngle(refState.yaw, Math.atan2(ball.x - refState.x, ball.z - refState.z)) * Math.min(1, dt * 6);
    }
    applyPoseFrame(refRig.boneMap, getPoseSlice(refState.animIndex, refState.animTime), 0.35, true);
    refRig.root.position.set(refState.x, 0, refState.z);
    refRig.root.rotation.y = refState.yaw;
    refShadow.position.set(refState.x, 0.018, refState.z);
  }

  function updatePlayersVisualsOnly(dt: number) {
    for (const p of players) {
      if (p.sentOff) continue;
      const isCelebrator = phase === 'GOAL' && celebrator === p;
      const clip = isCelebrator ? 4 : p.animIndex;
      const rate =
        clip === 1
          ? 0.95 + Math.hypot(p.vx, p.vz) * 0.14
          : clip >= 9
            ? 1.15
            : 0.85;
      p.animTime += dt * rate;
      if (p.animTime >= 1) {
        if (clip === 0 || clip === 1 || isCelebrator) {
          p.animTime %= 1;
        } else {
          p.animIndex = 0;
          p.animTime = 0;
        }
      }

      const frame = getPoseSlice(isCelebrator ? 4 : p.animIndex, p.animTime % 1);
      applyPoseFrame(p.rig.boneMap, frame, 0.36, true);
      p.rig.root.position.set(p.x, 0, p.z);
      p.rig.root.rotation.y = p.yaw;
      p.shadow.position.set(p.x, 0.018, p.z);
    }

    // Update carried ball visual attachment
    if (ball.carrier) {
      const c = ball.carrier;
      if (phase === 'THROW_IN') {
        ball.x = c.x + Math.sin(c.yaw) * 0.12;
        ball.y = 1.76 * c.spec.height;
        ball.z = c.z + Math.cos(c.yaw) * 0.12;
      } else if (['CORNER_KICK', 'GOAL_KICK', 'FREE_KICK', 'PENALTY', 'SHOOTOUT'].includes(phase)) {
        ball.x = setPieceSpot.x;
        ball.y = 0.11;
        ball.z = setPieceSpot.z;
      } else {
        const strideBob = c.animIndex === 1 ? Math.sin(c.animTime * Math.PI * 2) * 0.09 : 0;
        const lead = 0.62 + Math.hypot(c.vx, c.vz) * 0.03;
        ball.x = c.x + Math.sin(c.yaw) * (lead + strideBob);
        ball.y = BALL_R;
        ball.z = c.z + Math.cos(c.yaw) * (lead + strideBob);
        ballMesh.rotation.x += Math.hypot(c.vx, c.vz) * dt * 5.2;
      }
      ballMesh.position.set(ball.x, ball.y, ball.z);
      ballShadow.position.set(ball.x, 0.019, ball.z);
      ballShadow.scale.setScalar(1);
    }
  }

  function stepBallPhysics(dt: number, checkRules: boolean) {
    if (ball.pickupCooldown > 0) ball.pickupCooldown -= dt;
    if (ball.carrier) return;

    const prevX = ball.x;

    // Gravity, subtle Magnus spin & air drag
    ball.vy -= 17.5 * dt;
    ball.vx += -ball.vz * ball.spinY * 0.008 * dt;
    ball.vz += ball.vx * ball.spinY * 0.008 * dt;

    const airDrag = Math.pow(0.84, dt);
    ball.vx *= airDrag;
    ball.vz *= airDrag;

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;

    // Turf bounce & rolling friction
    if (ball.y <= BALL_R) {
      ball.y = BALL_R;
      if (ball.vy < -1.6) {
        ball.vy = -ball.vy * 0.54;
        sound.kick(0.18);
      } else {
        ball.vy = 0;
      }
      const turfFriction = Math.pow(0.28, dt);
      ball.vx *= turfFriction;
      ball.vz *= turfFriction;
    }

    // Goalposts & Crossbar collisions (both ends)
    for (const side of [-1, 1] as (-1 | 1)[]) {
      const gx = side * PITCH_HALF_W;
      // Two vertical posts
      for (const sz of [-1, 1]) {
        const pz = sz * GOAL_HALF_W;
        const dPost = Math.hypot(ball.x - gx, ball.z - pz);
        if (dPost < 0.21 && ball.y < GOAL_H + 0.12) {
          const nx = (ball.x - gx) / Math.max(0.01, dPost);
          const nz = (ball.z - pz) / Math.max(0.01, dPost);
          ball.x = gx + nx * 0.22;
          ball.z = pz + nz * 0.22;
          const dot = ball.vx * nx + ball.vz * nz;
          if (dot < 0) {
            ball.vx = (ball.vx - 2 * dot * nx) * 0.72;
            ball.vz = (ball.vz - 2 * dot * nz) * 0.72;
            sound.postHit();
          }
        }
      }
      // Crossbar
      if (Math.abs(ball.z) <= GOAL_HALF_W + 0.1) {
        const dCross = Math.hypot(ball.x - gx, ball.y - GOAL_H);
        if (dCross < 0.21) {
          const nx = (ball.x - gx) / Math.max(0.01, dCross);
          const ny = (ball.y - GOAL_H) / Math.max(0.01, dCross);
          ball.x = gx + nx * 0.22;
          ball.y = GOAL_H + ny * 0.22;
          const dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            ball.vx = (ball.vx - 2 * dot * nx) * 0.7;
            ball.vy = (ball.vy - 2 * dot * ny) * 0.7;
            sound.postHit();
          }
        }
      }

      // Inside goal net damping & containment
      if (side * ball.x > PITCH_HALF_W && Math.abs(ball.z) < GOAL_HALF_W + 0.2 && ball.y < GOAL_H + 0.2) {
        const backLimit = side * (PITCH_HALF_W + GOAL_DEPTH - 0.16);
        if (side * ball.x > PITCH_HALF_W + GOAL_DEPTH - 0.16) {
          ball.x = backLimit;
          ball.vx = -ball.vx * 0.2;
          ball.vz *= 0.4;
          if (side === -1) netPulseLeft = 1;
          else netPulseRight = 1;
        }
        if (Math.abs(ball.z) > GOAL_HALF_W - 0.14) {
          ball.z = Math.sign(ball.z) * (GOAL_HALF_W - 0.14);
          ball.vz = -ball.vz * 0.25;
        }
        if (ball.y > GOAL_H - 0.14) {
          ball.y = GOAL_H - 0.14;
          ball.vy = -Math.abs(ball.vy) * 0.25;
        }
      }
    }

    // Visual spin
    const groundSpd = Math.hypot(ball.vx, ball.vz);
    ballMesh.position.set(ball.x, ball.y, ball.z);
    ballMesh.rotation.x += groundSpd * dt * 3.8;
    ballMesh.rotation.z -= ball.vx * dt * 2.2;
    ballShadow.position.set(ball.x, 0.019, ball.z);
    const shScale = clamp(1.1 - ball.y * 0.16, 0.35, 1.05);
    ballShadow.scale.setScalar(shScale);

    if (!checkRules) return;

    // === FIFA GOAL-LINE & OUT-OF-BOUNDS RULES ===
    if (Math.abs(ball.x) > PITCH_HALF_W + 0.12) {
      const endSide = Math.sign(ball.x) as -1 | 1;
      const isGoal = Math.abs(ball.z) < GOAL_HALF_W - 0.05 && ball.y < GOAL_H - 0.04;

      if (isGoal) {
        if (endSide === -1) netPulseLeft = 1;
        else netPulseRight = 1;

        if (phase === 'SHOOTOUT') {
          sound.goalRoar();
          sound.whistle('short');
          resolveShootoutKick(true);
          return;
        }

        // Who scored? The team attacking `endSide`!
        const scoringTeam: TeamId = attackDir('ARG') === endSide ? 'ARG' : 'FRA';
        if (scoringTeam === 'ARG') scoreArg++;
        else scoreFra++;

        const scorerName =
          ball.lastTouchPlayer && ball.lastTouchPlayer.team === scoringTeam
            ? `#${ball.lastTouchPlayer.spec.number} ${ball.lastTouchPlayer.spec.name}`
            : scoringTeam === 'ARG'
              ? '#10 L. Messi'
              : '#10 K. Mbappé';

        celebrator =
          ball.lastTouchPlayer && ball.lastTouchPlayer.team === scoringTeam
            ? ball.lastTouchPlayer
            : teamPlayers(scoringTeam).find((p) => p.spec.number === 10) || teamPlayers(scoringTeam)[0];

        events.push({
          minute: currentMinute(),
          team: scoringTeam,
          type: 'goal',
          player: scorerName,
        });

        phase = 'GOAL';
        phaseTimer = 0;
        restartTeam = opponentOf(scoringTeam);
        sound.whistle('long');
        sound.goalRoar();
        showBanner(
          `¡GOOOOL DE ${scoringTeam === 'ARG' ? 'ARGENTINA' : 'FRANCIA'}!`,
          `${scorerName} (${currentMinute()}') • ARG ${scoreArg} - ${scoreFra} FRA`,
          scoringTeam === 'ARG' ? 'arg' : 'fra',
          3.5,
          'ball'
        );
        return;
      }

      // Out over goal line (not a goal)
      if (phase === 'SHOOTOUT') {
        sound.whistle('short');
        resolveShootoutKick(false);
        return;
      }

      const defendingTeam: TeamId = defendGoalX('ARG') === endSide * PITCH_HALF_W ? 'ARG' : 'FRA';
      if (ball.lastTouchTeam === defendingTeam) {
        setupCornerKick(opponentOf(defendingTeam), endSide, (Math.sign(ball.z || 1) as -1 | 1));
      } else {
        setupGoalKick(defendingTeam, endSide);
      }
      return;
    }

    // Touchline out-of-bounds -> THROW_IN
    if (Math.abs(ball.z) > PITCH_HALF_H + 0.12 && phase === 'LIVE') {
      const throwTeam = opponentOf(ball.lastTouchTeam);
      setupThrowIn(throwTeam, prevX, ball.z);
    }
  }

  // 7. Broadcast Camera Controller
  const camPos = new T.Vector3(0, 22, 34);
  const camLook = new T.Vector3(0, 0.8, -1);

  function updateCamera(dt: number, totalTime: number) {
    let desiredPos = new T.Vector3();
    let desiredLook = new T.Vector3();

    if (phase === 'PREMATCH') {
      const ang = Math.sin(totalTime * 0.25) * 0.35;
      desiredPos.set(Math.sin(ang) * 20, 9.5, 22);
      desiredLook.set(0, 1.1, 0);
    } else if (phase === 'GOAL' && celebrator) {
      desiredPos.set(
        celebrator.x - Math.sin(celebrator.yaw) * 4.5 + 3.2,
        3.2,
        celebrator.z + 6.5
      );
      desiredLook.set(celebrator.x, 1.35, celebrator.z);
    } else if (phase === 'PENALTY' || phase === 'SHOOTOUT') {
      const dir = phase === 'SHOOTOUT' ? 1 : attackDir(restartTeam);
      const spotX = dir * (PITCH_HALF_W - PENALTY_SPOT_OFFSET);
      desiredPos.set(spotX - dir * 8.6, 3.6, 1.2);
      desiredLook.set(dir * PITCH_HALF_W, 1.35, 0);
    } else {
      // FIFA Tele Broadcast Camera (crisp close-to-action broadcast framing)
      const focusX = clamp(ball.x * 0.85, -30, 30);
      const focusZ = clamp(ball.z * 0.45, -10, 10);
      const boxZoom = Math.max(0, (Math.abs(ball.x) - 20) * 0.13);
      desiredPos.set(focusX * 0.94, 16.6 - boxZoom, 26.8 + focusZ * 0.58 - boxZoom * 0.85);
      desiredLook.set(focusX, 0.75, focusZ - 1.8);
    }

    const smooth = Math.min(1, dt * 5.4);
    camPos.lerp(desiredPos, smooth);
    camLook.lerp(desiredLook, smooth);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  }

  // 8. Active Player & Pass Target Turf Indicators
  function updatePitchIndicators(totalTime: number) {
    const active = players[activeIdx];
    if (active && !active.sentOff && phase !== 'PREMATCH') {
      activeRing.visible = true;
      activeRing.position.set(active.x, 0.026, active.z);
      activeRingMat.color.setHex(userTeam === 'ARG' ? 0x38bdf8 : 0xf43f5e);
      const pulse = 1 + Math.sin(totalTime * 7) * 0.06;
      activeRing.scale.setScalar(pulse);

      aimArrow.visible = true;
      aimArrow.position.set(
        active.x + Math.sin(active.yaw) * 0.92,
        0.03,
        active.z + Math.cos(active.yaw) * 0.92
      );
      aimArrow.rotation.z = -active.yaw;

      // Highlight intended pass receiver when user has ball
      if (ball.carrier === active && phase === 'LIVE') {
        const mv = getMoveVector();
        const rec = findBestTeammateForPass(active, mv.x, mv.z, false);
        if (rec) {
          targetRing.visible = true;
          targetRing.position.set(rec.x, 0.024, rec.z);
        } else {
          targetRing.visible = false;
        }
      } else {
        targetRing.visible = false;
      }
    } else {
      activeRing.visible = false;
      aimArrow.visible = false;
      targetRing.visible = false;
    }
  }

  // 9. Resize Observer & Render Loop
  const resizeObserver = new ResizeObserver(() => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  });
  resizeObserver.observe(container);

  let raf = 0;
  let disposed = false;
  let lastNow = performance.now();
  let hudAccum = 0;

  function emitHud() {
    const active = players[activeIdx] || players[0];
    const mins = Math.floor(matchSeconds / 60);
    const secs = Math.floor(matchSeconds % 60);
    const totalPoss = possTicksArg + possTicksFra;

    onHud({
      phase,
      userTeam,
      scoreArg,
      scoreFra,
      penArg,
      penFra,
      penRound,
      penUserTurn: restartTeam === userTeam,
      clockMinutes: mins,
      clockSeconds: secs,
      addedMinutes,
      half,
      paused,
      activePlayerName: active.spec.name,
      activePlayerNumber: active.spec.number,
      activePlayerRole: active.spec.role,
      activeTeam: active.team,
      stamina: active.stamina,
      shotPower: shotCharging ? shotCharge : 0,
      currentDribbleIndex: 9 + (selectedDribbleOffset % 20),
      currentDribbleName: ANIMATION_NAMES[9 + (selectedDribbleOffset % 20)],
      skillToast,
      banner,
      redCardsArg: players.filter((p) => p.team === 'ARG' && p.sentOff).length,
      redCardsFra: players.filter((p) => p.team === 'FRA' && p.sentOff).length,
      possessionArg: Math.round((possTicksArg / totalPoss) * 100),
      shotsArg,
      shotsFra,
      foulsArg,
      foulsFra,
      cornersArg,
      cornersFra,
      events: [...events],
      radarPlayers: players.map((p) => ({
        x: p.x / PITCH_HALF_W,
        z: p.z / PITCH_HALF_H,
        team: p.team,
        active: p.index === activeIdx,
        gk: p.spec.role === 'POR',
        sentOff: p.sentOff,
      })),
      radarBall: {
        x: clamp(ball.x / PITCH_HALF_W, -1.05, 1.05),
        z: clamp(ball.z / PITCH_HALF_H, -1.05, 1.05),
      },
    });
  }

  function loop(now: number) {
    if (disposed) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    const totalSec = now / 1000;

    if (!paused) {
      stepSimulation(dt);
      stadium.update(totalSec, netPulseLeft, netPulseRight);
      updateCamera(dt, totalSec);
      updatePitchIndicators(totalSec);
      renderer.render(scene, camera);
    }

    hudAccum += dt;
    if (hudAccum >= 0.08) {
      hudAccum = 0;
      emitHud();
    }
  }

  raf = requestAnimationFrame(loop);
  emitHud();

  // 10. Public Engine API for UI & GLB Export
  return {
    startMatch(team: TeamId = userTeam) {
      sound.unlock();
      userTeam = team;
      half = 1;
      matchSeconds = 0;
      addedMinutes = 2;
      scoreArg = 0;
      scoreFra = 0;
      shotsArg = 0;
      shotsFra = 0;
      foulsArg = 0;
      foulsFra = 0;
      cornersArg = 0;
      cornersFra = 0;
      possTicksArg = 1;
      possTicksFra = 1;
      events.length = 0;
      paused = false;
      for (const p of players) {
        p.yellowCards = 0;
        p.sentOff = false;
        p.stamina = 1;
      }
      setupKickoff('ARG');
      sound.whistle('long');
      showBanner(
        '¡COMIENZA EL PARTIDO!',
        'Argentina vs Francia • Reglas Oficiales FIFA',
        'gold',
        2.8,
        'ball'
      );
      emitHud();
    },

    startSecondHalf() {
      sound.unlock();
      paused = false;
      setupKickoff('FRA');
      sound.whistle('long');
      showBanner('SEGUNDO TIEMPO', 'Cambio de cancha • ¡45 minutos finales!', 'gold', 2.6, 'whistle');
      emitHud();
    },

    setUserTeam(team: TeamId) {
      userTeam = team;
      selectBestUserPlayer(true);
      emitHud();
    },

    setPaused(p: boolean) {
      paused = p;
      emitHud();
    },

    setDribbleSkill(offset: number) {
      selectedDribbleOffset = ((offset % 20) + 20) % 20;
      emitHud();
    },

    triggerVirtualMove(x: number, y: number, sprint: boolean) {
      virtualInput.x = x;
      virtualInput.y = y;
      virtualInput.sprint = sprint;
    },

    triggerAction(kind: 'pass' | 'lob' | 'shootDown' | 'shootUp' | 'skill' | 'switch') {
      sound.unlock();
      const map: Record<string, [string, 'down' | 'up']> = {
        pass: ['Space', 'down'],
        lob: ['KeyC', 'down'],
        shootDown: ['KeyF', 'down'],
        shootUp: ['KeyF', 'up'],
        skill: ['KeyE', 'down'],
        switch: ['KeyQ', 'down'],
      };
      const [code, dir] = map[kind];
      const fake = { code, repeat: false, preventDefault() {} } as KeyboardEvent;
      if (dir === 'down') onKeyDown(fake);
      else onKeyUp(fake);
    },

    async exportPlayerGlb(spec: PlayerSpec): Promise<Blob> {
      const rig = createPlayerRig(spec, 'high');
      const exportScene = new T.Scene();
      const exportBall = createMundialBall(20);
      exportBall.position.set(0.24, 0.11, 0.66);
      exportScene.add(rig.mesh, exportBall);

      // Reconstruct 2D pose array from CPP_POSES Float32Array
      const poses2D: number[][] = [];
      const totalRows = CPP_POSES.length / FLOATS_PER_FRAME;
      for (let r = 0; r < totalRows; r++) {
        poses2D.push(
          Array.from(CPP_POSES.subarray(r * FLOATS_PER_FRAME, (r + 1) * FLOATS_PER_FRAME))
        );
      }
      const clips = buildAnimationClips(poses2D, FRAMES_PER_CLIP, true);
      const buf = await new GLTFExporter().parseAsync(exportScene, {
        binary: true,
        animations: clips,
      });
      return new Blob([buf as ArrayBuffer], { type: 'model/gltf-binary' });
    },

    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

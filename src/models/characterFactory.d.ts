import * as T from 'three';

export interface RigInstance {
  root: T.Group;
  mesh: T.SkinnedMesh;
  bones: T.Bone[];
  boneMap: Record<string, T.Bone>;
}

export function createMundialBall(subdivisions?: number): T.Mesh;
export function createPlayerRig(spec: any, detail?: 'high' | 'match'): RigInstance;
export function applyPoseFrame(
  boneMap: Record<string, T.Bone>,
  frame: number[] | Float32Array,
  blend?: number,
  lockRootXZ?: boolean
): void;
export function buildAnimationClips(
  poses: number[][],
  framesPerClip?: number,
  includeBall?: boolean
): T.AnimationClip[];

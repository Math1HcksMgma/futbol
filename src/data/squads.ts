import {
  ARGENTINA_SQUAD as ARG_RAW,
  FRANCE_SQUAD as FRA_RAW,
  ANIMATION_NAMES as ANIM_RAW,
  DRIBBLE_NAMES as DRIB_RAW,
} from './squadsData.js';

export type TeamId = 'ARG' | 'FRA';
export type KitType = 'arg' | 'arg_gk' | 'fra' | 'fra_gk' | 'ref';
export type HairStyle =
  | 'messi'
  | 'short'
  | 'fade'
  | 'buzz'
  | 'tupe'
  | 'wavy'
  | 'curly'
  | 'dreads'
  | 'longDreads';
export type BeardStyle = 'messi' | 'full' | 'light' | 'goatee' | 'none';

export interface PlayerStats {
  pace: number;
  shot: number;
  pass: number;
  dribble: number;
  defend: number;
}

export interface PlayerSpec {
  id: string;
  team: TeamId;
  number: number;
  name: string;
  fullName: string;
  role: string;
  kit: KitType;
  gloves: boolean;
  captain: boolean;
  height: number;
  skin: number;
  hairStyle: HairStyle;
  hairColor: number;
  beardStyle: BeardStyle;
  beardColor: number;
  sleeves: 'short' | 'long';
  boots: number;
  stats: PlayerStats;
  skillIndex: number;
  formation: [number, number];
}

export const ANIMATION_NAMES: string[] = ANIM_RAW;
export const DRIBBLE_NAMES: string[] = DRIB_RAW;
export const ARGENTINA_SQUAD: PlayerSpec[] = ARG_RAW as PlayerSpec[];
export const FRANCE_SQUAD: PlayerSpec[] = FRA_RAW as PlayerSpec[];
export const ALL_PLAYERS: PlayerSpec[] = [...ARGENTINA_SQUAD, ...FRANCE_SQUAD];

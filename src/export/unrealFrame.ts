import type { Vec2 } from '../geo/types';

/**
 * Repère Unreal (main gauche, Z vers le haut, centimètres) : X = est, Y = sud, Z = altitude − z0.
 * L'origine plane est celle du repère de la scène web (premier point du tronçon), z0 une altitude de référence.
 */
export function createUnrealFrame(originL93: Vec2, z0: number) {
  const [e0, n0] = originL93;
  const r = (v: number) => Math.round(v * 1e6) / 1e6 + 0; // + 0 : pas de « −0 »
  return {
    originL93, z0,
    fromL93: (e: number, n: number, h: number): [number, number, number] => [r((e - e0) * 100), r(-(n - n0) * 100), r((h - z0) * 100)],
    /** Repère de la scène web : x = est (m), y = altitude absolue (m), z = sud (m). */
    fromScene: (x: number, y: number, z: number): [number, number, number] => [r(x * 100), r(z * 100), r((y - z0) * 100)],
  };
}
export type UnrealFrame = ReturnType<typeof createUnrealFrame>;

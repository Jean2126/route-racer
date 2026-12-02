import RAPIER from '@dimforge/rapier3d-compat';
import type { MeshData } from '../mesh/meshData';

export const PHYSICS_DT = 1 / 240;
export const MAX_STEPS_PER_FRAME = 8;
const EPS = 1e-9;

export class PhysicsWorld {
  readonly world: RAPIER.World;
  private acc = 0;

  constructor(readonly rapier: typeof RAPIER) {
    this.world = new rapier.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = PHYSICS_DT;
  }

  addTrimesh(mesh: MeshData, friction: number): RAPIER.Collider {
    const desc = this.rapier.ColliderDesc.trimesh(mesh.positions, mesh.indices).setFriction(friction);
    return this.world.createCollider(desc);
  }

  /**
   * @param tile heights[r * nx + c] : c vers +X (est), r vers +Z (sud).
   * @param origin position locale du nœud (r = 0, c = 0).
   * @param size étendue [X, Z] en mètres.
   */
  addHeightfield(tile: { heights: Float32Array; nx: number; nz: number }, origin: [number, number, number], size: [number, number]): RAPIER.Collider {
    const { heights, nx, nz } = tile;
    // Rapier : matrice colonne-majeure, lignes le long de Z, colonnes le long de X, centrée sur l'origine.
    const cm = new Float32Array(nx * nz);
    for (let r = 0; r < nz; r++) for (let c = 0; c < nx; c++) cm[c * nz + r] = heights[r * nx + c];
    const desc = this.rapier.ColliderDesc.heightfield(nz - 1, nx - 1, cm, { x: size[0], y: 1, z: size[1] })
      .setTranslation(origin[0] + size[0] / 2, origin[1], origin[2] + size[1] / 2)
      .setFriction(1);
    return this.world.createCollider(desc);
  }

  /** Avance à pas fixe ; au-delà de 8 pas, le temps restant est abandonné. */
  advance(frameDt: number, onStep: (dt: number) => void): number {
    this.acc += frameDt;
    let steps = 0;
    while (this.acc >= PHYSICS_DT - EPS && steps < MAX_STEPS_PER_FRAME) {
      onStep(PHYSICS_DT);
      this.world.step();
      this.acc -= PHYSICS_DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.acc = 0;
    return steps;
  }
}

export async function createPhysicsWorld(): Promise<PhysicsWorld> {
  await RAPIER.init();
  return new PhysicsWorld(RAPIER);
}

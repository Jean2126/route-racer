/**
 * Qualité adaptative : mesure la cadence sur des fenêtres de 2 s et ajuste la résolution de rendu
 * (puis les ombres) pour viser au moins 45 images/s, sans osciller (zone neutre 45-58).
 */
export class QualityController {
  pixelRatio: number;
  shadows: 'high' | 'low' = 'high';
  private time = 0;
  private frames = 0;

  constructor(private readonly maxRatio: number, private readonly minRatio = 0.6) {
    this.pixelRatio = maxRatio;
  }

  /** @returns true si un réglage a changé. */
  frame(dt: number): boolean {
    if (dt > 0.25) return false; // image isolée (chargement, onglet masqué) : ignorée
    this.time += dt;
    this.frames++;
    if (this.time < 2) return false;
    const fps = this.frames / this.time;
    this.time = 0;
    this.frames = 0;
    if (fps < 45) {
      if (this.pixelRatio > this.minRatio + 1e-9) { this.pixelRatio = Math.max(this.minRatio, +(this.pixelRatio - 0.15).toFixed(3)); return true; }
      if (this.shadows === 'high') { this.shadows = 'low'; return true; }
    } else if (fps > 58) {
      if (this.shadows === 'low') { this.shadows = 'high'; return true; }
      if (this.pixelRatio < this.maxRatio - 1e-9) { this.pixelRatio = Math.min(this.maxRatio, +(this.pixelRatio + 0.1).toFixed(3)); return true; }
    }
    return false;
  }
}

import { formatGear, formatTime } from './format';

export const ATTRIBUTION = '© IGN – BD TOPO, RGE ALTI, BD ORTHO';

export type HudState = {
  speedKmh: number; gear: number; auto: boolean; rpm: number; redline: number;
  elapsed: number; best: number | null; state: 'ready' | 'running' | 'finished'; fps: number; missedCheckpoint: boolean;
  /** Charge de rendu de l'image précédente (triangles, appels de dessin). */
  load?: { triangles: number; calls: number };
};

export function createHud(root: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'hud';
  el.innerHTML = `
    <div class="hud-time"><div class="hud-elapsed">0:00.000</div><div class="hud-best"></div><div class="hud-msg"></div></div>
    <div class="hud-dash">
      <div class="hud-rpm"><div class="hud-rpm-bar"></div></div>
      <div class="hud-row"><span class="hud-speed">0</span><span class="hud-unit">km/h</span><span class="hud-gear">N</span></div>
    </div>
    <div class="hud-attr">${ATTRIBUTION}</div>
    <div class="hud-fps"></div>`;
  root.appendChild(el);
  const q = (c: string) => el.querySelector(c) as HTMLElement;
  const [elapsed, best, msg, bar, speed, gear, fps] = ['.hud-elapsed', '.hud-best', '.hud-msg', '.hud-rpm-bar', '.hud-speed', '.hud-gear', '.hud-fps'].map(q);
  return {
    update(s: HudState) {
      elapsed.textContent = formatTime(s.elapsed);
      best.textContent = s.best === null ? '' : `Meilleur : ${formatTime(s.best)}`;
      msg.textContent = s.state === 'ready' ? 'Accélérez pour partir' : s.state === 'finished' ? 'Arrivée !'
        : s.missedCheckpoint ? 'Point de passage manqué — R pour y revenir' : '';
      bar.style.width = `${Math.min(100, (s.rpm / s.redline) * 100)}%`;
      bar.classList.toggle('hot', s.rpm > s.redline * 0.9);
      speed.textContent = String(Math.round(Math.abs(s.speedKmh)));
      gear.textContent = formatGear(s.gear, s.auto);
      fps.textContent = `${Math.round(s.fps)} i/s` + (s.load ? ` · ${(s.load.triangles / 1e6).toFixed(2)} M triangles · ${s.load.calls} appels` : '');
    },
    dispose() { el.remove(); },
  };
}

/** m:ss.mmm */
export function formatTime(sec: number): string {
  const ms = Math.round(sec * 1000);
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000), r = ms % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

export function formatGear(gear: number, auto: boolean): string {
  if (gear < 0) return 'R';
  if (gear === 0) return 'N';
  return auto ? `A${gear}` : String(gear);
}

/** « lon,lat;lon,lat;… » → points (au moins 2), sinon null. */
export function parsePointsParam(v: string | null): [number, number][] | null {
  if (!v) return null;
  const pts = v.split(';').map((p) => p.split(',').map(Number));
  if (pts.length < 2 || pts.some((p) => p.length !== 2 || p.some((n) => !Number.isFinite(n)))) return null;
  return pts as [number, number][];
}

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

import type { DriverInput } from '../physics/vehicle';

type AnalogBinding = { type: 'axis' | 'button'; index: number; invert: boolean };
export type GamepadMapping = {
  steerAxis: number;
  throttle: AnalogBinding;
  brake: AnalogBinding;
  clutch: AnalogBinding | null;
  handbrake: number;
  shiftUp: number;
  shiftDown: number;
};
export type InputFrame = DriverInput & { camera: boolean; reset: boolean; pause: boolean };

export const DEFAULT_MAPPING: GamepadMapping = {
  steerAxis: 0,
  throttle: { type: 'button', index: 7, invert: false },
  brake: { type: 'button', index: 6, invert: false },
  clutch: null,
  handbrake: 0,
  shiftUp: 5,
  shiftDown: 4,
};

const STORAGE_KEY = 'rr.gamepadMapping';
const DEADZONE = 0.03;
const STEER_RATE = 2.5, STEER_RETURN = 4, PEDAL_RATE = 5, PEDAL_RELEASE = 10;
const KEYS = {
  throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'], shiftUp: ['KeyE'], shiftDown: ['KeyQ'], toggleAuto: ['KeyM', 'Semicolon'], camera: ['KeyC'], reset: ['KeyR'], pause: ['Escape'],
};
type EdgeAction = 'shiftUp' | 'shiftDown' | 'toggleAuto' | 'camera' | 'reset' | 'pause';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const approach = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

export class InputManager {
  mapping: GamepadMapping;
  private keys = new Set<string>();
  private prevEdges = new Set<string>();
  private kSteer = 0;
  private kThrottle = 0;
  private kBrake = 0;
  private assign: { action: keyof GamepadMapping; onDone: () => void; axes?: number[]; buttons?: boolean[] } | null = null;

  constructor(
    target: EventTarget,
    private readonly getGamepads: () => (Gamepad | null)[] = () => (typeof navigator !== 'undefined' ? navigator.getGamepads() : []),
    private readonly storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null,
  ) {
    target.addEventListener('keydown', (e) => this.keys.add((e as KeyboardEvent).code));
    target.addEventListener('keyup', (e) => this.keys.delete((e as KeyboardEvent).code));
    target.addEventListener('blur', () => this.keys.clear());
    let saved: Partial<GamepadMapping> = {};
    try { saved = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? '{}'); } catch { /* mapping corrompu : défaut */ }
    this.mapping = { ...DEFAULT_MAPPING, ...saved };
  }

  /** Action en cours d'affectation, ou null. */
  get assigning(): keyof GamepadMapping | null { return this.assign?.action ?? null; }

  resetMapping(): void {
    this.mapping = { ...DEFAULT_MAPPING };
    this.storage?.removeItem(STORAGE_KEY);
  }

  describe(action: keyof GamepadMapping): string {
    const v = this.mapping[action];
    if (v === null) return '—';
    if (typeof v === 'number') return action === 'steerAxis' ? `Axe ${v}` : `Bouton ${v}`;
    return v.type === 'axis' ? `Axe ${v.index}${v.invert ? ' (inversé)' : ''}` : `Bouton ${v.index}`;
  }

  /** La prochaine variation d'axe > 0,5 ou pression de bouton est affectée à l'action. */
  startAssign(action: keyof GamepadMapping, onDone: () => void): void {
    this.assign = { action, onDone };
  }

  private pad(): Gamepad | null {
    return this.getGamepads().find((g) => g && g.connected) ?? null;
  }

  private analog(g: Gamepad, b: AnalogBinding): number {
    if (b.type === 'button') return g.buttons[b.index]?.value ?? 0;
    const a = g.axes[b.index] ?? 0;
    return clamp(b.invert ? -a : a, 0, 1);
  }

  private doAssign(g: Gamepad): void {
    const as = this.assign!;
    if (!as.axes) { as.axes = [...g.axes]; as.buttons = g.buttons.map((b) => b.pressed); return; }
    let binding: AnalogBinding | null = null;
    g.axes.forEach((a, i) => { if (!binding && Math.abs(a - as.axes![i]) > 0.5) binding = { type: 'axis', index: i, invert: a < as.axes![i] }; });
    g.buttons.forEach((b, i) => { if (!binding && b.pressed && !as.buttons![i]) binding = { type: 'button', index: i, invert: false }; });
    if (!binding) return;
    const found: AnalogBinding = binding;
    const m = this.mapping as Record<string, unknown>;
    m[as.action] = as.action === 'throttle' || as.action === 'brake' || as.action === 'clutch' ? found : found.index;
    this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.mapping));
    this.assign = null;
    as.onDone();
  }

  poll(dt: number, speed: number): InputFrame {
    const g = this.pad();
    if (g && this.assign) this.doAssign(g);
    const down = (codes: string[]) => codes.some((c) => this.keys.has(c));

    // Clavier
    const dir = (down(KEYS.right) ? 1 : 0) - (down(KEYS.left) ? 1 : 0);
    this.kSteer = dir !== 0 ? approach(this.kSteer, dir, STEER_RATE * dt) : approach(this.kSteer, 0, STEER_RETURN * dt);
    this.kThrottle = approach(this.kThrottle, down(KEYS.throttle) ? 1 : 0, (down(KEYS.throttle) ? PEDAL_RATE : PEDAL_RELEASE) * dt);
    this.kBrake = approach(this.kBrake, down(KEYS.brake) ? 1 : 0, (down(KEYS.brake) ? PEDAL_RATE : PEDAL_RELEASE) * dt);
    const limit = 1 - 0.8 * clamp((speed * 3.6) / 150, 0, 1);
    let steer = this.kSteer * limit, throttle = this.kThrottle, brake = this.kBrake;
    let handbrake = down(KEYS.handbrake) ? 1 : 0, clutch: number | null = null;
    const edges = new Set<string>();
    for (const a of ['shiftUp', 'shiftDown', 'toggleAuto', 'camera', 'reset', 'pause'] as EdgeAction[]) if (down(KEYS[a])) edges.add(a);

    // Manette / volant (prioritaire dès qu'elle est utilisée)
    if (g && !this.assign) {
      const m = this.mapping;
      const ax = g.axes[m.steerAxis] ?? 0;
      const gSteer = Math.abs(ax) < DEADZONE ? 0 : ax;
      const gThrottle = this.analog(g, m.throttle), gBrake = this.analog(g, m.brake);
      if (gSteer !== 0 || gThrottle > 0.02 || gBrake > 0.02) { steer = gSteer; throttle = gThrottle; brake = gBrake; }
      if (m.clutch) clutch = this.analog(g, m.clutch);
      if (g.buttons[m.handbrake]?.pressed) handbrake = 1;
      if (g.buttons[m.shiftUp]?.pressed) edges.add('shiftUp');
      if (g.buttons[m.shiftDown]?.pressed) edges.add('shiftDown');
    }

    const rising = (a: EdgeAction) => edges.has(a) && !this.prevEdges.has(a);
    const frame: InputFrame = {
      steer: clamp(steer, -1, 1), throttle, brake, handbrake, clutch,
      shiftUp: rising('shiftUp'), shiftDown: rising('shiftDown'), toggleAuto: rising('toggleAuto'),
      camera: rising('camera'), reset: rising('reset'), pause: rising('pause'),
    };
    this.prevEdges = edges;
    return frame;
  }
}

type Edges = { shiftUp: boolean; shiftDown: boolean; toggleAuto: boolean };

/** Garde les fronts (rapports, auto/manuel) jusqu'à ce qu'un pas de physique les consomme. */
export class EdgeLatch {
  private e: Edges = { shiftUp: false, shiftDown: false, toggleAuto: false };
  add(f: Edges): void {
    this.e = { shiftUp: this.e.shiftUp || f.shiftUp, shiftDown: this.e.shiftDown || f.shiftDown, toggleAuto: this.e.toggleAuto || f.toggleAuto };
  }
  take(): Edges {
    const e = this.e;
    this.e = { shiftUp: false, shiftDown: false, toggleAuto: false };
    return e;
  }
}

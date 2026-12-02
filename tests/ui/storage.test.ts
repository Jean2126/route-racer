import { safeStorage } from '../../src/ui/storage';

test('stockage local refusé (page en cadre isolé) → repli en mémoire', () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });
  try {
    const s = safeStorage();
    s.setItem('a', '1');
    expect(s.getItem('a')).toBe('1');
    s.removeItem('a');
    expect(s.getItem('a')).toBeNull();
  } finally {
    if (desc) Object.defineProperty(globalThis, 'localStorage', desc); else delete (globalThis as Record<string, unknown>).localStorage;
  }
});

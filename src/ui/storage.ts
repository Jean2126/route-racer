/** localStorage si disponible, sinon stockage en mémoire (cadres isolés, navigation privée stricte). */
export function safeStorage(): Storage {
  try {
    const ls = globalThis.localStorage;
    const k = '__rr_test__';
    ls.setItem(k, '1');
    ls.removeItem(k);
    return ls;
  } catch {
    const m = new Map<string, string>();
    return {
      get length() { return m.size; },
      clear: () => m.clear(),
      key: (i: number) => [...m.keys()][i] ?? null,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => { m.set(k, String(v)); },
      removeItem: (k: string) => { m.delete(k); },
    };
  }
}

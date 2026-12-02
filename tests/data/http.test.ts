import { ignFetch, IgnError } from '../../src/data/ign/http';

const noSleep = async () => {};
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

test('reprend après deux 429 puis réussit', async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls++;
    return calls <= 2 ? new Response('', { status: 429 }) : ok({ a: 1 });
  }) as typeof fetch;
  const r = await ignFetch('https://x/1', 'json', { fetchImpl, sleep: noSleep });
  expect(r).toEqual({ a: 1 });
  expect(calls).toBe(3);
});

test('cinq échecs → IgnError', async () => {
  let calls = 0;
  const fetchImpl = (async () => { calls++; return new Response('', { status: 503 }); }) as typeof fetch;
  await expect(ignFetch('https://x/2', 'json', { fetchImpl, sleep: noSleep })).rejects.toBeInstanceOf(IgnError);
  expect(calls).toBe(5);
});

test('erreur réseau puis succès', async () => {
  let calls = 0;
  const fetchImpl = (async () => { if (++calls === 1) throw new TypeError('net'); return ok(1); }) as typeof fetch;
  expect(await ignFetch('https://x/3', 'json', { fetchImpl, sleep: noSleep })).toBe(1);
});

test('jamais plus de 6 requêtes simultanées', async () => {
  let inFlight = 0, max = 0;
  const fetchImpl = (async () => {
    inFlight++; max = Math.max(max, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight--;
    return ok(0);
  }) as typeof fetch;
  await Promise.all(Array.from({ length: 20 }, (_, i) => ignFetch(`https://x/c${i}`, 'json', { fetchImpl, sleep: noSleep })));
  expect(max).toBe(6);
});

test('arrayBuffer', async () => {
  const fetchImpl = (async () => new Response(new Uint8Array([1, 2, 3]))) as typeof fetch;
  const buf = (await ignFetch('https://x/b', 'arrayBuffer', { fetchImpl })) as ArrayBuffer;
  expect(new Uint8Array(buf)).toEqual(new Uint8Array([1, 2, 3]));
});

test('fetchImpl injecté (démo, tests) : le cache des vraies données n\'est ni lu ni écrit', async () => {
  const puts: string[] = [];
  const fakeCache = { match: async () => new Response(JSON.stringify('depuis le cache')), put: async (u: string) => { puts.push(u); } };
  (globalThis as Record<string, unknown>).caches = { open: async () => fakeCache };
  try {
    const fetchImpl = (async () => new Response(JSON.stringify('réseau'))) as typeof fetch;
    expect(await ignFetch('https://x/cache', 'json', { fetchImpl })).toBe('réseau');
    expect(puts).toEqual([]);
    expect(await ignFetch('https://x/cache2', 'json')).toBe('depuis le cache'); // sans injection : cache utilisé
  } finally {
    delete (globalThis as Record<string, unknown>).caches;
  }
});

export class IgnError extends Error {
  constructor(message: string, public readonly url: string) {
    super(message);
    this.name = 'IgnError';
  }
}

type Kind = 'json' | 'arrayBuffer' | 'blob';
export type IgnFetchOptions = {
  fetchImpl?: typeof fetch;
  /** Injectable pour les tests. */
  sleep?: (ms: number) => Promise<void>;
};

const MAX_CONCURRENT = 6;
const RETRY_DELAYS_MS = [500, 1000, 2000, 4000];
const CACHE_NAME = 'rr-ign-v1';

let inFlight = 0;
const waiting: (() => void)[] = [];

async function acquire(): Promise<void> {
  if (inFlight < MAX_CONCURRENT) { inFlight++; return; }
  await new Promise<void>((resolve) => waiting.push(resolve));
}
function release(): void {
  const next = waiting.shift();
  if (next) next(); else inFlight--;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function readBody(res: Response, kind: Kind): Promise<unknown> {
  if (kind === 'json') return res.json();
  if (kind === 'arrayBuffer') return res.arrayBuffer();
  return res.blob();
}

async function openCache(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(CACHE_NAME);
  } catch {
    return null;
  }
}

/** Requête IGN : cache navigateur, 6 requêtes simultanées max, reprises sur 429 / 5xx / réseau. */
export async function ignFetch(url: string, kind: Kind, opts: IgnFetchOptions = {}): Promise<unknown> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? defaultSleep;
  // Un fetchImpl injecté (mode démo, tests) ne doit pas polluer le cache des vraies données IGN.
  const cache = opts.fetchImpl ? null : await openCache();
  const cached = await cache?.match(url);
  if (cached) return readBody(cached, kind);

  await acquire();
  try {
    let lastError = '';
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      if (attempt > 0) await sleep(RETRY_DELAYS_MS[attempt - 1]);
      let res: Response;
      try {
        res = await fetchImpl(url);
      } catch (e) {
        lastError = `erreur réseau (${(e as Error).message})`;
        continue;
      }
      if (res.ok) {
        if (cache) await cache.put(url, res.clone()).catch(() => {});
        return readBody(res, kind);
      }
      lastError = `HTTP ${res.status}`;
      if (res.status !== 429 && res.status < 500) break;
    }
    throw new IgnError(`Service IGN indisponible : ${lastError}`, url);
  } finally {
    release();
  }
}

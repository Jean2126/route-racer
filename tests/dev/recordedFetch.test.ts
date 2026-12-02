import { createRecordedFetch, recordingKey } from '../../src/dev/recordedFetch';

test('rejoue les réponses enregistrées, 404 sinon', async () => {
  const served: string[] = [];
  const loader = (async (u: string) => {
    served.push(u);
    if (u === 'demo/manifest.json')
      return Response.json({ points: [[6, 45], [6.1, 45.1]], entries: { [recordingKey('https://data.geopf.fr/a?x=1')]: 'r0.bin' } });
    if (u === 'demo/r0.bin') return new Response('ok');
    return new Response('', { status: 404 });
  }) as typeof fetch;
  const rec = await createRecordedFetch('demo/', loader);
  expect(rec.points).toEqual([[6, 45], [6.1, 45.1]]);
  expect(await (await rec.fetchImpl('https://data.geopf.fr/a?x=1')).text()).toBe('ok');
  expect((await rec.fetchImpl('https://data.geopf.fr/inconnu')).status).toBe(404);
  expect(served).toEqual(['demo/manifest.json', 'demo/r0.bin']);
});

test('clé d\'enregistrement stable', () => {
  expect(recordingKey('https://x/a?b=1')).toBe(recordingKey('https://x/a?b=1'));
  expect(recordingKey('https://x/a?b=1')).not.toBe(recordingKey('https://x/a?b=2'));
});

import { encodeTerrarium } from '../../src/dev/terrarium';

test('tuile d\'altitude stockée en PNG : rendue en BIL float32 little-endian', async () => {
  const z = new Float32Array([100, 200.5, 300.25, 400]);
  const loader = (async (u: string) => u.endsWith('manifest.json')
    ? Response.json({ points: [], entries: { [recordingKey('https://x/ELEVATION')]: 'r0.png' } })
    : new Response('png')) as typeof fetch;
  const rec = await createRecordedFetch('d/', loader, async () => encodeTerrarium(z));
  const buf = await (await rec.fetchImpl('https://x/ELEVATION')).arrayBuffer();
  const dv = new DataView(buf);
  expect([0, 1, 2, 3].map((i) => dv.getFloat32(i * 4, true))).toEqual([100, 200.5, 300.25, 400]);
});

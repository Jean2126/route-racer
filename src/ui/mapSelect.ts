import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre déduit l'adresse de son worker de celle de son module, que Vite modifie : on la fournit regroupée.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import type { LngLat } from '../geo/types';
import { fetchRoute } from '../data/ign/route';
import { ROUTE_MAX_LENGTH_M } from '../data/ign/roadSegments';
import { openGamepadSettings } from './gamepadSettings';

const PLAN_IGN =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2' +
  '&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png';

export function mountMapSelect(el: HTMLElement, onConfirm: (points: LngLat[]) => void) {
  el.innerHTML = `<div class="map"></div>
    <div class="panel map-panel">
      <h1>Route Racer</h1>
      <p>Cliquez le départ, d'éventuels points de passage, puis l'arrivée.</p>
      <div class="info">Aucun point</div>
      <div class="buttons"><button class="undo">Annuler le dernier point</button><button class="clear">Effacer</button>
      <button class="go primary" disabled>Générer</button></div>
      <div class="buttons pad-row"><button class="pad">Manette / volant…</button></div>
    </div>`;
  const map = new maplibregl.Map({
    container: el.querySelector('.map') as HTMLElement,
    style: {
      version: 8,
      sources: { ign: { type: 'raster', tiles: [PLAN_IGN], tileSize: 256, attribution: '© IGN' } },
      layers: [{ id: 'ign', type: 'raster', source: 'ign' }],
    },
    center: [2.5, 46.6],
    zoom: 5.3,
  });
  const points: LngLat[] = [];
  const markers: maplibregl.Marker[] = [];
  let coords: LngLat[] = [];
  let length = 0;
  let requestId = 0;
  const info = el.querySelector('.info') as HTMLElement, go = el.querySelector('.go') as HTMLButtonElement;

  const drawLine = () => {
    const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coords } };
    const src = map.getSource('route') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data);
    else if (map.isStyleLoaded()) {
      map.addSource('route', { type: 'geojson', data });
      map.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': '#d7263d', 'line-width': 5 } });
    }
  };

  const refresh = async () => {
    markers.forEach((m, i) => m.getElement().style.setProperty('--c', i === 0 ? '#1b998b' : i === markers.length - 1 ? '#d7263d' : '#f46036'));
    go.disabled = true;
    coords = []; length = 0; drawLine();
    if (points.length < 2) { info.textContent = points.length ? 'Départ placé' : 'Aucun point'; return; }
    const id = ++requestId;
    info.textContent = 'Calcul de l\'itinéraire…';
    try {
      const r = await fetchRoute(points);
      if (id !== requestId) return;
      coords = r.coords; length = r.distance; drawLine();
      const km = (length / 1000).toFixed(1).replace('.', ',');
      const tooLong = length > ROUTE_MAX_LENGTH_M;
      info.textContent = tooLong ? `Tronçon trop long (${km} km, max 10 km)` : `Longueur : ${km} km`;
      go.disabled = tooLong;
    } catch (e) {
      if (id === requestId) info.textContent = `Itinéraire indisponible : ${(e as Error).message}`;
    }
  };

  map.on('click', (e) => {
    points.push([e.lngLat.lng, e.lngLat.lat]);
    const dot = document.createElement('div');
    dot.className = 'marker';
    markers.push(new maplibregl.Marker({ element: dot }).setLngLat(e.lngLat).addTo(map));
    void refresh();
  });
  (el.querySelector('.undo') as HTMLElement).onclick = () => { points.pop(); markers.pop()?.remove(); void refresh(); };
  (el.querySelector('.clear') as HTMLElement).onclick = () => { points.length = 0; markers.splice(0).forEach((m) => m.remove()); void refresh(); };
  go.onclick = () => onConfirm([...points]);
  (el.querySelector('.pad') as HTMLElement).onclick = () => openGamepadSettings(el);

  return { dispose() { map.remove(); el.innerHTML = ''; } };
}

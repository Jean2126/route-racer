import { buildingsClearOfRoad } from '../../src/decor/clearRoad';
import { trackLocator } from '../../src/terrain/terrainTile';
import { createLocalFrame } from '../../src/geo/projection';
import { straightTrack } from '../mesh/helpers';
import type { Building } from '../../src/data/ign/buildings';

const b = (id: string, footprint: [number, number][]): Building => ({ id, footprint, height: 4, roofRise: 0, usage: 'Annexe' });

test('bâtiments chevauchant la chaussée écartés (passages couverts, auvents), les autres gardés', () => {
  // route vers l'est, axe en y_L93 = 0 (repère local d'origine [0, 0]), largeur 6
  const track = straightTrack(200, 6);
  const keep = buildingsClearOfRoad([
    b('sur-la-route', [[50, -10], [60, -10], [60, 10], [50, 10]]), // enjambe toute la chaussée, aucun sommet dessus
    b('mord-le-bord', [[100, 2], [110, 2], [110, 12], [100, 12]]), // empiète d'1 m sur la chaussée
    b('a-cote', [[140, 6], [150, 6], [150, 16], [140, 16]]), // à 3 m du bord
  ], trackLocator(track), createLocalFrame([0, 0]), track);
  expect(keep.map((x) => x.id)).toEqual(['a-cote']);
});

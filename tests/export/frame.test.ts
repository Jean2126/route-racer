import { createUnrealFrame } from '../../src/export/unrealFrame';

test('L93 → Unreal : centimètres, X = est, Y = sud, Z = haut (repère main gauche)', () => {
  const f = createUnrealFrame([939_000, 6_445_000], 700);
  expect(f.fromL93(939_010, 6_445_000, 700)).toEqual([1000, 0, 0]); // 10 m à l'est
  expect(f.fromL93(939_000, 6_445_020, 700)).toEqual([0, -2000, 0]); // 20 m au nord → Y négatif
  expect(f.fromL93(939_000, 6_445_000, 712.5)).toEqual([0, 0, 1250]);
  // repère local de la scène web (x = est, y = altitude absolue, z = sud), même origine plane
  expect(f.fromScene(10, 712.5, 20)).toEqual([1000, 2000, 1250]);
});

import { yawFromHeading } from '../../src/export/exportUnreal';
import { headingFromDirection } from '../../src/physics/vehicle';

test('cap de la scène → lacet Unreal (0° = est, 90° = sud)', () => {
  expect(yawFromHeading(headingFromDirection(1, 0))).toBeCloseTo(0, 6); // vers l'est
  expect(yawFromHeading(headingFromDirection(0, 1))).toBeCloseTo(90, 6); // vers le sud (+Y Unreal)
  expect(yawFromHeading(headingFromDirection(0, -1))).toBeCloseTo(-90, 6); // vers le nord
});

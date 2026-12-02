import { formatTime, formatGear } from '../../src/ui/format';

test('formatTime', () => {
  expect(formatTime(83.4567)).toBe('1:23.457');
  expect(formatTime(5)).toBe('0:05.000');
  expect(formatTime(0.9996)).toBe('0:01.000');
  expect(formatTime(600)).toBe('10:00.000');
});

test('formatGear', () => {
  expect(formatGear(-1, false)).toBe('R');
  expect(formatGear(0, false)).toBe('N');
  expect(formatGear(3, false)).toBe('3');
  expect(formatGear(3, true)).toBe('A3');
});

import { parsePointsParam } from '../../src/ui/format';

test('paramètre ?points=lon,lat;lon,lat', () => {
  expect(parsePointsParam('6.0335,45.0601;6.0545,45.0705')).toEqual([[6.0335, 45.0601], [6.0545, 45.0705]]);
  expect(parsePointsParam('6.03,45.06')).toBeNull(); // un seul point
  expect(parsePointsParam('abc;1,2')).toBeNull();
  expect(parsePointsParam(null)).toBeNull();
});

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

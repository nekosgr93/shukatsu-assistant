import { describe, expect, it } from 'vitest';
import { placeInDay } from './layout';

describe('placeInDay', () => {
  it('clips an event that crosses midnight', () => {
    expect(placeInDay('2026-12-09T23:00', '2026-12-10T01:00')).toEqual({ day: '2026-12-09', startMin: 1380, endMin: 1440 });
  });

  it('places a normal event', () => {
    expect(placeInDay('2026-12-09T10:00', '2026-12-09T11:30')).toEqual({ day: '2026-12-09', startMin: 600, endMin: 690 });
  });
});

import { describe, expect, it } from 'vitest';
import { layoutDay, placeInDay } from './layout';

const ev = (id: string, startMin: number, endMin: number) => ({ id, startMin, endMin });

describe('layoutDay', () => {
  it('splits overlapping events', () => {
    const m = layoutDay([ev('a', 600, 660), ev('b', 630, 690)]);
    expect(m.get('a')).toEqual({ col: 0, cols: 2 });
    expect(m.get('b')).toEqual({ col: 1, cols: 2 });
  });

  it('does not treat touching events as overlapping', () => {
    const m = layoutDay([ev('a', 600, 660), ev('b', 660, 720)]);
    expect(m.get('a')).toEqual({ col: 0, cols: 1 });
    expect(m.get('b')).toEqual({ col: 0, cols: 1 });
  });

  it('places a single event in full width', () => {
    expect(layoutDay([ev('a', 600, 660)]).get('a')).toEqual({ col: 0, cols: 1 });
  });

  it('reuses a free column inside one group', () => {
    // a 10-12、b 10-11、c 11-12：c 可以放進 b 空出來的欄
    const m = layoutDay([ev('a', 600, 720), ev('b', 600, 660), ev('c', 660, 720)]);
    expect(m.get('a')).toEqual({ col: 0, cols: 2 });
    expect(m.get('b')).toEqual({ col: 1, cols: 2 });
    expect(m.get('c')).toEqual({ col: 1, cols: 2 });
  });
});

describe('placeInDay', () => {
  it('clips an event that crosses midnight', () => {
    expect(placeInDay('2026-12-09T23:00', '2026-12-10T01:00')).toEqual({ day: '2026-12-09', startMin: 1380, endMin: 1440 });
  });

  it('places a normal event', () => {
    expect(placeInDay('2026-12-09T10:00', '2026-12-09T11:30')).toEqual({ day: '2026-12-09', startMin: 600, endMin: 690 });
  });
});

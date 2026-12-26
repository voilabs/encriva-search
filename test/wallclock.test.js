import { expect, test } from 'bun:test';
import { fromWallClock, wallClock } from '../web/src/lib/directions.ts';

test('a picked time is read on the clock of the place, across clock changes too', () => {
    expect(fromWallClock('2026-12-20T09:00', 'America/New_York').toISOString()).toBe(
        '2026-12-20T14:00:00.000Z',
    );
    expect(fromWallClock('2026-07-20T09:00', 'America/New_York').toISOString()).toBe(
        '2026-07-20T13:00:00.000Z',
    );
    expect(fromWallClock('2026-03-29T12:00', 'Europe/Paris').toISOString()).toBe('2026-03-29T10:00:00.000Z');
    expect(wallClock(new Date('2026-12-20T14:00:00Z'), 'Asia/Tokyo')).toBe('2026-12-20T23:00');
});

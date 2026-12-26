import { test, expect } from 'bun:test';
import { autoPick, kindOf, openNow, kindChips } from '../web/src/lib/places.ts';

const r = (title, type) => ({
    url: 'https://openstreetmap.org/node/' + title,
    title,
    content: '',
    geo: [41, 29],
    place: { type },
});

test('a search that names one place opens it; generic ones do not', () => {
    expect(
        autoPick('Galata Kulesi', [r('Galata Kulesi'), r('Galata Kulesi Müzesi'), r('Galata Köprüsü')])
            ?.title,
    ).toBe('Galata Kulesi');
    expect(autoPick('galata kulesi beyoğlu', [r('Galata Kulesi'), r('Galata')])?.title).toBe('Galata Kulesi');
    expect(autoPick('benzin', [r('Shell'), r('Opet'), r('Petrol Ofisi')])).toBeNull();
    expect(autoPick('kadıköy kafe', [r('Kadıköy'), r('Moda Kafe')])).toBeNull();
    expect(autoPick('Shell', [r('Shell'), r('Shell')])).toBeNull();
    expect(autoPick('kadıköy kafe', [r('Kadıköy Kafe')])).toBeNull();
    expect(autoPick('halide edip adıvar parkı avcılar', [r('Halide Edip Adıvar Parkı')])?.title).toBe(
        'Halide Edip Adıvar Parkı',
    );
    expect(autoPick('benzin avcılar', [r('BAR DO ALUISIO BENVINDO')])).toBeNull();
});

test('place kinds and the chips worth showing', () => {
    expect(kindOf('fuel')).toBe('fuel');
    expect(kindOf('fast_food')).toBe('food');
    expect(kindOf('tower')).toBe('sight');
    expect(kindOf('something odd')).toBe('place');
    expect(kindChips(['fuel', 'fuel', 'cafe', 'place', 'place'])).toEqual(['fuel']);
});

test('opening hours: common forms, past midnight, and unknown forms', () => {
    const wed14 = new Date(2026, 11, 16, 14, 0),
        sun01 = new Date(2026, 11, 20, 1, 0),
        sat01 = new Date(2026, 11, 19, 1, 0);
    expect(openNow('24/7', wed14)).toBe(true);
    expect(openNow('Mo-Fr 09:00-17:00; Sa off', wed14)).toBe(true);
    expect(openNow('Mo-Fr 09:00-12:00', wed14)).toBe(false);
    expect(openNow('09:00-20:30', wed14)).toBe(true);
    expect(openNow('Fr,Sa 18:00-02:00', sun01)).toBe(true);
    expect(openNow('Fr,Sa 18:00-02:00', sat01)).toBe(true);
    expect(openNow('Mo-Su sunrise-sunset', wed14)).toBeNull();
    expect(openNow('Sa,Su 10:00-14:00', wed14)).toBeNull();
});

test('opening hours read as rows', async () => {
    const { hoursRows } = await import('../web/src/lib/places.ts');
    expect(hoursRows('Mo-Su 08:30-23:00')).toEqual([{ days: 'Her gün', times: '08:30 – 23:00' }]);
    expect(hoursRows('Mo-Fr 09:00-18:00; Sa,Su off')).toEqual([
        { days: 'Pzt – Cum', times: '09:00 – 18:00' },
        { days: 'Cmt, Paz', times: 'Kapalı' },
    ]);
    expect(hoursRows('Mo-Su sunrise-sunset')).toBeNull();
});

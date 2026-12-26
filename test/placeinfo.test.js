import { test, expect, afterEach } from 'bun:test';
import { fromOsmTags, placeDetails } from '../src/placeinfo.js';

const real = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = real;
});
const answer = (body) =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

test('OSM tags become clean fields', () => {
    const f = fromOsmTags({
        opening_hours: 'Mo-Su 08:00-23:00',
        'contact:phone': '+90 216 000 00 00',
        website: 'www.ornek.com',
        email: 'x',
        cuisine: 'coffee_shop;burger',
        outdoor_seating: 'yes',
        internet_access: 'wlan',
        wikidata: 'Q42',
        'addr:street': 'Moda Caddesi',
        'addr:housenumber': '5',
        'addr:city': 'İstanbul',
    });
    expect(f.hours).toBe('Mo-Su 08:00-23:00');
    expect(f.phone).toBe('+90 216 000 00 00');
    expect(f.website).toBe('https://www.ornek.com');
    expect(f.email).toBeUndefined();
    expect(f.cuisine).toBe('coffee shop, burger');
    expect(f.features).toEqual(['outdoor', 'wifi']);
    expect(f.address).toBe('Moda Caddesi 5, İstanbul');
    expect(fromOsmTags({ website: 'javascript:alert(1)', phone: 'call me' }).website).toBeUndefined();
});

test('sources are merged in order, each field says where it came from, a failing source is left out', async () => {
    const asked = [];
    globalThis.fetch = async (url) => {
        const u = String(url);
        asked.push(new URL(u).host);
        if (u.includes('overpass'))
            return answer({
                elements: [
                    { tags: { opening_hours: '24/7', wikidata: 'Q1', website: 'https://osm.example' } },
                ],
            });
        if (u.includes('wikidata'))
            return answer({
                entities: {
                    Q1: {
                        claims: {
                            P856: [{ mainsnak: { datavalue: { value: 'https://wd.example' } } }],
                            P571: [{ mainsnak: { datavalue: { value: { time: '+1348-00-00T00:00:00Z' } } } }],
                        },
                        descriptions: { tr: { value: 'Bir kule' } },
                        sitelinks: { trwiki: { site: 'trwiki', title: 'Galata Kulesi' } },
                    },
                },
            });
        if (u.includes('wikipedia')) throw new Error('down');
        if (u.includes('commons'))
            return answer({
                query: {
                    pages: {
                        1: {
                            title: 'File:Galata.jpg',
                            index: 1,
                            imageinfo: [
                                {
                                    mime: 'image/jpeg',
                                    thumburl:
                                        'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Galata.jpg/500px-Galata.jpg?utm_source=x',
                                },
                            ],
                        },
                        2: {
                            title: 'File:Plan.svg',
                            index: 2,
                            imageinfo: [
                                { mime: 'image/svg+xml', thumburl: 'https://thumb.wikimedia.org/x.png' },
                            ],
                        },
                    },
                },
            });
        return new Response('', { status: 404 });
    };
    const d = await placeDetails({ osm: 'node/1', lat: 41.02, lon: 28.97, name: 'Galata' }, { lang: 'tr' });
    expect(d.fields.hours).toEqual({ value: '24/7', from: 'osm' });
    expect(d.fields.website.from).toBe('osm');
    expect(d.fields.founded).toEqual({ value: '1348', from: 'wikidata' });
    expect(d.fields.description.from).toBe('wikidata');
    expect(d.fields.summary).toBeUndefined();
    expect(d.photos.length).toBe(1);
    expect(d.photos[0].src.startsWith('/img?')).toBe(true);
    expect(d.answered).toEqual(['osm', 'wikidata', 'commons']);
    expect(d.fields.nearby).toBeUndefined();
    expect(
        asked.every((h) =>
            /overpass-api\.de|wikidata\.org|wikipedia\.org|commons\.wikimedia\.org|photon\.komoot\.io/.test(
                h,
            ),
        ),
    ).toBe(true);
});

test('only the sources asked for are asked, and Foursquare not at all without a key', async () => {
    const asked = [];
    globalThis.fetch = async (url) => {
        asked.push(new URL(String(url)).host);
        return answer({});
    };
    await placeDetails({ lat: 41, lon: 29, name: 'X' }, { sources: ['commons', 'foursquare'] });
    expect(asked).toEqual(['commons.wikimedia.org']);
});

test('each answer is passed on as it comes, and a place opened again is served from memory', async () => {
    let calls = 0;
    globalThis.fetch = async (url) => {
        calls++;
        const u = String(url);
        if (u.includes('wikipedia.org/w/api.php'))
            return answer({
                query: {
                    pages: {
                        1: { title: 'Kız Kulesi', pageprops: { wikibase_item: 'Q7' }, extract: 'Bir kule.' },
                    },
                },
            });
        if (u.includes('overpass')) {
            await new Promise((r) => setTimeout(r, 60));
            return answer({ elements: [{ tags: { opening_hours: '09:00-18:00' } }] });
        }
        return new Response('', { status: 404 });
    };
    const seen = [];
    const place = { name: 'Kız Kulesi', lat: 41.021, lon: 29.004 };
    const d = await placeDetails(place, { sources: ['osm', 'wikipedia'] }, (v) =>
        seen.push(v.answered.join('+')),
    );
    expect(seen).toEqual(['wikipedia', 'osm+wikipedia']);
    expect(d.fields.summary).toEqual({ value: 'Bir kule.', from: 'wikipedia' });
    const before = calls;
    await placeDetails(place, { sources: ['osm', 'wikipedia'] });
    expect(calls).toBe(before);
});

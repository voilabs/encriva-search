import { test, expect } from 'bun:test';
import { cleanPlace, commonsThumb } from '../src/place.js';

test('commonsThumb builds the Commons thumbnail path', () => {
    expect(commonsThumb('File:Kız Kulesi.jpg')).toBe(
        'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ac/K%C4%B1z_Kulesi.jpg/500px-K%C4%B1z_Kulesi.jpg',
    );
    expect(commonsThumb('File:map.svg')).toBeNull();
    expect(commonsThumb('../etc/passwd.jpg')).toBeNull();
});

test('cleanPlace keeps known, safe fields only', () => {
    const p = cleanPlace({
        type: 'park',
        phone: '+90 212 000 00 00',
        website: 'www.x.com',
        wheelchair: 'yes',
        wikidata: 'Q42',
        commons: 'File:A b.jpg',
        evil: 'x',
    });
    expect(p.website).toBe('https://www.x.com');
    expect(p.photo.startsWith('/img?u=')).toBe(true);
    expect(p.evil).toBeUndefined();
    expect(p.commons).toBeUndefined();
    const bad = cleanPlace({
        website: 'javascript:alert(1)',
        phone: 'call me',
        wheelchair: 'maybe',
        wikidata: 'X1',
        image: 'http://169.254.169.254/x.jpg',
    });
    expect(bad).toBeUndefined();
});

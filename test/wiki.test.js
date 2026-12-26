import { test, expect } from 'bun:test';
import { wikiMatch, pickWiki } from '../web/src/lib/wiki.ts';

const w = (t, l = 'en') => `https://${l}.wikipedia.org/wiki/${encodeURIComponent(t)}`;
test('only an article about the query becomes the panel', () => {
    expect(wikiMatch(w('Audio_Random_Access'), 'voilabs')).toBe(0);
    expect(wikiMatch(w('Audio'), 'voilabs audio')).toBe(0);
    expect(wikiMatch(w('Montpellier', 'fr'), 'hızlı kahve tarifi')).toBe(0);
    expect(wikiMatch(w('Google'), 'Google nedir')).toBe(2);
    expect(wikiMatch(w('Java_(programming_language)'), 'java')).toBe(2);
    expect(wikiMatch(w('OpenAI'), 'open ai')).toBe(2);
    expect(wikiMatch(w('İstanbul', 'tr'), 'istanbul')).toBe(2);
    expect(wikiMatch(w('Mustafa_Kemal_Atatürk', 'tr'), 'atatürk kimdir')).toBe(1);
    expect(wikiMatch(w('Google_Chrome'), 'google chrome indir')).toBe(1);
    expect(
        pickWiki(
            [{ url: w('Linux_distribution') }, { url: w('Linux') }, { url: w('Linux', 'tr') }],
            'linux',
            'tr',
        ).url,
    ).toBe(w('Linux', 'tr'));
    expect(pickWiki([{ url: w('Audio_Random_Access') }], 'voilabs', 'tr')).toBeUndefined();
});

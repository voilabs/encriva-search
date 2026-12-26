import { test, expect } from 'bun:test';
import { load } from '../src/lib/html.ts';
import { panelFrom, mergePanels, readLiteral } from '../src/panel.js';
import { parseBing } from '../src/suggest.js';

test('readLiteral reads data and never runs it', () => {
    expect(readLiteral(`{a:[1,-2.5,void 0,true],"b":'it\\'s \\u003Cb>',c:{d:null}} trailing`)).toEqual({
        a: [1, -2.5, undefined, true],
        b: "it's <b>",
        c: { d: undefined },
    });
    for (const bad of ['{a:', '{a:alert(1)}', '["x', '[1 2]', '['.repeat(200)])
        expect(() => readLiteral(bad)).toThrow();
});

const BRAVE = `<script>x({web:void 0,infobox:{type:"graph",results:[{title:"Acme",description:"şirket",long_desc:"Acme <b>bir</b> şirkettir.",url:"https://tr.wikipedia.org/wiki/Acme",website_url:"javascript:alert(1)",
providers:[{name:"Wikipedia"}],attributes:[["Slogan","Merhaba"],["Web sitesi","acme.com"],["Kurucu","\\u003Ca href='https://x'>Ada\\u003C/a>\\u003Cbr>Can\\u003Cscript>alert(1)\\u003C/script>"]],
profiles:[{name:"X",url:"https://x.com/acme"},{name:"Bad",url:"data:text/html,1"}],ratings:[],images:[{src:"https://evil.example/x.png",original:"https://upload.wikimedia.org/a.png",logo:true}]}]},y:1})</script>`;
const YAHOO = `<div id="right"><div class="catKG"><div class="sb-header-desktop"><h2>Acme</h2><p>company</p></div><div class="info-list"><h5>Founded<!-- -->:</h5><p>1990</p></div>
<div class="related-single-tile-list"><ul><li><a><img alt="Beta" src="https://s.yimg.com/zb/b"><p>Beta</p></a></li></ul></div></div></div>`;

test('panels: plain text, safe links, proxied pictures, useful facts first', () => {
    const a = panelFrom('brave', BRAVE, () => load(BRAVE)),
        b = panelFrom('yahoo', YAHOO, () => load(YAHOO));
    expect(a.site).toBeUndefined();
    expect(a.extract).toBe('Acme bir şirkettir.');
    expect(a.profiles).toEqual([{ name: 'X', url: 'https://x.com/acme', img: undefined }]);
    expect(a.img.startsWith('/img?')).toBe(true);
    expect(a.facts).toEqual([
        { k: 'Kurucu', v: [{ t: 'Ada', q: true }, { t: ', Can' }] },
        { k: 'Slogan', v: [{ t: 'Merhaba' }] },
    ]);
    const m = mergePanels({ brave: a, yahoo: b });
    expect(m.desc).toBe('şirket');
    expect(m.related.map((x) => x.title)).toEqual(['Beta']);
    expect(mergePanels({ brave: a, yahoo: { ...b, title: 'Something else' } }).related).toEqual([]);
    expect(panelFrom('brave', 'x,infobox:{broken')).toBeNull();
    expect(mergePanels({})).toBeNull();
});

test('suggestions: Bing rows with their picture through our proxy', () => {
    const m = parseBing(
        '<ul><li class="sa_sg" query="Acme"><div class="sa_sg_icon_area"><img src="/th/id/1"></div><div class="sa_tm"><div class="sa_tm_mainText">Acme</div><div class="sa_tm_subText">firma</div></div></li><li class="sa_sg" query="acme inc"></li></ul>',
    );
    expect(m.map((s) => s.q)).toEqual(['Acme', 'acme inc']);
    expect(m[0].desc).toBe('firma');
    expect(m[0].img.startsWith('/img?')).toBe(true);
});

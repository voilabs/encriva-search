// HTML and XML reading for the engines and pages: htmlparser2 to parse, css-select to query, a small
// jQuery-like wrapper on top (the subset the engines use). About 3x faster than cheerio (used here before), which builds
// a browser-exact tree with parse5 and wraps it in a much larger API.
//
// Differences from a browser tree worth knowing: nothing is implied. A table without <tbody> in the
// source has none here ("table tr", not "table tbody tr"), and a fragment gets no <html>/<body>.
import { parseDocument } from 'htmlparser2';
import { selectAll, is as matches } from 'css-select';
import { textContent, removeElement, getAttributeValue, appendChild } from 'domutils';
import render from 'dom-serializer';
import { cloneNode, type AnyNode, type Document, type Element } from 'domhandler';

export type { AnyNode, Element, Document };
type Pred = string | ((i: number, el: AnyNode) => unknown);
type Opts = { xml: boolean };

const isTag = (n: AnyNode): n is Element => n.type === 'tag' || n.type === 'script' || n.type === 'style';

/** A list of nodes with the jQuery methods the engines use. Methods that select return a new list. */
export class Nodes {
    readonly length: number;
    [i: number]: AnyNode;
    constructor(
        readonly nodes: AnyNode[],
        private readonly o: Opts,
        private readonly prev?: Nodes,
    ) {
        this.length = nodes.length;
        nodes.forEach((n, i) => {
            this[i] = n;
        });
    }
    private make(nodes: AnyNode[]) {
        return new Nodes([...new Set(nodes)], this.o, this);
    }
    private test(p: Pred) {
        return typeof p === 'string'
            ? (n: AnyNode, _i: number) => isTag(n) && matches(n, p, { xmlMode: this.o.xml })
            : (n: AnyNode, i: number) => !!p.call(n, i, n);
    }

    /** Matching descendants; never the nodes themselves (css-select would include them, jQuery does not). */
    find(sel: string) {
        const self = new Set(this.nodes);
        return this.make(selectAll(sel, this.nodes, { xmlMode: this.o.xml }).filter((n) => !self.has(n)));
    }
    children(sel?: string) {
        const c = this.nodes.flatMap((n) => ('children' in n ? n.children : []).filter(isTag));
        return this.make(sel ? c.filter(this.test(sel)) : c);
    }
    contents() {
        return this.make(this.nodes.flatMap((n) => ('children' in n ? n.children : [])));
    }
    parent() {
        return this.make(
            this.nodes.map((n) => n.parent).filter((p): p is Element => !!p && isTag(p as AnyNode)),
        );
    }
    closest(sel: string) {
        const t = this.test(sel);
        return this.make(
            this.nodes.flatMap((n) => {
                for (let x: AnyNode | null = n; x; x = x.parent) if (t(x, 0)) return [x];
                return [];
            }),
        );
    }
    next(sel?: string) {
        const out: AnyNode[] = [];
        for (const n of this.nodes) {
            let x = n.next;
            while (x && !isTag(x)) x = x.next;
            if (x && (!sel || this.test(sel)(x, 0))) out.push(x);
        }
        return this.make(out);
    }
    nextAll(sel?: string) {
        const out: AnyNode[] = [];
        for (const n of this.nodes)
            for (let x = n.next; x; x = x.next) if (isTag(x) && (!sel || this.test(sel)(x, 0))) out.push(x);
        return this.make(out);
    }
    first() {
        return this.make(this.nodes.slice(0, 1));
    }
    last() {
        return this.make(this.nodes.slice(-1));
    }
    eq(i: number) {
        const n = this.nodes.at(i);
        return this.make(n ? [n] : []);
    }
    slice(a?: number, b?: number) {
        return this.make(this.nodes.slice(a, b));
    }
    filter(p: Pred) {
        const t = this.test(p);
        return this.make(this.nodes.filter((n, i) => t(n, i)));
    }
    not(p: Pred) {
        const t = this.test(p);
        return this.make(this.nodes.filter((n, i) => !t(n, i)));
    }
    has(sel: string) {
        return this.make(
            this.nodes.filter((n) => selectAll(sel, n, { xmlMode: this.o.xml }).some((x) => x !== n)),
        );
    }
    is(sel: string) {
        return this.nodes.some(this.test(sel));
    }
    end() {
        return this.prev ?? this.make([]);
    }

    /** Like jQuery: an array returned by fn is spread one level, null and undefined are left out. */
    map<T>(fn: (this: AnyNode, i: number, el: AnyNode) => T | T[] | null | undefined) {
        const out: T[] = [];
        this.nodes.forEach((n, i) => {
            const v = fn.call(n, i, n);
            if (Array.isArray(v)) out.push(...v);
            else if (v != null) out.push(v);
        });
        return new Mapped(out);
    }
    each(fn: (this: AnyNode, i: number, el: AnyNode) => unknown) {
        for (let i = 0; i < this.nodes.length; i++)
            if (fn.call(this.nodes[i], i, this.nodes[i]) === false) break;
        return this;
    }
    get(): AnyNode[];
    get(i: number): AnyNode | undefined;
    get(i?: number) {
        return i === undefined ? [...this.nodes] : this.nodes.at(i);
    }
    toArray() {
        return [...this.nodes];
    }

    text() {
        return this.nodes.map((n) => textContent(n)).join('');
    }
    /** The inner HTML of the first node; with a string, replaces the inner HTML of every node. */
    html(): string | null;
    html(markup: string): this;
    html(markup?: string) {
        if (markup === undefined) {
            const n = this.nodes[0];
            return n
                ? render('children' in n ? n.children : [], {
                      xmlMode: this.o.xml,
                      encodeEntities: 'utf8',
                      decodeEntities: true,
                  })
                : null;
        }
        for (const n of this.nodes) {
            if (!('children' in n)) continue;
            for (const c of [...n.children]) removeElement(c);
            for (const c of [
                ...parseDocument(markup, { xmlMode: this.o.xml, decodeEntities: true }).children,
            ])
                appendChild(n as Element, c);
        }
        return this;
    }
    attr(): Record<string, string> | undefined;
    attr(name: string): string | undefined;
    attr(name: string, value: string | null): this;
    attr(name?: string, value?: string | null) {
        if (name === undefined) {
            const n = this.nodes[0];
            return n && isTag(n) ? { ...n.attribs } : undefined;
        }
        if (value === undefined) {
            const n = this.nodes.find(isTag);
            return n ? getAttributeValue(n, name) : undefined;
        }
        for (const n of this.nodes)
            if (isTag(n)) {
                if (value === null) delete n.attribs[name];
                else n.attribs[name] = value;
            }
        return this;
    }
    remove() {
        for (const n of this.nodes) removeElement(n);
        return this;
    }
    /** Deep copies, detached from the page: changing them leaves the page as it was. */
    clone() {
        return this.make(this.nodes.map((n) => cloneNode(n, true)));
    }
    [Symbol.iterator]() {
        return this.nodes[Symbol.iterator]();
    }
}

/** What map() gives: get() for the array, as in jQuery. */
export class Mapped<T> {
    constructor(private readonly items: T[]) {}
    get length() {
        return this.items.length;
    }
    get(): T[];
    get(i: number): T | undefined;
    get(i?: number) {
        return i === undefined ? this.items : this.items.at(i);
    }
    toArray() {
        return this.items;
    }
}

export interface Query {
    (sel: string | AnyNode | AnyNode[] | Nodes | null | undefined): Nodes;
    root(): Nodes;
    /** The whole page, or with a node the node itself (outer HTML). */
    html(node?: AnyNode | Nodes): string;
    text(): string;
}

/** Parses a page (xml: true for feeds and other XML) and returns a $ to query it with. */
export function load(source: string, opts: { xml?: boolean; xmlMode?: boolean } | null = null): Query {
    const o: Opts = { xml: !!(opts?.xml || opts?.xmlMode) };
    const doc: Document = parseDocument(String(source ?? ''), {
        xmlMode: o.xml,
        decodeEntities: true,
        lowerCaseTags: !o.xml,
        lowerCaseAttributeNames: !o.xml,
        recognizeSelfClosing: o.xml,
    });
    const root = new Nodes([doc], o);
    const $ = ((sel) => {
        if (typeof sel === 'string') return new Nodes(selectAll(sel, doc, { xmlMode: o.xml }), o);
        if (sel instanceof Nodes) return sel;
        if (sel == null) return new Nodes([], o);
        return new Nodes(Array.isArray(sel) ? sel : [sel], o);
    }) as Query;
    $.root = () => root;
    $.html = (node?: AnyNode | Nodes) =>
        render(node instanceof Nodes ? node.nodes : (node ?? doc), {
            xmlMode: o.xml,
            encodeEntities: 'utf8',
            decodeEntities: true,
        });
    $.text = () => textContent(doc);
    return $;
}

/** The text of a bit of HTML, tags dropped and entities decoded. */
export const htmlToText = (html: string) =>
    textContent(parseDocument(String(html ?? ''), { decodeEntities: true }));

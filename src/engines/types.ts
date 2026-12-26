// What an engine is. Two kinds share the pool:
//   catalog engines  request(q, opts) -> Request, response(answer) -> results
//   built-in engines build(q, opts) -> Request, then parsers over the page (or parseJson over JSON)
// runEngine in src/core.ts drives both.
import type { Query } from '../lib/html.js';
import type { TextResponse } from '../http.js';
import type { Upstream } from '../types.js';

/** Image filters of the images tab. */
export type ImgFilter = { size?: 's' | 'm' | 'l'; color?: string; type?: string };

/** What an engine is asked with. `time`: d | w | m | y, or a range YYYY-MM-DD..YYYY-MM-DD. */
export type EngineOptions = {
    page: number;
    lang: string;
    region?: string;
    time?: string;
    safesearch: number;
    img?: ImgFilter | null;
    category?: string;
    [k: string]: unknown;
};

export type Request = {
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    redirect?: RequestRedirect;
    maxBytes?: number;
    /** Carried from build() to parseJson(). */
    meta?: Upstream;
};

/** The answer a catalog engine reads. */
export type EngineResponse = TextResponse & {
    reqQuery: string;
    reqLang: string;
    json(): Upstream;
    $(): Query;
};

/**
 * One result as an engine hands it over: core keeps only those with an http(s) url and a title, so an
 * engine may pass on whatever it read and leave the checking to it.
 */
export type RawResult = {
    url?: string | null;
    title?: string | null;
    content?: string | null;
    [k: string]: unknown;
};

/** What a response gives: core drops the empty entries along with the invalid ones. */
export type RawResults = (RawResult | null | undefined | false)[] | null | undefined;

/** A time filter: a suffix for the URL, a query qualifier ({ q }), or null when the engine cannot do it. */
export type TimeFilter = (t: string) => string | { q: string } | null | undefined;

type Common = {
    id: string;
    name: string;
    weight?: number;
    cat?: string;
    timeout?: number;
    maxPage?: number;
    /** Languages it is good for; others leave it out. */
    langs?: string[];
    /** Operator key it needs (env name); absent when that is not set. */
    key?: string;
    safe?: boolean;
    nsfw?: boolean;
    /** Image filters it understands. */
    imgf?: string[];
    xml?: boolean;
    time?: TimeFilter;
    /** User-defined engines. */
    custom?: boolean;
    own?: boolean;
    sig?: string;
    guard?: boolean;
    refusals?: boolean;
    [k: string]: unknown;
};

export type CatalogEngine = Common & {
    request: (
        q: string,
        o: EngineOptions,
    ) => Request | null | undefined | Promise<Request | null | undefined>;
    response: (r: EngineResponse) => RawResults;
};

/** A built-in engine that reads a page: parser strategies tried in order. */
export type PageEngine = Common & {
    request?: undefined;
    json?: false;
    build: (q: string, o: EngineOptions) => Request;
    blocked: (text: string, status: number) => boolean;
    parsers: (($: Query) => RawResults)[];
};

/** A built-in engine that reads a JSON API. */
export type JsonEngine = Common & {
    request?: undefined;
    json: true;
    build: (q: string, o: EngineOptions) => Request;
    parseJson: (j: Upstream, meta?: Upstream) => RawResults;
};

export type BuiltinEngine = PageEngine | JsonEngine;
export type Engine = CatalogEngine | BuiltinEngine;

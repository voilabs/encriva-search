// Shapes shared across the server: what an engine gives, what a search returns.

/** One result as an engine gives it. Engines of some categories add fields of their own. */
export type Result = {
    url: string;
    title: string;
    content?: string;
    /** Thumbnail (web, news, videos) and full image (images). */
    thumb?: string;
    img?: string;
    /** Image size in pixels. */
    w?: number;
    h?: number;
    /** Media length, normalised to m:ss or h:mm:ss. */
    length?: string | number;
    date?: string;
    author?: string;
    size?: string;
    lang?: string;
    [extra: string]: unknown;
};

/** Search options the API and the engines share. */
export type SearchOptions = {
    page: number;
    lang: string;
    region?: string;
    budget: number;
    category: string;
    safesearch: number;
    time?: string;
    img?: unknown;
    engines?: string[];
    exclude?: string[];
    tor?: boolean;
    [extra: string]: unknown;
};

/** An event a search sends while it runs. */
export type SearchEvent = { type: string; [k: string]: unknown };
export type OnEvent = (ev: SearchEvent) => void;

/**
 * JSON from a third-party service. It is read field by field and every value that is used is checked or
 * cleaned where it is read, so it is typed loosely on purpose: a stricter type would only be a guess at
 * someone else's format.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Upstream = any;

/** [lat, lon] */
export type LatLon = [number, number];

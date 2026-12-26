// Every engine in this folder, written from the sites' own pages and documentation.
import { GENERAL } from './general.js';
import { VIDEOS } from './videos.js';
import { IMAGES } from './images.js';
import { CODE } from './code.js';
import { NEWS } from './news.js';
import { SCIENCE } from './science.js';
import { FILES } from './files.js';
import { MUSIC } from './music.js';
import { SOCIAL } from './social.js';
import { MAPS } from './maps.js';
import { WEB } from './web.js';
import type { CatalogEngine } from '../types.js';

export const OWN_ENGINES: CatalogEngine[] = [
    ...GENERAL,
    ...VIDEOS,
    ...IMAGES,
    ...CODE,
    ...NEWS,
    ...SCIENCE,
    ...FILES,
    ...MUSIC,
    ...SOCIAL,
    ...MAPS,
    ...WEB,
];
/** One of them by id; throws at load if it is missing, so a typo cannot slip through. */
export const own = (id: string): CatalogEngine => {
    const e = OWN_ENGINES.find((x) => x.id === id);
    if (!e) throw new Error('no engine ' + id);
    return e;
};

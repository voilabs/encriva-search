import type { Lens } from "@/lib/settings";

/** The query with a lens's operators added (site:, -site:, filetype:). Engines that ignore them still get the words. */
export function applyLens(q: string, l: Lens | undefined): string {
    if (!l) return q;
    const parts = [q];
    if (l.sites.length === 1) parts.push(`site:${l.sites[0]}`);
    else if (l.sites.length > 1) parts.push(`(${l.sites.map((s) => `site:${s}`).join(" OR ")})`);
    for (const s of l.exclude) parts.push(`-site:${s}`);
    if (l.filetype) parts.push(`filetype:${l.filetype}`);
    return parts.join(" ");
}

/** Ready-made lenses offered with one click in settings. */
export const LENS_EXAMPLES: Omit<Lens, "id">[] = [
    {
        name: "Forumlar",
        sites: [
            "reddit.com",
            "news.ycombinator.com",
            "stackexchange.com",
            "lemmy.world",
            "eksisozluk.com",
            "technopat.net",
        ],
        exclude: [],
        filetype: "",
        time: "",
        lang: "",
    },
    {
        name: "Akademik",
        sites: [
            "arxiv.org",
            "scholar.archive.org",
            "pubmed.ncbi.nlm.nih.gov",
            "semanticscholar.org",
            "dergipark.org.tr",
            "researchgate.net",
        ],
        exclude: [],
        filetype: "",
        time: "",
        lang: "",
    },
    {
        name: "Dokümantasyon",
        sites: [
            "developer.mozilla.org",
            "docs.python.org",
            "learn.microsoft.com",
            "devdocs.io",
            "readthedocs.io",
        ],
        exclude: [],
        filetype: "",
        time: "",
        lang: "",
    },
    { name: "PDF", sites: [], exclude: [], filetype: "pdf", time: "", lang: "" },
    {
        name: "Son haftanın haberleri",
        sites: [],
        exclude: ["pinterest.com", "quora.com"],
        filetype: "",
        time: "w",
        lang: "",
    },
];

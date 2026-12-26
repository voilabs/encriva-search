// Publication date at the start of a snippet ("12 Mar 2024 — …", "3 gün önce · …"), split off for a badge.
const MON =
    "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|oca|şub|nis|haz|tem|ağu|eyl|eki|kas|ara|ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık";
const LEAD = new RegExp(
    `^\\s*((?:\\d{1,2}\\s+(?:${MON})\\.?\\s+\\d{4})|(?:(?:${MON})\\.?\\s+\\d{1,2},?\\s+\\d{4})|(?:\\d{4}-\\d{2}-\\d{2})|(?:\\d{1,2}[./]\\d{1,2}[./]\\d{4})|(?:\\d+\\s+(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)\\s+ago)|(?:\\d+\\s+(?:saniye|dakika|saat|gün|hafta|ay|yıl)\\s+önce))\\s*(?:[—–·|-]|\\.{3}|…)\\s*`,
    "iu",
);

/** { date, rest } when the snippet opens with a date, else null. */
export function snippetDate(s: string): { date: string; rest: string } | null {
    const m = LEAD.exec(s || "");
    return m && m[0].length < 40 ? { date: m[1], rest: s.slice(m[0].length) } : null;
}

/** Label for a custom range value "YYYY-MM-DD..YYYY-MM-DD". */
export const isRange = (t: string) => /^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(t);

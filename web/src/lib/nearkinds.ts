// Which words of a maps search ask for a kind of place ("tekel", "eczane", "kadıköy kafe"), and what they mean in OpenStreetMap.
import { norm } from "@/lib/places";

/** What to ask the map for: OSM tags, and/or a name among places with the tags `in`. */
export type NearKind = { tags?: string[]; name?: string; in?: string[] };
const FOOD = ["amenity:restaurant", "amenity:fast_food"];
const tags = (words: string, ...t: string[]): [string, NearKind] => [words, { tags: t }];
const named = (words: string, name: string, ...within: string[]): [string, NearKind] => [
    words,
    { name, in: within },
];
// Words for one kind, split by "|". The whole word or phrase has to match; a plural counts as its singular.
const KINDS: [string, NearKind][] = [
    [
        "tekel|tekel bayi|tekel bayii|içki|liquor store",
        { tags: ["shop:alcohol", "shop:wine"], name: "tekel", in: ["shop"] },
    ],
    tags("kafe|cafe|kahve|kahveci|coffee|coffee shop", "amenity:cafe", "shop:coffee"),
    tags("restoran|restaurant|lokanta|yemek", "amenity:restaurant"),
    tags("fast food|büfe", "amenity:fast_food"),
    ...["pizza", "burger", "döner", "kebap", "lahmacun", "köfte", "pide", "çiğ köfte", "sushi", "balık"].map(
        (w) => named(w, w, ...FOOD),
    ),
    named("pizzacı", "pizza", ...FOOD),
    named("hamburger|hamburgerci|burgerci", "burger", ...FOOD),
    named("dönerci", "döner", ...FOOD),
    named("kebapçı", "kebap", ...FOOD),
    tags("bar|pub|meyhane|birahane", "amenity:bar", "amenity:pub"),
    tags("gece kulübü|nightclub", "amenity:nightclub"),
    tags("fırın|bakery|ekmek", "shop:bakery"),
    tags("pastane|tatlıcı", "shop:pastry", "shop:confectionery"),
    tags("dondurma|dondurmacı", "amenity:ice_cream"),
    tags("market|süpermarket|supermarket", "shop:supermarket", "shop:convenience"),
    tags("bakkal|convenience store", "shop:convenience"),
    tags("manav", "shop:greengrocer"),
    tags("kasap", "shop:butcher"),
    tags("kuruyemiş|kuruyemişçi", "shop:nuts"),
    tags("eczane|nöbetçi eczane|pharmacy", "amenity:pharmacy"),
    tags("hastane|hospital", "amenity:hospital"),
    tags("sağlık ocağı|klinik|clinic", "amenity:clinic", "amenity:doctors"),
    tags("diş hekimi|dişçi|dentist", "amenity:dentist"),
    tags("veteriner", "amenity:veterinary"),
    tags(
        "benzin|benzinlik|benzinci|benzin istasyonu|akaryakıt|akaryakıt istasyonu|petrol|gas station",
        "amenity:fuel",
    ),
    tags("şarj istasyonu|charging station", "amenity:charging_station"),
    tags("otopark|parking", "amenity:parking"),
    tags("oto yıkama", "amenity:car_wash"),
    tags("oto tamir|oto tamirci|tamirci|lastikçi", "shop:car_repair", "shop:tyres"),
    tags("atm|bankamatik", "amenity:atm"),
    tags("banka|bank", "amenity:bank"),
    tags("döviz|döviz bürosu", "amenity:bureau_de_change"),
    tags("ptt|postane", "amenity:post_office"),
    tags("karakol|polis", "amenity:police"),
    tags("noter", "office:notary"),
    tags("otel|hotel", "tourism:hotel"),
    tags("pansiyon|hostel", "tourism:hostel", "tourism:guest_house"),
    tags("okul|school", "amenity:school"),
    tags("üniversite", "amenity:university"),
    tags("kütüphane|library", "amenity:library"),
    tags("kreş|anaokulu", "amenity:kindergarten"),
    tags("kuaför|berber|hairdresser", "shop:hairdresser"),
    tags("güzellik salonu", "shop:beauty"),
    tags("spor salonu|gym|fitness", "leisure:fitness_centre", "leisure:sports_centre"),
    tags("halı saha", "leisure:pitch"),
    tags("park", "leisure:park"),
    tags("çocuk parkı", "leisure:playground"),
    tags("plaj", "natural:beach"),
    tags("avm|alışveriş merkezi|mall", "shop:mall"),
    tags("kitapçı|kitabevi", "shop:books"),
    tags("kırtasiye", "shop:stationery"),
    tags("çiçekçi", "shop:florist"),
    tags("petshop|pet shop", "shop:pet"),
    tags("gözlükçü|optik", "shop:optician"),
    tags("nalbur|hırdavat|hırdavatçı", "shop:hardware", "shop:doityourself"),
    tags("telefoncu", "shop:mobile_phone"),
    tags("elektronik", "shop:electronics"),
    tags("kuyumcu", "shop:jewelry"),
    tags("kuru temizleme|çamaşırhane", "shop:dry_cleaning", "shop:laundry"),
    tags("terzi", "shop:tailor", "craft:tailor"),
    tags("sinema|cinema", "amenity:cinema"),
    tags("tiyatro", "amenity:theatre"),
    tags("müze|museum", "tourism:museum"),
    named("cami|mescit|mosque", "cami", "amenity:place_of_worship"),
    named("kilise|church", "kilise", "amenity:place_of_worship"),
    tags(
        "yapılacak|yapılacak şey|gezilecek yer|görülecek yer|turistik yer|things to do|attraction|tourist attraction",
        "tourism:attraction",
        "tourism:viewpoint",
        "historic:monument",
        "historic:castle",
    ),
    tags(
        "toplu taşıma|istasyon|metro|tramvay|public transport|transit|station",
        "public_transport:station",
        "railway:station",
        "railway:halt",
        "railway:tram_stop",
        "amenity:bus_station",
        "amenity:ferry_terminal",
    ),
    tags("durak|otobüs durağı|bus stop", "highway:bus_stop"),
    tags("taksi|taksi durağı", "amenity:taxi"),
    tags("tuvalet|wc", "amenity:toilets"),
    // Chains: many places with one name, so the near ones are meant.
    ...[
        "migros",
        "bim",
        "a101",
        "şok",
        "carrefour",
        "gratis",
        "watsons",
        "rossmann",
        "teknosa",
        "mediamarkt",
        "ikea",
        "koçtaş",
        "lidl",
        "aldi",
    ].map((w) => named(w, w, "shop")),
    ...[
        "starbucks",
        "mcdonald's",
        "burger king",
        "kfc",
        "popeyes",
        "domino's",
        "kahve dünyası",
        "espressolab",
        "simit sarayı",
        "subway",
    ].map((w) => named(w, w, "amenity")),
    ...["shell", "opet", "petrol ofisi", "aytemiz", "total"].map((w) => named(w, w, "amenity:fuel")),
    ...["ziraat bankası", "garanti", "akbank", "iş bankası", "yapı kredi", "vakıfbank", "halkbank"].map((w) =>
        named(w, w, "amenity:bank", "amenity:atm"),
    ),
];
// Longest phrase first, so "kahve dünyası" is the chain and not "kahve" with a word left over.
const PHRASES = KINDS.flatMap(([ws, kind]) =>
    ws.split("|").map((w) => ({ words: norm(w).split(" "), kind })),
).sort((a, b) => b.words.length - a.words.length);
// Said of any such search, and no part of an area's name.
const FILLER =
    /(^| )(en yakın(daki)?|yakın(daki|ımda|ımdaki|larda)?|çevremde(ki)?|etrafımda(ki)?|buralarda|nearby|near me|closest|nearest)(?= |$)/g;
const single = (w: string) => w.replace(/(.{2,}?)(ler|lar|leri|ları)$/, "$1");

/** `area`: the words left over, which may name where to look. `duty`: pharmacies on duty were asked for. */
export interface NearAsk {
    kind: NearKind;
    area: string;
    duty: boolean;
}

/** The kind of place a search asks for and the words left over, or null when it asks for something else. */
export function nearOf(q: string): NearAsk | null {
    const words = norm(q).replace(FILLER, " ").trim().split(/\s+/).filter(Boolean);
    if (!words.length || words.length > 6) return null;
    for (const { words: p, kind } of PHRASES) {
        for (let i = 0; i + p.length <= words.length; i++) {
            if (!p.every((w, k) => words[i + k] === w || single(words[i + k]) === w)) continue;
            const rest = [...words.slice(0, i), ...words.slice(i + p.length)].filter(
                (w) => !/^(de|da|te|ta|in|nöbetçi)$/.test(w),
            );
            return { kind, area: rest.join(" "), duty: words.includes("nöbetçi") };
        }
    }
    return null;
}

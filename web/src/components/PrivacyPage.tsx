// /privacy: the privacy policy, laid out as one: effective date, a short summary, contents, numbered
// sections, the data table (what, why, how long, shared with whom). Turkish for a Turkish interface,
// English otherwise. Every server-side promise is written as one; what a visitor can check is said apart.
import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { REPO } from "@/components/SiteFooter";

export type Lang = "tr" | "en";

const ext = (href: string, text: ReactNode) => (
    <a
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        className="text-brand-text underline decoration-brand/40 underline-offset-2 hover:decoration-brand"
    >
        {text}
    </a>
);
const local = (href: string, text: ReactNode) => (
    <a
        href={href}
        className="text-brand-text underline decoration-brand/40 underline-offset-2 hover:decoration-brand"
    >
        {text}
    </a>
);

type Row = [what: string, why: string, keep: string, shared: string];
type Block = ReactNode | { list: ReactNode[] } | { table: Row[] } | { server: true };
type Section = { id: string; h: string; body: Block[] };
type Texts = {
    title: string;
    effective: string;
    updated: string;
    summaryH: string;
    summary: string[];
    contentsH: string;
    cols: [string, string, string, string];
    about: Record<"version" | "commit" | "onion" | "none" | "noOnion" | "copy" | "copied", string>;
    sections: Section[];
};

const TEXT: Record<Lang, Texts> = {
    tr: {
        title: "Gizlilik politikası",
        effective: "Yürürlük tarihi: 18 Aralık 2026",
        updated: "Son güncelleme: 19 Aralık 2026",
        summaryH: "Özet",
        summary: [
            "Hesap, takip çerezi, reklam ve analiz aracı yoktur.",
            "Arama sorguların ve IP adresin kayda geçirilmez, saklanmaz.",
            "Arama motorları ve diğer servisler seni değil, bu sunucuyu görür.",
            "Dil seçersen sunucu, sayfaları o dilde açmak için yalnızca dil kodunu içeren bir çerez kullanır.",
        ],
        contentsH: "İçindekiler",
        cols: ["Veri", "Neden", "Ne kadar süre", "Kiminle paylaşılır"],
        about: {
            version: "Sürüm",
            commit: "Commit",
            onion: "Onion adresi",
            none: "Belirtilmemiş",
            noOnion: "Bu sunucuda yok",
            copy: "Kopyala",
            copied: "Kopyalandı",
        },
        sections: [
            {
                id: "kapsam",
                h: "Kapsam ve işleten",
                body: [
                    "Bu politika, Encriva arama motorunun bu sunucuda çalışan kopyasını kullanırken verilerinin nasıl işlendiğini anlatır. Sayfa, arama, yapay zekâ ve harita özelliklerinin tamamı için geçerlidir.",
                    <>
                        Encriva açık kaynaklı bir yazılımdır ve herkes kendi sunucusunda çalıştırabilir. Bu
                        politikadan, bu sunucuyu işleten taraf sorumludur. Encriva'yı başka birinin
                        sunucusunda kullanıyorsan, o sunucunun işleteni sorumludur. Kaynak kodu:{" "}
                        {ext(REPO, "github.com/voilabs/encriva-search")}.
                    </>,
                ],
            },
            {
                id: "veriler",
                h: "İşlenen veriler",
                body: [
                    "Encriva yalnızca istediğin hizmeti verebilmek için gereken veriyi, gereken süre kadar işler. Aşağıdaki tablo bunların tamamıdır.",
                    {
                        table: [
                            [
                                "Arayüz dili (encriva_ui çerezi)",
                                "Sayfayı ve paylaşım etiketlerini seçtiğin dilde hazırlamak",
                                "Tarayıcında 180 gün",
                                "Yalnızca bu sunucuyla",
                            ],
                            [
                                "Arama sorgusu",
                                "Aramayı yapmak, öneri ve anında yanıt göstermek",
                                "Yalnızca istek işlenirken, bellekte",
                                "Arama motorları, bu sunucu adına",
                            ],
                            [
                                "IP adresi",
                                "Bağlantıyı kurmak ve kötüye kullanımı önlemek (hız sınırı)",
                                "Saklanmaz. Hız sınırı için her dakika silinen bir anahtarla alınmış özeti (HMAC) tutulur",
                                "Kimseyle",
                            ],
                            [
                                "Sonuç önbelleği",
                                "Aynı aramayı hızlı cevaplamak",
                                "Kısa süre, bellekte ve şifreli (AES-256-GCM)",
                                "Kimseyle",
                            ],
                            [
                                "Konum",
                                "Haritada yakın yerleri ve yol tarifini bulmak; yalnızca sen istersen",
                                "Yalnızca istek işlenirken. Yakın yer aramasında yaklaşık 100 metreye yuvarlanır",
                                "Harita ve yol tarifi servisleri, bu sunucu adına",
                            ],
                            [
                                "Yapay zekâ istekleri",
                                "AI modu ve özet; yalnızca sen kullanırsan",
                                "Yanıtlar en fazla birkaç saat, yalnızca tarayıcının bildiği bir sırla şifreli",
                                "Sunucu işleteninin ya da senin seçtiğin model sağlayıcısı",
                            ],
                            [
                                "Kendi API anahtarın",
                                "İsteği senin hesabınla yapmak; yalnızca sen girersen",
                                "Tarayıcında şifreli durur, sunucuda yalnızca istek sırasında açılır",
                                "Anahtarın ait olduğu sağlayıcı",
                            ],
                        ],
                    },
                ],
            },
            {
                id: "toplanmayan",
                h: "Toplanmayan veriler",
                body: [
                    "Aşağıdakiler hiçbir zaman toplanmaz ya da kullanılmaz:",
                    {
                        list: [
                            "Takip çerezleri ve benzeri izleme teknolojileri",
                            "Kullanıcı hesabı, e-posta adresi ya da başka bir kimlik bilgisi",
                            "Analiz, istatistik ve reklam araçları",
                            "Tarayıcı parmak izi",
                            "Sunucu erişim kayıtları (Docker kurulumunda kayıt tümden kapalıdır)",
                        ],
                    },
                ],
            },
            {
                id: "tarayici",
                h: "Tarayıcında saklananlar",
                body: [
                    "Arayüz dilini ayarlardan veya bir dil bağlantısıyla seçtiğinde bu site encriva_ui çerezine yalnızca iki harfli dil kodunu yazar. Önceden bu tarayıcıda kaydettiğin dil de aktarılır. Çerez kimlik veya arama geçmişi içermez. Otomatik dil algılama çerez gerektirmez. Ayarları sıfırlayarak veya site verilerini temizleyerek çerezi silebilirsin.",
                    "Aşağıdakiler sunucuya gönderilmez, yalnızca bu tarayıcının yerel depolamasında (localStorage) durur:",
                    {
                        list: [
                            "Tema ve klavye kısayolları gibi arayüz ayarların",
                            "Arama geçmişin, yalnızca açarsan",
                            "Yapay zekâ sohbetlerin",
                            "Haritada son baktığın yer ve seçtiğin bölge",
                        ],
                    },
                    "Bunları Ayarlar'dan ya da tarayıcının site verilerini temizleyerek istediğin an silebilirsin.",
                ],
            },
            {
                id: "ucuncu",
                h: "Üçüncü taraflar",
                body: [
                    <>
                        Arama motorları, Wikipedia, harita, hava durumu ve benzeri kaynaklar bu sunucu
                        tarafından sorgulanır; senin IP adresin, çerezlerin ve tarayıcı bilgilerin onlara
                        iletilmez. Kaynakların listesi {local("/credits", "Teşekkürler")} sayfasındadır.
                    </>,
                    "Küçük resimler, site simgeleri, harita kareleri, yazı tipleri ve öneriler de bu sunucu üzerinden gelir. Tarayıcın, aşağıdaki istisna dışında, hiçbir üçüncü taraf sunucuya bağlanmaz.",
                    "İstisna: bir videoyu oynatmayı seçtiğinde, oynatıcısı (YouTube çerezsiz modu, Vimeo ya da Dailymotion) doğrudan o servisten yüklenir. Bu her zaman ayrıca seçtiğin, açıkça belirtilen bir adımdır.",
                    "Sunucu işleteni motor isteklerini Tor ağı üzerinden geçirebilir; sen de Ayarlar'dan yalnızca Tor ile aramayı seçebilirsin.",
                    "Bu sunucu, Encriva sunucuları dizininde listelenebilmek için günde bir kez kendi adresini ve sürümünü api.encriva.com'a bildirebilir. Bu bildirim ziyaretçilerle ya da aramalarla ilgili hiçbir veri içermez.",
                ],
            },
            {
                id: "dayanak",
                h: "Hukuki dayanak",
                body: [
                    "Arama sorgun, senin istediğin hizmeti verebilmek için işlenir. IP adresin, hizmetin güvenliği ve kötüye kullanımın önlenmesi için yalnızca bağlantı süresince işlenir; bu, 6698 sayılı Kişisel Verilerin Korunması Kanunu'nun 5/2-f maddesi ve GDPR'ın 6/1-f maddesi kapsamında meşru menfaate dayanır.",
                    "Konum ve yapay zekâ gibi isteğe bağlı özellikler yalnızca sen kullandığında çalışır.",
                ],
            },
            {
                id: "guvenlik",
                h: "Güvenlik",
                body: [
                    {
                        list: [
                            "Bağlantı HTTPS ile şifrelenir. Sunucu, Tor Browser kullananlar için bir onion adresi de sunabilir; bu adresten girildiğinde sunucu IP adresini de görmez.",
                            "Önbellekler şifrelidir; şifreleme tuzu her açılışta yeniden üretilir ve diske yazılmaz.",
                            "Sonuçları gizli görünümde açtığında sayfa bu sunucu tarafından getirilir; canlı görünüm sayfayı yalıtılmış bir tarayıcıda açar ve sana görüntü olarak aktarır.",
                            "Sayfanın güvenlik başlıkları (Content-Security-Policy, no-referrer) tarayıcının başka adreslere bağlanmasını ve yönlendirme bilgisi göndermesini engeller.",
                        ],
                    },
                ],
            },
            {
                id: "dogrulama",
                h: "Kendin doğrulayabileceklerin",
                body: [
                    "Bu politikanın bir kısmını tarayıcının geliştirici araçlarıyla (F12) kendin kontrol edebilirsin:",
                    {
                        list: [
                            "Dil seçtiysen Uygulama › Çerezler bölümünde encriva_ui değerinin yalnızca dil kodu olduğunu görebilirsin.",
                            "Ağ sekmesindeki her istek bu sunucuya gider.",
                            "Arama isteklerinde sorgu adreste değil, isteğin gövdesindedir; bu yüzden erişim kayıtlarına düşmez.",
                            "Kendi API anahtarını girersen ağda yalnızca şifreli hâli görünür.",
                        ],
                    },
                    "Sunucunun içinde olanları tarayıcından göremezsin: bir arama yapılırken sorgu, cevap hazırlanana kadar sunucunun belleğinde durur ve yayımlanan kod onu hiçbir yere yazmaz. Sunucuya güvenmek istemiyorsan onion adresinden gir, böylece sunucu sorguyu kimin yaptığını bilemez; ya da Encriva'yı kendin çalıştır.",
                ],
            },
            {
                id: "haklar",
                h: "Hakların",
                body: [
                    "KVKK'nın 11. maddesi ve GDPR kapsamında verilerinin işlenip işlenmediğini öğrenme, düzeltilmesini ya da silinmesini isteme ve itiraz etme hakların vardır.",
                    "Encriva seni tanımlayan hiçbir veriyi saklamadığından, bir başvuruda genellikle sana ait bulunabilecek bir kayıt yoktur. Tarayıcında saklananları ise doğrudan kendin silebilirsin.",
                ],
            },
            {
                id: "cocuklar",
                h: "Çocuklar",
                body: [
                    "Encriva yaş bilgisi istemez ve hiçbir kullanıcı hakkında profil oluşturmaz. Güvenli arama varsayılan olarak orta düzeydedir ve Ayarlar'dan sıkılaştırılabilir.",
                ],
            },
            {
                id: "degisiklik",
                h: "Değişiklikler",
                body: [
                    <>
                        Bu politika değiştiğinde yukarıdaki tarih güncellenir. Tüm değişikliklerin geçmişini
                        kaynak kodunda görebilirsin: {ext(REPO + "/commits", "değişiklik geçmişi")}.
                    </>,
                ],
            },
            {
                id: "sunucu",
                h: "Bu sunucu ve iletişim",
                body: [
                    "Bu sunucunun kendisi hakkında verdiği bilgiler. Sürüm ve commit, çalışan kodu kaynak kodla karşılaştırabilmen içindir.",
                    { server: true },
                    <>
                        Soruların, başvuruların ve güvenlik bildirimlerin için{" "}
                        {ext(REPO + "/issues", "GitHub üzerinden")} bize ulaşabilirsin.
                    </>,
                ],
            },
        ],
    },
    en: {
        title: "Privacy policy",
        effective: "Effective: 18 December 2026",
        updated: "Last updated: 19 December 2026",
        summaryH: "Summary",
        summary: [
            "There are no accounts, tracking cookies, ads or analytics.",
            "Your search queries and your IP address are never logged or stored.",
            "Search engines and other services see this server, not you.",
            "If you choose an interface language, the server uses a cookie containing only the language code to open pages in that language.",
        ],
        contentsH: "Contents",
        cols: ["Data", "Why", "How long", "Shared with"],
        about: {
            version: "Version",
            commit: "Commit",
            onion: "Onion address",
            none: "Not given",
            noOnion: "Not on this server",
            copy: "Copy",
            copied: "Copied",
        },
        sections: [
            {
                id: "scope",
                h: "Scope and operator",
                body: [
                    "This policy explains how your data is handled when you use the copy of the Encriva search engine running on this server. It covers every page and every search, AI and map feature.",
                    <>
                        Encriva is open-source software that anyone can run. The party operating this server
                        is responsible for this policy. If you use Encriva on someone else's server, its
                        operator is responsible. Source code: {ext(REPO, "github.com/voilabs/encriva-search")}
                        .
                    </>,
                ],
            },
            {
                id: "data",
                h: "Data we process",
                body: [
                    "Encriva processes only the data needed to give you the service you ask for, and only for as long as needed. The table below is all of it.",
                    {
                        table: [
                            [
                                "Interface language (encriva_ui cookie)",
                                "Rendering the page and its metadata in your language",
                                "180 days in your browser",
                                "Only this server",
                            ],
                            [
                                "Search query",
                                "Running the search, showing suggestions and instant answers",
                                "Only while the request is served, in memory",
                                "Search engines, on this server's behalf",
                            ],
                            [
                                "IP address",
                                "Making the connection and preventing abuse (rate limiting)",
                                "Not stored. Rate limiting keeps a digest (HMAC) under a key wiped every minute",
                                "No one",
                            ],
                            [
                                "Result cache",
                                "Answering the same search quickly",
                                "Briefly, in memory and encrypted (AES-256-GCM)",
                                "No one",
                            ],
                            [
                                "Location",
                                "Finding nearby places and directions on the map; only if you ask",
                                "Only while the request is served. Rounded to about 100 metres for nearby searches",
                                "Map and routing services, on this server's behalf",
                            ],
                            [
                                "AI requests",
                                "AI mode and summaries; only if you use them",
                                "Answers for a few hours at most, encrypted with a secret only your browser holds",
                                "The model provider chosen by the operator or by you",
                            ],
                            [
                                "Your own API key",
                                "Making the request with your account; only if you enter one",
                                "Kept encrypted in your browser, opened on the server only during a request",
                                "The provider the key belongs to",
                            ],
                        ],
                    },
                ],
            },
            {
                id: "not-collected",
                h: "Data we do not collect",
                body: [
                    "The following are never collected or used:",
                    {
                        list: [
                            "Tracking cookies and similar tracking technologies",
                            "User accounts, e-mail addresses or any other identity",
                            "Analytics, statistics and advertising tools",
                            "Browser fingerprints",
                            "Server access logs (logging is off entirely in the Docker setup)",
                        ],
                    },
                ],
            },
            {
                id: "browser",
                h: "What stays in your browser",
                body: [
                    "When you select a language in Settings or open a language link, this site stores only the two-letter language code in the encriva_ui cookie. An existing language preference in this browser is migrated too. The cookie contains no identifier or search history. Automatic detection works without a cookie. Reset Settings or clear site data to remove it.",
                    "The following are never sent to the server and live only in this browser's local storage (localStorage):",
                    {
                        list: [
                            "Interface preferences such as your theme and keyboard shortcuts",
                            "Your search history, only if you turn it on",
                            "Your AI chats",
                            "The last map view and the area you picked",
                        ],
                    },
                    "You can delete them at any time in Settings or by clearing this site's data in your browser.",
                ],
            },
            {
                id: "third-parties",
                h: "Third parties",
                body: [
                    <>
                        Search engines, Wikipedia, maps, weather and similar sources are queried by this
                        server; your IP address, cookies and browser details are not passed on to them. The
                        sources are listed on the {local("/credits", "Credits")} page.
                    </>,
                    "Thumbnails, site icons, map tiles, fonts and suggestions also come through this server. Apart from the exception below, your browser never connects to a third-party server.",
                    "Exception: when you choose to play a video, its player (YouTube's no-cookie mode, Vimeo or Dailymotion) loads directly from that service. This is always a separate, clearly marked choice.",
                    "The operator can route engine requests through the Tor network, and you can choose Tor-only searches in Settings.",
                    "To be listed in the directory of Encriva servers, this server may report its own address and version to api.encriva.com once a day. That report holds nothing about visitors or searches.",
                ],
            },
            {
                id: "legal-basis",
                h: "Legal basis",
                body: [
                    "Your search query is processed to provide the service you ask for. Your IP address is processed only for the length of the connection, for the security of the service and to prevent abuse; this rests on legitimate interest under Article 6(1)(f) GDPR and Article 5/2-f of the Turkish Personal Data Protection Law (KVKK, No. 6698).",
                    "Optional features such as location and AI work only when you use them.",
                ],
            },
            {
                id: "security",
                h: "Security",
                body: [
                    {
                        list: [
                            "Connections are encrypted with HTTPS. The server may also offer an onion address for Tor Browser users; through it the server does not see your IP address either.",
                            "Caches are encrypted; the encryption salt is new at every start and never written to disk.",
                            "When you open a result in private view this server fetches the page; the live view opens it in an isolated browser and streams it to you as a picture.",
                            "The page's security headers (Content-Security-Policy, no-referrer) stop the browser from connecting to other addresses or sending referrer information.",
                        ],
                    },
                ],
            },
            {
                id: "verify",
                h: "What you can verify yourself",
                body: [
                    "Part of this policy you can check with your browser's developer tools (F12):",
                    {
                        list: [
                            "After choosing a language, check Application › Cookies. The encriva_ui value contains only the language code.",
                            "Every request in the Network tab goes to this server.",
                            "In search requests the query is in the request body, not the address, so it never reaches access logs.",
                            "If you enter your own API key, only its encrypted form shows on the network.",
                        ],
                    },
                    "What happens inside the server you cannot see from your browser: while a search is served the query sits in the server's memory until the answer is ready, and the published code never writes it anywhere. If you would rather not trust the server, use the onion address, so it cannot know who searched; or run Encriva yourself.",
                ],
            },
            {
                id: "rights",
                h: "Your rights",
                body: [
                    "Under the GDPR and Article 11 of the KVKK you have the right to learn whether your data is processed, to ask for it to be corrected or deleted, and to object.",
                    "Because Encriva keeps no data that identifies you, there is usually no record of yours to find. What is stored in your browser you can delete yourself.",
                ],
            },
            {
                id: "children",
                h: "Children",
                body: [
                    "Encriva does not ask for anyone's age and builds no profile of any user. Safe search is moderate by default and can be made stricter in Settings.",
                ],
            },
            {
                id: "changes",
                h: "Changes",
                body: [
                    <>
                        When this policy changes, the date above is updated. The full history of changes is in
                        the source code: {ext(REPO + "/commits", "change history")}.
                    </>,
                ],
            },
            {
                id: "server",
                h: "This server and contact",
                body: [
                    "What this server says about itself. The version and commit let you compare the running code with the source code.",
                    { server: true },
                    <>
                        For questions, requests and security reports, reach us{" "}
                        {ext(REPO + "/issues", "on GitHub")}.
                    </>,
                ],
            },
        ],
    },
};

const P = "mt-3 text-[15px] leading-[1.75] text-foreground/85";
type Special = { list: ReactNode[] } | { table: Row[] } | { server: true };
const special = (b: Block): b is Special =>
    typeof b === "object" &&
    b !== null &&
    !Array.isArray(b) &&
    ("list" in b || "table" in b || "server" in b) &&
    !("$$typeof" in b);

type About = { version: string; commit: string | null; onion: string | null };

function ServerInfo({ tx }: { tx: Texts["about"] }) {
    const [a, setA] = useState<About | null | undefined>(undefined); // undefined: loading, null: no answer
    const [copied, setCopied] = useState(false);
    useEffect(() => {
        fetch("/api/about")
            .then((r) => (r.ok ? r.json() : null))
            .then(setA, () => setA(null));
    }, []);
    const quiet = (s: string) => (
        <span className="font-sans text-muted-foreground">{a === undefined ? "…" : s}</span>
    );
    const copy = (v: string) =>
        navigator.clipboard?.writeText(v).then(
            () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
            },
            () => {},
        );
    const row = (label: string, value: ReactNode, action?: ReactNode) => (
        <div className="flex flex-col gap-0.5 py-3 sm:flex-row sm:items-center sm:gap-4">
            <dt className="w-32 shrink-0 text-[13.5px] text-muted-foreground">{label}</dt>
            <dd className="flex min-w-0 flex-1 items-center gap-2">
                <span className="min-w-0 flex-1 break-all font-mono text-[13px]">{value}</span>
                {action}
            </dd>
        </div>
    );
    return (
        <dl className="mt-4 divide-y divide-border border-y border-border">
            {row(tx.version, a?.version || quiet(tx.none))}
            {row(
                tx.commit,
                a?.commit ? ext(`${REPO}/commit/${a.commit}`, a.commit.slice(0, 12)) : quiet(tx.none),
            )}
            {row(
                tx.onion,
                a?.onion ? <span className="select-all">{a.onion}</span> : quiet(tx.noOnion),
                a?.onion && (
                    <button
                        type="button"
                        onClick={() => copy(a.onion!)}
                        aria-label={copied ? tx.copied : tx.copy}
                        title={copied ? tx.copied : tx.copy}
                        className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                        {copied ? (
                            <Check className="size-3.5 text-brand-text" />
                        ) : (
                            <Copy className="size-3.5" />
                        )}
                    </button>
                ),
            )}
        </dl>
    );
}

/** The data table: a real table from sm up, one block per row on phones. */
function DataTable({ rows, cols }: { rows: Row[]; cols: Texts["cols"] }) {
    return (
        <>
            <div className="mt-5 hidden overflow-hidden rounded-2xl border border-border sm:block">
                <table className="w-full border-collapse text-left text-[13.5px] leading-relaxed">
                    <thead className="bg-foreground/[0.04]">
                        <tr>
                            {cols.map((c) => (
                                <th key={c} scope="col" className="px-4 py-3 font-medium">
                                    {c}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {rows.map((r) => (
                            <tr key={r[0]} className="align-top">
                                <th scope="row" className="w-[17%] px-4 py-3 font-medium">
                                    {r[0]}
                                </th>
                                {r.slice(1).map((c, i) => (
                                    <td key={i} className="px-4 py-3 text-foreground/80">
                                        {c}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="mt-5 divide-y divide-border border-y border-border sm:hidden">
                {rows.map((r) => (
                    <dl key={r[0]} className="py-4 text-[14px] leading-relaxed">
                        <dt className="text-[15px] font-medium">{r[0]}</dt>
                        {r.slice(1).map((c, i) => (
                            <div key={i} className="mt-2">
                                <dt className="text-[12.5px] text-muted-foreground">{cols[i + 1]}</dt>
                                <dd className="text-foreground/85">{c}</dd>
                            </div>
                        ))}
                    </dl>
                ))}
            </div>
        </>
    );
}

export default function PrivacyBody({ lang }: { lang: Lang }) {
    const d = TEXT[lang];
    const block = (b: Block, i: number) => {
        if (special(b) && "table" in b) return <DataTable key={i} rows={b.table} cols={d.cols} />;
        if (special(b) && "list" in b)
            return (
                <ul
                    key={i}
                    className="mt-3 flex flex-col gap-2 pl-5 text-[15px] leading-[1.7] text-foreground/85 marker:text-muted-foreground [list-style:disc]"
                >
                    {b.list.map((x, j) => (
                        <li key={j} className="pl-1">
                            {x}
                        </li>
                    ))}
                </ul>
            );
        if (special(b)) return <ServerInfo key={i} tx={d.about} />;
        return (
            <p key={i} className={P}>
                {b as ReactNode}
            </p>
        );
    };

    return (
        <div className="lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-14">
            {/* Contents: a column that stays in view from lg up, a list under the summary below that */}
            <nav aria-label={d.contentsH} className="hidden lg:block">
                <div className="sticky top-8">
                    <p className="text-[13px] font-medium text-muted-foreground">{d.contentsH}</p>
                    <ol className="mt-3 flex flex-col gap-1.5 text-[13.5px]">
                        {d.sections.map((s, i) => (
                            <li key={s.id}>
                                <a
                                    href={`#${s.id}`}
                                    className="flex gap-2 text-foreground/70 transition-colors hover:text-brand-text"
                                >
                                    <span className="w-5 shrink-0 tabular-nums text-muted-foreground">
                                        {i + 1}.
                                    </span>
                                    {s.h}
                                </a>
                            </li>
                        ))}
                    </ol>
                </div>
            </nav>

            <article className="min-w-0 max-w-[68ch]">
                <h1 className="font-display text-[34px] font-semibold leading-tight tracking-[-0.02em] sm:text-[40px]">
                    {d.title}
                </h1>
                <p className="mt-3 text-[13.5px] text-muted-foreground">
                    {d.effective} · {d.updated}
                </p>

                <aside
                    className="mt-8 rounded-2xl bg-foreground/[0.04] px-5 py-5 sm:px-6"
                    aria-labelledby="p-summary"
                >
                    <h2 id="p-summary" className="text-[15px] font-semibold">
                        {d.summaryH}
                    </h2>
                    <ul className="mt-3 flex flex-col gap-2">
                        {d.summary.map((s) => (
                            <li key={s} className="flex gap-3 text-[15px] leading-relaxed">
                                <Check className="mt-1 size-4 shrink-0 text-brand-text" strokeWidth={2.25} />
                                {s}
                            </li>
                        ))}
                    </ul>
                </aside>

                <nav aria-label={d.contentsH} className="mt-8 lg:hidden">
                    <p className="text-[13px] font-medium text-muted-foreground">{d.contentsH}</p>
                    <ol className="mt-2 grid gap-x-6 gap-y-1.5 text-[14px] sm:grid-cols-2">
                        {d.sections.map((s, i) => (
                            <li key={s.id}>
                                <a
                                    href={`#${s.id}`}
                                    className="flex gap-2 text-foreground/75 hover:text-brand-text"
                                >
                                    <span className="w-5 shrink-0 tabular-nums text-muted-foreground">
                                        {i + 1}.
                                    </span>
                                    {s.h}
                                </a>
                            </li>
                        ))}
                    </ol>
                </nav>

                {d.sections.map((s, i) => (
                    <section key={s.id} id={s.id} className="mt-12 scroll-mt-6" aria-labelledby={`h-${s.id}`}>
                        <h2 id={`h-${s.id}`} className="text-[20px] font-semibold tracking-[-0.01em]">
                            <span className="mr-2 tabular-nums text-muted-foreground">{i + 1}.</span>
                            {s.h}
                        </h2>
                        {s.body.map(block)}
                    </section>
                ))}
            </article>
        </div>
    );
}

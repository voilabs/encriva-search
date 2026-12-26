// What search engines show for the public pages, in every interface language (?uil=xx, the same codes as
// web/src/lib/i18n.ts). The page names are the app's own (web/src/i18n/*.json, test/seo.test.js keeps
// them equal); Astro renders each page with the corresponding dictionary.
export const PUBLIC_PAGES = ['/', '/ai', '/maps', '/privacy', '/credits'] as const;
export const PAGE_PATHS: readonly string[] = [
    ...PUBLIC_PAGES,
    '/search',
    '/settings',
    '/browser',
    '/404',
    '/429',
    '/500',
];
export type SeoPage = (typeof PUBLIC_PAGES)[number];
type Text = {
    locale: string;
    tagline: string;
    names: Record<Exclude<SeoPage, '/'>, string>;
    desc: Record<SeoPage, string>;
};

export const SEO_TEXT: Record<string, Text> = {
    tr: {
        locale: 'tr_TR',
        tagline: 'Anonim meta arama motoru',
        names: { '/ai': 'AI Modu', '/maps': 'Haritalar', '/privacy': 'Gizlilik', '/credits': 'Teşekkürler' },
        desc: {
            '/': "Encriva, aramalarını kaydetmeyen, reklamsız ve anonim bir meta arama motoru. Tek aramada 190'dan fazla motorun sonuçlarını toplar; IP adresini ve aradıklarını sitelere ya da arama motorlarına vermez.",
            '/ai': "Encriva AI Modu: sorunu yaz, Encriva web'de anonim olarak arasın ve kaynaklarını göstererek özetlesin. Konuşmalar sunucuda saklanmaz.",
            '/maps':
                'Encriva Haritalar: yer ara, yol tarifi al, toplu taşıma seçeneklerini gör. İstekler Encriva üzerinden gider: tarayıcın harita servislerine doğrudan bağlanmaz.',
            '/privacy':
                'Encriva gizlilik politikası: hangi verinin hiç toplanmadığı, neyin yalnızca tarayıcında kaldığı ve bunları nasıl kendin doğrulayabileceğin.',
            '/credits': "Encriva'yı mümkün kılan açık kaynak projeler, veri kaynakları ve arama motorları.",
        },
    },
    en: {
        locale: 'en_US',
        tagline: 'Anonymous metasearch engine',
        names: { '/ai': 'AI Mode', '/maps': 'Maps', '/privacy': 'Privacy', '/credits': 'Credits' },
        desc: {
            '/': 'Encriva is an anonymous, ad-free metasearch engine that keeps no record of your searches. One search gathers results from more than 190 engines; your IP address and your words are never handed to sites or search engines.',
            '/ai': 'Encriva AI Mode: ask a question, Encriva searches the web anonymously and sums it up with its sources. Conversations are not kept on the server.',
            '/maps':
                'Encriva Maps: find places, get directions and see public transport. Requests go through Encriva: your browser never connects to the map services.',
            '/privacy':
                'The Encriva privacy policy: what is never collected, what stays only in your browser, and how you can check it yourself.',
            '/credits':
                'The open source projects, data sources and search engines that make Encriva possible.',
        },
    },
    de: {
        locale: 'de_DE',
        tagline: 'Anonyme Metasuchmaschine',
        names: {
            '/ai': 'KI-Modus',
            '/maps': 'Karten',
            '/privacy': 'Datenschutz',
            '/credits': 'Danksagungen',
        },
        desc: {
            '/': 'Encriva ist eine anonyme, werbefreie Metasuchmaschine, die deine Suchen nicht speichert. Eine Suche sammelt Ergebnisse aus über 190 Suchmaschinen; deine IP-Adresse und deine Suchbegriffe gehen weder an Websites noch an Suchmaschinen.',
            '/ai': 'Encriva KI-Modus: Stell eine Frage, Encriva durchsucht das Web anonym und fasst die Antwort mit Quellen zusammen. Unterhaltungen werden nicht auf dem Server gespeichert.',
            '/maps':
                'Encriva Karten: Orte finden, Routen planen, öffentliche Verkehrsmittel sehen. Anfragen laufen über Encriva: dein Browser verbindet sich nie direkt mit den Kartendiensten.',
            '/privacy':
                'Die Datenschutzerklärung von Encriva: was nie erhoben wird, was nur in deinem Browser bleibt und wie du das selbst prüfen kannst.',
            '/credits':
                'Die Open-Source-Projekte, Datenquellen und Suchmaschinen, die Encriva möglich machen.',
        },
    },
    fr: {
        locale: 'fr_FR',
        tagline: 'Métamoteur de recherche anonyme',
        names: {
            '/ai': 'Mode IA',
            '/maps': 'Cartes',
            '/privacy': 'Confidentialité',
            '/credits': 'Remerciements',
        },
        desc: {
            '/': "Encriva est un métamoteur de recherche anonyme et sans publicité qui n'enregistre pas vos recherches. Une recherche réunit les résultats de plus de 190 moteurs ; votre adresse IP et vos mots ne sont jamais transmis aux sites ni aux moteurs.",
            '/ai': "Mode IA d'Encriva : posez une question, Encriva cherche anonymement sur le web et résume la réponse avec ses sources. Les conversations ne sont pas conservées sur le serveur.",
            '/maps':
                "Cartes d'Encriva : trouvez des lieux, obtenez des itinéraires, voyez les transports en commun. Les requêtes passent par Encriva : votre navigateur ne contacte jamais les services de cartes.",
            '/privacy':
                "La politique de confidentialité d'Encriva : ce qui n'est jamais collecté, ce qui reste uniquement dans votre navigateur et comment le vérifier vous-même.",
            '/credits':
                'Les projets open source, sources de données et moteurs de recherche qui rendent Encriva possible.',
        },
    },
    es: {
        locale: 'es_ES',
        tagline: 'Metabuscador anónimo',
        names: {
            '/ai': 'Modo IA',
            '/maps': 'Mapas',
            '/privacy': 'Privacidad',
            '/credits': 'Agradecimientos',
        },
        desc: {
            '/': 'Encriva es un metabuscador anónimo y sin anuncios que no guarda tus búsquedas. Una búsqueda reúne resultados de más de 190 motores; tu dirección IP y tus palabras nunca llegan a los sitios ni a los buscadores.',
            '/ai': 'Modo IA de Encriva: haz una pregunta, Encriva busca en la web de forma anónima y la resume con sus fuentes. Las conversaciones no se guardan en el servidor.',
            '/maps':
                'Mapas de Encriva: busca lugares, obtén rutas y consulta el transporte público. Las peticiones pasan por Encriva: tu navegador nunca se conecta a los servicios de mapas.',
            '/privacy':
                'La política de privacidad de Encriva: qué no se recoge nunca, qué se queda solo en tu navegador y cómo comprobarlo tú mismo.',
            '/credits':
                'Los proyectos de código abierto, fuentes de datos y buscadores que hacen posible Encriva.',
        },
    },
    pt: {
        locale: 'pt_BR',
        tagline: 'Metabuscador anônimo',
        names: {
            '/ai': 'Modo IA',
            '/maps': 'Mapas',
            '/privacy': 'Privacidade',
            '/credits': 'Agradecimentos',
        },
        desc: {
            '/': 'Encriva é um metabuscador anônimo e sem anúncios que não guarda suas buscas. Uma busca reúne resultados de mais de 190 mecanismos; seu endereço IP e suas palavras nunca chegam aos sites nem aos buscadores.',
            '/ai': 'Modo IA do Encriva: faça uma pergunta, o Encriva pesquisa a web de forma anônima e resume a resposta com as fontes. As conversas não ficam guardadas no servidor.',
            '/maps':
                'Mapas do Encriva: encontre lugares, trace rotas e veja o transporte público. Os pedidos passam pelo Encriva: seu navegador nunca se conecta aos serviços de mapas.',
            '/privacy':
                'A política de privacidade do Encriva: o que nunca é coletado, o que fica só no seu navegador e como você mesmo pode verificar.',
            '/credits':
                'Os projetos de código aberto, fontes de dados e buscadores que tornam o Encriva possível.',
        },
    },
    it: {
        locale: 'it_IT',
        tagline: 'Metamotore di ricerca anonimo',
        names: {
            '/ai': 'Modalità IA',
            '/maps': 'Mappe',
            '/privacy': 'Privacy',
            '/credits': 'Ringraziamenti',
        },
        desc: {
            '/': 'Encriva è un metamotore di ricerca anonimo e senza pubblicità che non registra le tue ricerche. Una ricerca raccoglie i risultati di oltre 190 motori; il tuo indirizzo IP e le tue parole non arrivano mai ai siti né ai motori di ricerca.',
            '/ai': 'Modalità IA di Encriva: fai una domanda, Encriva cerca sul web in modo anonimo e riassume la risposta con le fonti. Le conversazioni non vengono conservate sul server.',
            '/maps':
                'Mappe di Encriva: trova luoghi, ottieni indicazioni e vedi i mezzi pubblici. Le richieste passano da Encriva: il tuo browser non si collega mai ai servizi di mappe.',
            '/privacy':
                "L'informativa sulla privacy di Encriva: cosa non viene mai raccolto, cosa resta solo nel tuo browser e come verificarlo da solo.",
            '/credits':
                'I progetti open source, le fonti di dati e i motori di ricerca che rendono possibile Encriva.',
        },
    },
    nl: {
        locale: 'nl_NL',
        tagline: 'Anonieme metazoekmachine',
        names: { '/ai': 'AI-modus', '/maps': 'Kaarten', '/privacy': 'Privacy', '/credits': 'Dankwoord' },
        desc: {
            '/': 'Encriva is een anonieme, reclamevrije metazoekmachine die je zoekopdrachten niet bewaart. Eén zoekopdracht verzamelt resultaten van meer dan 190 zoekmachines; je IP-adres en je zoekwoorden gaan nooit naar websites of zoekmachines.',
            '/ai': 'Encriva AI-modus: stel een vraag, Encriva zoekt anoniem op het web en vat het antwoord samen met bronnen. Gesprekken worden niet op de server bewaard.',
            '/maps':
                'Encriva Kaarten: zoek plaatsen, plan routes en bekijk het openbaar vervoer. Verzoeken lopen via Encriva: je browser maakt nooit zelf verbinding met de kaartdiensten.',
            '/privacy':
                'Het privacybeleid van Encriva: wat nooit wordt verzameld, wat alleen in je browser blijft en hoe je dat zelf kunt controleren.',
            '/credits': 'De opensourceprojecten, gegevensbronnen en zoekmachines die Encriva mogelijk maken.',
        },
    },
    pl: {
        locale: 'pl_PL',
        tagline: 'Anonimowa metawyszukiwarka',
        names: { '/ai': 'Tryb AI', '/maps': 'Mapy', '/privacy': 'Prywatność', '/credits': 'Podziękowania' },
        desc: {
            '/': 'Encriva to anonimowa metawyszukiwarka bez reklam, która nie zapisuje Twoich wyszukiwań. Jedno wyszukiwanie zbiera wyniki z ponad 190 wyszukiwarek; Twój adres IP i Twoje słowa nigdy nie trafiają do stron ani wyszukiwarek.',
            '/ai': 'Tryb AI Encriva: zadaj pytanie, a Encriva anonimowo przeszuka sieć i podsumuje odpowiedź ze źródłami. Rozmowy nie są przechowywane na serwerze.',
            '/maps':
                'Mapy Encriva: szukaj miejsc, wyznaczaj trasy i sprawdzaj komunikację miejską. Zapytania idą przez Encrivę: Twoja przeglądarka nigdy nie łączy się z usługami map.',
            '/privacy':
                'Polityka prywatności Encriva: czego nigdy nie zbieramy, co zostaje tylko w Twojej przeglądarce i jak możesz to sam sprawdzić.',
            '/credits': 'Projekty open source, źródła danych i wyszukiwarki, dzięki którym istnieje Encriva.',
        },
    },
    ru: {
        locale: 'ru_RU',
        tagline: 'Анонимная метапоисковая система',
        names: {
            '/ai': 'Режим ИИ',
            '/maps': 'Карты',
            '/privacy': 'Конфиденциальность',
            '/credits': 'Благодарности',
        },
        desc: {
            '/': 'Encriva — анонимная метапоисковая система без рекламы, которая не сохраняет ваши запросы. Один поиск собирает результаты более чем 190 поисковиков; ваш IP-адрес и ваши запросы не передаются ни сайтам, ни поисковым системам.',
            '/ai': 'Режим ИИ в Encriva: задайте вопрос, Encriva анонимно найдёт ответ в интернете и кратко изложит его с источниками. Разговоры не хранятся на сервере.',
            '/maps':
                'Карты Encriva: ищите места, стройте маршруты, смотрите общественный транспорт. Запросы идут через Encriva: ваш браузер не подключается к картографическим сервисам напрямую.',
            '/privacy':
                'Политика конфиденциальности Encriva: что никогда не собирается, что остаётся только в вашем браузере и как это проверить самому.',
            '/credits':
                'Проекты с открытым исходным кодом, источники данных и поисковые системы, благодаря которым существует Encriva.',
        },
    },
    uk: {
        locale: 'uk_UA',
        tagline: 'Анонімна метапошукова система',
        names: { '/ai': 'Режим ШІ', '/maps': 'Карти', '/privacy': 'Конфіденційність', '/credits': 'Подяки' },
        desc: {
            '/': 'Encriva — анонімна метапошукова система без реклами, яка не зберігає ваші запити. Один пошук збирає результати понад 190 пошукових систем; ваша IP-адреса та ваші запити не потрапляють ні до сайтів, ні до пошуковиків.',
            '/ai': 'Режим ШІ в Encriva: поставте запитання, Encriva анонімно знайде відповідь в інтернеті й підсумує її з джерелами. Розмови не зберігаються на сервері.',
            '/maps':
                'Карти Encriva: шукайте місця, прокладайте маршрути, дивіться громадський транспорт. Запити йдуть через Encriva: ваш браузер не з’єднується з картографічними сервісами напряму.',
            '/privacy':
                'Політика конфіденційності Encriva: що ніколи не збирається, що залишається лише у вашому браузері і як це перевірити самостійно.',
            '/credits':
                'Проєкти з відкритим кодом, джерела даних і пошукові системи, завдяки яким існує Encriva.',
        },
    },
    az: {
        locale: 'az_AZ',
        tagline: 'Anonim meta axtarış sistemi',
        names: {
            '/ai': 'AI Rejimi',
            '/maps': 'Xəritələr',
            '/privacy': 'Məxfilik',
            '/credits': 'Təşəkkürlər',
        },
        desc: {
            '/': 'Encriva axtarışlarınızı yadda saxlamayan, reklamsız və anonim meta axtarış sistemidir. Bir axtarışda 190-dan çox sistemin nəticələrini toplayır; IP ünvanınız və axtardıqlarınız saytlara və ya axtarış sistemlərinə verilmir.',
            '/ai': 'Encriva AI Rejimi: sualınızı yazın, Encriva vebdə anonim axtarsın və mənbələri ilə xülasə etsin. Söhbətlər serverdə saxlanılmır.',
            '/maps':
                'Encriva Xəritələr: yer axtarın, marşrut alın, ictimai nəqliyyatı görün. Sorğular Encriva üzərindən gedir: brauzeriniz xəritə xidmətlərinə birbaşa qoşulmur.',
            '/privacy':
                'Encriva məxfilik siyasəti: hansı məlumatın heç toplanmadığı, nəyin yalnız brauzerinizdə qaldığı və bunu özünüz necə yoxlaya biləcəyiniz.',
            '/credits':
                'Encriva-nı mümkün edən açıq mənbəli layihələr, məlumat mənbələri və axtarış sistemləri.',
        },
    },
    ja: {
        locale: 'ja_JP',
        tagline: '匿名のメタ検索エンジン',
        names: { '/ai': 'AIモード', '/maps': '地図', '/privacy': 'プライバシー', '/credits': '謝辞' },
        desc: {
            '/': 'Encriva は検索履歴を記録しない、広告のない匿名のメタ検索エンジンです。1 回の検索で 190 以上の検索エンジンの結果をまとめ、あなたの IP アドレスや検索語をサイトや検索エンジンに渡しません。',
            '/ai': 'Encriva AIモード：質問すると、Encriva が匿名でウェブを検索し、出典付きで要約します。会話はサーバーに保存されません。',
            '/maps':
                'Encriva 地図：場所の検索、経路案内、公共交通機関の確認。リクエストは Encriva を経由し、ブラウザが地図サービスに直接接続することはありません。',
            '/privacy':
                'Encriva のプライバシーポリシー：収集しないもの、ブラウザ内だけに残るもの、そしてそれを自分で確かめる方法。',
            '/credits': 'Encriva を支えるオープンソースプロジェクト、データソース、検索エンジン。',
        },
    },
    ko: {
        locale: 'ko_KR',
        tagline: '익명 메타 검색 엔진',
        names: { '/ai': 'AI 모드', '/maps': '지도', '/privacy': '개인정보 보호', '/credits': '감사의 말' },
        desc: {
            '/': 'Encriva는 검색 기록을 남기지 않는 광고 없는 익명 메타 검색 엔진입니다. 한 번의 검색으로 190개가 넘는 검색 엔진의 결과를 모으며, IP 주소와 검색어를 사이트나 검색 엔진에 넘기지 않습니다.',
            '/ai': 'Encriva AI 모드: 질문하면 Encriva가 웹을 익명으로 검색하고 출처와 함께 요약합니다. 대화는 서버에 저장되지 않습니다.',
            '/maps':
                'Encriva 지도: 장소 검색, 길찾기, 대중교통 확인. 요청은 Encriva를 거치므로 브라우저가 지도 서비스에 직접 연결되지 않습니다.',
            '/privacy':
                'Encriva 개인정보 처리방침: 절대 수집하지 않는 것, 브라우저에만 남는 것, 그리고 직접 확인하는 방법.',
            '/credits': 'Encriva를 가능하게 하는 오픈소스 프로젝트, 데이터 출처, 검색 엔진.',
        },
    },
    zh: {
        locale: 'zh_CN',
        tagline: '匿名元搜索引擎',
        names: { '/ai': 'AI 模式', '/maps': '地图', '/privacy': '隐私', '/credits': '致谢' },
        desc: {
            '/': 'Encriva 是一个不记录搜索、无广告的匿名元搜索引擎。一次搜索汇集 190 多个搜索引擎的结果，你的 IP 地址和搜索词不会交给任何网站或搜索引擎。',
            '/ai': 'Encriva AI 模式：提出问题，Encriva 会匿名搜索网络并附上来源进行总结。对话不会保存在服务器上。',
            '/maps':
                'Encriva 地图：查找地点、规划路线、查看公共交通。请求经由 Encriva 发出：你的浏览器不会直接连接地图服务。',
            '/privacy': 'Encriva 隐私政策：哪些数据从不收集，哪些只留在你的浏览器中，以及如何自行验证。',
            '/credits': '让 Encriva 成为可能的开源项目、数据来源和搜索引擎。',
        },
    },
};

/** Title and description of a public page in a language (English when the language is not known). */
export function seoText(page: SeoPage, lang: string) {
    const t = Object.hasOwn(SEO_TEXT, lang) ? SEO_TEXT[lang]! : SEO_TEXT.en!;
    return {
        title: page === '/' ? `Encriva — ${t.tagline}` : `${t.names[page]} — Encriva`,
        desc: t.desc[page],
        locale: t.locale,
        alt: 'Encriva',
    }; // the share picture shows only the name
}

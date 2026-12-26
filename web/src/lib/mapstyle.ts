// Encriva's own map style for the vector tiles our server carries: OpenMapTiles' schema (OpenFreeMap,
// MapTiler, Stadia) or Protomaps' (a local PMTiles file, Protomaps API). One light palette, as the big map apps
// have: clear blue water, mint parks, slate motorways over pale grey-blue streets, route numbers on small signs,
// every kind of place in its own hue. The map is always light, whatever the page's theme. The browser asks only
// us: tiles from /vt, glyphs from /glyphs; there is no sprite (the signs are drawn here, see `sign`).
import type { StyleSpecification, ExpressionSpecification } from "maplibre-gl";

/** The colours of the map. The kinds of place have the hues of the pins (components/PlaceIcon.tsx KIND_HUE), a shade deeper. */
export const MAP_COLORS = {
    land: "#f6f6f7",
    farm: "#f3f1ea",
    sand: "#f6efdf",
    water: "#92d8ee",
    waterLine: "#92d8ee",
    park: "#c9efd6",
    wood: "#d5f3df",
    build: "#e9eaee",
    buildLine: "#dcdfe5",
    street: "#e1e6ed",
    streetNear: "#d3dae4",
    road: "#c2cddb",
    highway: "#8fa3c4",
    highwayCase: "#7288ae",
    path: "#cfd6df",
    rail: "#c3c8d0",
    border: "#9aa2ae",
    label: "#566170",
    labelStrong: "#23272e",
    village: "#3d444e",
    halo: "#ffffff",
    waterLabel: "#2b7d95",
    roadLabel: "#4d5866",
    house: "#8b93a0",
    poi: "#5f7386",
    poiFood: "#b85a0c",
    poiGreen: "#14804a",
    poiShop: "#0f6dc4",
    poiCulture: "#7a45cf",
    poiHealth: "#cf2f41",
    poiTransit: "#3a5f9e",
    poiStay: "#c42f87",
    hospital: "#fce4e6",
    school: "#eceef4",
    industrial: "#efeff2",
    airport: "#e8ebf8",
    runway: "#d9def0",
} as const;
export type MapColors = Record<keyof typeof MAP_COLORS, string>;

/** Road signs to stretch around a route number: orange for motorways, green for European routes, blue for other main roads. */
export const SIGNS = {
    "sign-motorway": ["#ffa63d", "#8a4b00"],
    "sign-europe": ["#2f8f46", "#ffffff"],
    "sign-main": ["#2f6fce", "#ffffff"],
} as const;
export function sign(id: keyof typeof SIGNS) {
    const cv = document.createElement("canvas"),
        x = cv.getContext("2d")!,
        [fill, edge] = SIGNS[id];
    cv.width = cv.height = 24;
    x.beginPath();
    x.roundRect(1, 1, 22, 22, 6);
    x.fillStyle = fill;
    x.fill();
    x.lineWidth = 2;
    x.strokeStyle = edge;
    x.stroke();
    return {
        image: x.getImageData(0, 0, 24, 24),
        options: {
            pixelRatio: 2,
            stretchX: [[8, 16]] as [number, number][],
            stretchY: [[8, 16]] as [number, number][],
            content: [4, 3, 20, 21] as [number, number, number, number],
        },
    };
}

const zw = (pairs: [number, number][]): ExpressionSpecification => [
    "interpolate",
    ["exponential", 1.6],
    ["zoom"],
    ...pairs.flat(),
];
const is = (key: string, ...v: string[]): ExpressionSpecification => ["in", ["get", key], ["literal", v]];
export type MapSchema = "openmaptiles" | "protomaps";

/** Where each part of the map is in a schema, so one set of layers draws both. */
function parts(schema: MapSchema) {
    if (schema === "protomaps") {
        const k = (...v: string[]) => is("kind", ...v);
        return {
            earth: "earth",
            water: "water",
            waterway: "water",
            landcover: "landcover",
            park: "landuse",
            building: "buildings",
            road: "roads",
            roadName: "roads",
            border: "boundaries",
            place: "places",
            waterName: "water",
            waterArea: ["==", ["geometry-type"], "Polygon"] as ExpressionSpecification,
            waterLine: ["==", ["geometry-type"], "LineString"] as ExpressionSpecification,
            wood: k("forest", "grassland", "scrub", "farmland", "barren"),
            parkF: k(
                "park",
                "garden",
                "playground",
                "grass",
                "recreation_ground",
                "golf_course",
                "cemetery",
                "nature_reserve",
                "pitch",
                "forest",
                "wood",
            ),
            roads: k("highway", "major_road", "minor_road"),
            minor: k("minor_road"),
            major: k("major_road"),
            highway: k("highway"),
            path: k("path"),
            rail: k("rail"),
            borderF: ["<=", ["to-number", ["get", "kind_detail"], 4], 4] as ExpressionSpecification,
            waterNameF: [
                "all",
                ["has", "name"],
                ["==", ["geometry-type"], "Point"],
            ] as ExpressionSpecification,
            small: k("neighbourhood", "macrohood"),
            village: "" as const,
            town: k("locality"),
            country: k("country"),
            size: ["coalesce", ["get", "population_rank"], 0] as ExpressionSpecification,
            big: 12,
            landuse: "landuse",
            landuseKind: ["get", "kind"] as ExpressionSpecification,
            housenumber: "",
            aeroway: "",
            ref: "shield_text",
            motorway: k("highway"),
            trunk: k("major_road"),
            poi: "pois",
            poiF: ["<=", ["coalesce", ["get", "min_zoom"], 20], 17] as ExpressionSpecification,
            poiKind: ["get", "kind"] as ExpressionSpecification,
        };
    }
    const c = (...v: string[]) => is("class", ...v);
    return {
        earth: "",
        water: "water",
        waterway: "waterway",
        landcover: "landcover",
        park: "park",
        building: "building",
        road: "transportation",
        roadName: "transportation_name",
        border: "boundary",
        place: "place",
        waterName: "water_name",
        waterArea: ["literal", true] as ExpressionSpecification,
        waterLine: ["literal", true] as ExpressionSpecification,
        wood: c("wood", "grass", "scrub", "farmland", "sand"),
        parkF: ["literal", true] as ExpressionSpecification,
        roads: c("motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"),
        minor: c("minor", "service"),
        major: c("primary", "secondary", "tertiary"),
        highway: c("motorway", "trunk"),
        path: c("path", "track"),
        rail: c("rail", "transit"),
        borderF: [
            "all",
            ["<=", ["get", "admin_level"], 4],
            ["!=", ["get", "maritime"], 1],
        ] as ExpressionSpecification,
        waterNameF: ["has", "name"] as ExpressionSpecification,
        small: c("suburb", "quarter", "neighbourhood"),
        village: c("village", "hamlet", "island"),
        town: c("city", "town"),
        country: c("country"),
        // OpenMapTiles ranks places 1 (biggest) upwards; turned round so big places get big type as with Protomaps.
        size: ["-", 20, ["coalesce", ["get", "rank"], 20]] as ExpressionSpecification,
        big: 14,
        landuse: "landuse",
        landuseKind: ["get", "class"] as ExpressionSpecification,
        housenumber: "housenumber",
        aeroway: "aeroway",
        ref: "ref",
        motorway: c("motorway"),
        trunk: c("trunk"),
        poi: "poi",
        poiF: ["<=", ["coalesce", ["get", "rank"], 99], 30] as ExpressionSpecification,
        poiKind: ["coalesce", ["get", "subclass"], ["get", "class"]] as ExpressionSpecification,
    };
}

/**
 * The whole style. `lang`: labels in the reader's language where OSM has it ("name:tr"), else local
 * names. `schema`: how the server's tiles are laid out (its /api/maplayers says). `tor`: the server
 * fetches them through Tor. `max`: the deepest zoom the tiles have; deeper views stretch those.
 */
export function mapStyle(
    c: MapColors,
    lang: string,
    schema: MapSchema = "openmaptiles",
    tor = false,
    max = 14,
): StyleSpecification {
    const l = lang.split("-")[0];
    const p = parts(schema);
    const name: ExpressionSpecification = ["coalesce", ["get", `name:${l}`], ["get", "name"]];
    const font = ["Noto Sans Regular"],
        fontMed = ["Noto Sans Bold"];
    const origin = typeof location !== "undefined" ? location.origin : "",
        q = tor ? "?tor=1" : "";
    const src = { source: "osm" };
    const k = p.poiKind;
    const poiColor: ExpressionSpecification = [
        "match",
        k,
        [
            "restaurant",
            "fast_food",
            "cafe",
            "bar",
            "pub",
            "ice_cream",
            "bakery",
            "food_court",
            "beer",
            "biergarten",
            "alcohol_shop",
            "confectionery",
        ],
        c.poiFood,
        [
            "park",
            "garden",
            "playground",
            "nature_reserve",
            "zoo",
            "pitch",
            "sports_centre",
            "stadium",
            "dog_park",
            "golf",
        ],
        c.poiGreen,
        [
            "shop",
            "clothes",
            "supermarket",
            "convenience",
            "mall",
            "department_store",
            "grocery",
            "books",
            "gift",
            "jewelry",
            "shoes",
            "marketplace",
            "hairdresser",
            "florist",
        ],
        c.poiShop,
        [
            "museum",
            "attraction",
            "monument",
            "memorial",
            "castle",
            "artwork",
            "theatre",
            "cinema",
            "gallery",
            "arts_centre",
            "place_of_worship",
            "religion",
            "viewpoint",
            "historic",
            "ruins",
            "tower",
            "library",
        ],
        c.poiCulture,
        ["hospital", "clinic", "doctors", "pharmacy", "dentist", "veterinary"],
        c.poiHealth,
        [
            "bus",
            "bus_stop",
            "railway",
            "station",
            "subway",
            "tram_stop",
            "ferry_terminal",
            "aerialway",
            "airport",
            "fuel",
            "parking",
            "bicycle_rental",
            "harbor",
        ],
        c.poiTransit,
        ["hotel", "lodging", "hostel", "guest_house", "motel"],
        c.poiStay,
        c.poi,
    ];
    const ref0: ExpressionSpecification = ["to-string", ["get", p.ref]];
    const ref: ExpressionSpecification = [
        "case",
        ["in", ";", ref0],
        ["slice", ref0, 0, ["index-of", ";", ref0]],
        ref0,
    ];
    // Turkey's motorways ("O-1") are partly mapped as trunk roads; their number says what they are.
    const isMotorway: ExpressionSpecification = ["any", p.motorway, ["==", ["slice", ref, 0, 2], "O-"]];
    const roadF = (f: ExpressionSpecification): ExpressionSpecification =>
        schema === "openmaptiles" ? ["all", f, ["!=", ["get", "brunnel"], "tunnel"]] : f;
    return {
        version: 8,
        glyphs: `${origin}/glyphs/{fontstack}/{range}.pbf${q}`,
        sources: {
            osm: {
                type: "vector",
                tiles: [`${origin}/vt/{z}/{x}/{y}.mvt${q}`],
                maxzoom: max,
                attribution: "",
            },
        },
        layers: [
            { id: "bg", type: "background", paint: { "background-color": c.land } },
            ...(p.earth
                ? [
                      {
                          id: "earth",
                          type: "fill",
                          ...src,
                          "source-layer": p.earth,
                          paint: { "fill-color": c.land },
                      } as const,
                  ]
                : []),
            {
                id: "landcover",
                type: "fill",
                ...src,
                "source-layer": p.landcover,
                filter: p.wood,
                paint: {
                    "fill-color": [
                        "match",
                        p.landuseKind,
                        "farmland",
                        c.farm,
                        ["sand", "barren"],
                        c.sand,
                        "grass",
                        c.park,
                        c.wood,
                    ],
                    "fill-opacity": 0.9,
                },
            },
            // Grounds that map apps tint: hospitals, schools, industry.
            {
                id: "landuse",
                type: "fill",
                ...src,
                "source-layer": p.landuse,
                minzoom: 11,
                filter: is(
                    schema === "protomaps" ? "kind" : "class",
                    "hospital",
                    "school",
                    "university",
                    "college",
                    "kindergarten",
                    "industrial",
                    "railway",
                    "cemetery",
                    "stadium",
                    "pitch",
                    "playground",
                    "aerodrome",
                ),
                paint: {
                    "fill-color": [
                        "match",
                        p.landuseKind,
                        "hospital",
                        c.hospital,
                        ["school", "university", "college", "kindergarten"],
                        c.school,
                        ["cemetery", "stadium", "pitch", "playground"],
                        c.park,
                        "aerodrome",
                        c.airport,
                        c.industrial,
                    ],
                },
            },
            {
                id: "park",
                type: "fill",
                ...src,
                "source-layer": p.park,
                filter: p.parkF,
                paint: { "fill-color": c.park, "fill-opacity": schema === "protomaps" ? 1 : 0.45 },
            },
            {
                id: "water",
                type: "fill",
                ...src,
                "source-layer": p.water,
                filter: p.waterArea,
                paint: { "fill-color": c.water },
            },
            {
                id: "waterway",
                type: "line",
                ...src,
                "source-layer": p.waterway,
                minzoom: 11,
                filter: p.waterLine,
                paint: {
                    "line-color": c.waterLine,
                    "line-width": zw([
                        [11, 0.6],
                        [16, 2.5],
                    ]),
                },
            },
            ...(p.aeroway
                ? [
                      {
                          id: "airport",
                          type: "fill",
                          ...src,
                          "source-layer": p.aeroway,
                          minzoom: 10,
                          filter: ["==", ["geometry-type"], "Polygon"],
                          paint: {
                              "fill-color": [
                                  "match",
                                  ["get", "class"],
                                  ["runway", "taxiway", "apron", "helipad"],
                                  c.runway,
                                  c.airport,
                              ],
                          },
                      } as const,
                      {
                          id: "runway",
                          type: "line",
                          ...src,
                          "source-layer": p.aeroway,
                          minzoom: 10,
                          filter: ["==", ["geometry-type"], "LineString"],
                          paint: {
                              "line-color": c.runway,
                              "line-width": [
                                  "interpolate",
                                  ["exponential", 1.6],
                                  ["zoom"],
                                  10,
                                  ["match", ["get", "class"], "runway", 1, 0.3],
                                  17,
                                  ["match", ["get", "class"], "runway", 40, 14],
                              ],
                          },
                      } as const,
                  ]
                : []),
            {
                id: "building",
                type: "fill",
                ...src,
                "source-layer": p.building,
                minzoom: 14,
                paint: {
                    "fill-color": c.build,
                    "fill-outline-color": c.buildLine,
                    "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 1],
                },
            },
            {
                id: "path",
                type: "line",
                ...src,
                "source-layer": p.road,
                minzoom: 15,
                filter: p.path,
                paint: {
                    "line-color": c.path,
                    "line-width": zw([
                        [15, 0.8],
                        [18, 2.5],
                    ]),
                    "line-dasharray": [3, 1.5],
                },
            },
            {
                id: "rail",
                type: "line",
                ...src,
                "source-layer": p.road,
                minzoom: 11,
                filter: roadF(p.rail),
                paint: {
                    "line-color": c.rail,
                    "line-width": zw([
                        [11, 0.5],
                        [17, 1.5],
                    ]),
                    "line-dasharray": [3, 3],
                },
            },
            // Streets by rank, the greater over the lesser: no white roads, the land is the light part.
            {
                id: "road-minor",
                type: "line",
                ...src,
                "source-layer": p.road,
                minzoom: 12,
                filter: roadF(p.minor),
                layout: { "line-cap": "round", "line-join": "round" },
                paint: {
                    "line-color": ["interpolate", ["linear"], ["zoom"], 13, c.street, 16, c.streetNear],
                    "line-width": zw([
                        [12, 0.6],
                        [15, 2.4],
                        [18, 13],
                    ]),
                },
            },
            {
                id: "road-major",
                type: "line",
                ...src,
                "source-layer": p.road,
                minzoom: 8,
                filter: roadF(p.major),
                layout: { "line-cap": "round", "line-join": "round" },
                paint: {
                    "line-color": c.road,
                    "line-width": zw([
                        [8, 0.5],
                        [12, 1.5],
                        [15, 4.5],
                        [18, 19],
                    ]),
                },
            },
            {
                id: "highway-case",
                type: "line",
                ...src,
                "source-layer": p.road,
                minzoom: 9,
                filter: roadF(p.highway),
                layout: { "line-cap": "round", "line-join": "round" },
                paint: {
                    "line-color": c.highwayCase,
                    "line-width": zw([
                        [9, 2],
                        [12, 4.2],
                        [15, 8.6],
                        [18, 26],
                    ]),
                },
            },
            {
                id: "highway",
                type: "line",
                ...src,
                "source-layer": p.road,
                minzoom: 5,
                filter: roadF(p.highway),
                layout: { "line-cap": "round", "line-join": "round" },
                paint: {
                    "line-color": c.highway,
                    "line-width": zw([
                        [5, 0.6],
                        [9, 1.3],
                        [12, 3],
                        [15, 7],
                        [18, 23],
                    ]),
                },
            },
            {
                id: "border",
                type: "line",
                ...src,
                "source-layer": p.border,
                filter: p.borderF,
                paint: {
                    "line-color": c.border,
                    "line-width": zw([
                        [3, 0.6],
                        [10, 1.4],
                    ]),
                    "line-dasharray": [2, 2],
                },
            },
            {
                id: "water-label",
                type: "symbol",
                ...src,
                "source-layer": p.waterName,
                minzoom: 4,
                filter: p.waterNameF,
                layout: {
                    "text-field": name,
                    "text-font": font,
                    "text-size": 11.5,
                    "text-letter-spacing": 0.04,
                    "text-max-width": 8,
                },
                paint: { "text-color": c.waterLabel, "text-halo-color": c.water, "text-halo-width": 0.8 },
            },
            {
                id: "road-label",
                type: "symbol",
                ...src,
                "source-layer": p.roadName,
                minzoom: 14,
                filter: ["all", ["has", "name"], p.roads],
                layout: {
                    "symbol-placement": "line",
                    "text-field": name,
                    "text-font": font,
                    "text-size": zw([
                        [14, 10],
                        [18, 12.5],
                    ]),
                    "symbol-spacing": 400,
                },
                paint: { "text-color": c.roadLabel, "text-halo-color": c.halo, "text-halo-width": 1.5 },
            },
            // Route numbers ("O-3", "E80") on signs, upright along the road, from the country's view down. Of "O-3;E80" the first counts.
            {
                id: "sign",
                type: "symbol",
                ...src,
                "source-layer": p.roadName,
                minzoom: 6,
                filter: ["all", ["has", p.ref], ["any", p.motorway, p.trunk], ["<=", ["length", ref], 7]],
                layout: {
                    "symbol-placement": "line",
                    "symbol-spacing": ["interpolate", ["linear"], ["zoom"], 6, 160, 12, 320],
                    "symbol-sort-key": ["case", isMotorway, 0, 1],
                    "icon-image": [
                        "case",
                        ["==", ["slice", ref, 0, 1], "E"],
                        "sign-europe",
                        isMotorway,
                        "sign-motorway",
                        "sign-main",
                    ],
                    "icon-text-fit": "both",
                    "icon-text-fit-padding": [1, 3.5, 1, 3.5],
                    "icon-rotation-alignment": "viewport",
                    "text-rotation-alignment": "viewport",
                    "text-field": ref,
                    "text-font": fontMed,
                    "text-size": ["interpolate", ["linear"], ["zoom"], 7, 10.5, 12, 12],
                    "text-padding": 6,
                },
                paint: {
                    "text-color": [
                        "case",
                        ["==", ["slice", ref, 0, 1], "E"],
                        "#ffffff",
                        isMotorway,
                        "#2b1700",
                        "#ffffff",
                    ],
                },
            },
            // Points of interest are pins the map app draws itself (MapView). Protomaps has them in shallower tiles as well:
            // there they start as dots with a name.
            ...(schema === "protomaps"
                ? ([
                      {
                          id: "poi-dot",
                          type: "circle",
                          ...src,
                          "source-layer": p.poi,
                          minzoom: 13,
                          maxzoom: 14,
                          filter: ["all", p.poiF, ["has", "name"]],
                          paint: {
                              "circle-radius": ["interpolate", ["linear"], ["zoom"], 14, 2.5, 16, 3.5, 18, 5],
                              "circle-stroke-width": 1.2,
                              "circle-stroke-color": c.halo,
                              "circle-color": poiColor,
                          },
                      },
                      {
                          id: "poi-label",
                          type: "symbol",
                          ...src,
                          "source-layer": p.poi,
                          minzoom: 13.5,
                          maxzoom: 14,
                          filter: ["all", p.poiF, ["has", "name"]],
                          layout: {
                              "text-field": name,
                              "text-font": font,
                              "text-size": ["interpolate", ["linear"], ["zoom"], 14.5, 10, 17, 11.5],
                              "text-anchor": "top",
                              "text-offset": [0, 0.55],
                              "text-max-width": 8,
                              "text-optional": true,
                          },
                          paint: {
                              "text-color": poiColor,
                              "text-halo-color": c.halo,
                              "text-halo-width": 1.3,
                          },
                      },
                  ] as const)
                : []),
            ...(p.housenumber
                ? [
                      {
                          id: "housenumber",
                          type: "symbol",
                          ...src,
                          "source-layer": p.housenumber,
                          minzoom: 16.5,
                          layout: {
                              "text-field": ["get", "housenumber"],
                              "text-font": font,
                              "text-size": 9.5,
                              "text-padding": 4,
                          },
                          paint: { "text-color": c.house, "text-halo-color": c.halo, "text-halo-width": 1 },
                      } as const,
                  ]
                : []),
            {
                id: "place-small",
                type: "symbol",
                ...src,
                "source-layer": p.place,
                minzoom: 11,
                filter: p.small,
                layout: {
                    "text-field": name,
                    "text-font": font,
                    "text-size": zw([
                        [11, 11],
                        [16, 13.5],
                    ]),
                    "text-max-width": 7,
                },
                paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.4 },
            },
            // Nature parks and airports by name; OpenMapTiles puts a point with the name in each.
            ...(schema === "openmaptiles"
                ? [
                      {
                          id: "park-label",
                          type: "symbol",
                          ...src,
                          "source-layer": "park",
                          minzoom: 8,
                          filter: ["all", ["==", ["geometry-type"], "Point"], ["has", "name"]],
                          layout: {
                              "text-field": name,
                              "text-font": font,
                              "text-size": 12,
                              "text-max-width": 8,
                              "symbol-sort-key": ["coalesce", ["get", "rank"], 99],
                          },
                          paint: {
                              "text-color": c.poiGreen,
                              "text-halo-color": c.halo,
                              "text-halo-width": 1.4,
                          },
                      } as const,
                      {
                          id: "airport-label",
                          type: "symbol",
                          ...src,
                          "source-layer": "aerodrome_label",
                          minzoom: 8,
                          filter: ["has", "name"],
                          layout: {
                              "text-field": name,
                              "text-font": font,
                              "text-size": 12,
                              "text-max-width": 8,
                          },
                          paint: {
                              "text-color": c.poiTransit,
                              "text-halo-color": c.halo,
                              "text-halo-width": 1.4,
                          },
                      } as const,
                  ]
                : []),
            // Villages fill the gaps between the towns, as soon as the tiles have them.
            ...(p.village
                ? [
                      {
                          id: "place-village",
                          type: "symbol",
                          ...src,
                          "source-layer": p.place,
                          minzoom: 7.5,
                          filter: p.village,
                          layout: {
                              "text-field": name,
                              "text-font": font,
                              "text-size": ["interpolate", ["linear"], ["zoom"], 8, 11.5, 13, 13.5],
                              "text-max-width": 7,
                              "text-padding": 5,
                              "symbol-sort-key": ["coalesce", ["get", "rank"], 99],
                          },
                          paint: {
                              "text-color": c.village,
                              "text-halo-color": c.halo,
                              "text-halo-width": 1.5,
                          },
                      } as const,
                  ]
                : []),
            {
                id: "place-town",
                type: "symbol",
                ...src,
                "source-layer": p.place,
                minzoom: 5,
                filter: p.town,
                layout: {
                    "text-field": name,
                    "text-font": fontMed,
                    "text-size": [
                        "interpolate",
                        ["linear"],
                        ["zoom"],
                        5,
                        ["step", p.size, 11, p.big, 13.5],
                        9,
                        ["step", p.size, 12.5, p.big, 17],
                        12,
                        ["step", p.size, 14, p.big, 19],
                    ],
                    "text-max-width": 7,
                    "text-padding": 3,
                    "symbol-sort-key": ["-", 0, p.size],
                },
                paint: { "text-color": c.labelStrong, "text-halo-color": c.halo, "text-halo-width": 1.6 },
            },
            {
                id: "place-country",
                type: "symbol",
                ...src,
                "source-layer": p.place,
                maxzoom: 7,
                filter: p.country,
                layout: { "text-field": name, "text-font": fontMed, "text-size": 13, "text-max-width": 6 },
                paint: { "text-color": c.label, "text-halo-color": c.halo, "text-halo-width": 1.6 },
            },
        ],
    } as StyleSpecification;
}

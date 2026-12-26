// The map's credits: one small "Credits" button in the corner, and a dialog naming every source the
// map draws on (data, tiles, fonts, the services behind search and directions) with their licences.
import { useState, type ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { T, TN } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const A = ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand-text hover:underline">
        {children}
    </a>
);

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <section className="mt-5">
        <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
        <div className="mt-1.5 space-y-1.5">{children}</div>
    </section>
);

export default function MapCredits({
    style,
    credit,
    vector,
    className,
}: {
    /** The style shown ("std", "sade" or "sat"), whose tiles it draws, and the vector tiles' provider. */
    style: string;
    credit: "osm" | "eox" | "";
    vector?: string | null;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            {/* The short credit stays on the map (OSM's attribution guidelines ask for it there); the rest is in the dialog. */}
            <p
                className={cn(
                    "rounded-l-md bg-card/85 px-2 py-0.5 text-[11px] text-muted-foreground",
                    className,
                )}
            >
                {style === "sat" ? (
                    credit === "eox" && (
                        <a
                            href="https://s2maps.eu"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:text-foreground hover:underline"
                        >
                            Sentinel-2 cloudless · EOX
                        </a>
                    )
                ) : (
                    <a
                        href="https://www.openstreetmap.org/copyright"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-foreground hover:underline"
                    >
                        © OpenStreetMap
                    </a>
                )}
                {(style !== "sat" || credit === "eox") && " · "}
                <Dialog.Trigger className="transition-colors hover:text-foreground hover:underline">
                    {T("Emeği geçenler")}
                </Dialog.Trigger>
            </p>
            <Dialog.Portal>
                <Dialog.Backdrop className="fixed inset-0 z-[70] bg-black/30 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
                <Dialog.Popup className="fixed left-1/2 top-1/2 z-[70] max-h-[85dvh] w-[min(92vw,34rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border bg-popover p-6 text-[14px] leading-relaxed text-popover-foreground shadow-xl transition duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
                    <div className="flex items-start justify-between gap-4">
                        <Dialog.Title className="text-[17px] font-semibold">
                            {T("Harita kaynakları")}
                        </Dialog.Title>
                        <Dialog.Close
                            aria-label={T("Kapat")}
                            className="-m-1.5 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        >
                            <X className="size-4" />
                        </Dialog.Close>
                    </div>
                    <Dialog.Description className="mt-3 text-muted-foreground">
                        {T(
                            "Encriva Haritalar aşağıdaki kaynakların verilerini kullanır. Hepsine Encriva üzerinden bağlanılır; tarayıcınız bu sunucularla doğrudan konuşmaz.",
                        )}
                    </Dialog.Description>

                    <Section title={T("Harita verisi")}>
                        <p>
                            {TN("Harita verisi © {osm} katkıcılarına aittir ve {odbl} ile sunulur.", {
                                osm: <A href="https://www.openstreetmap.org/copyright">OpenStreetMap</A>,
                                odbl: (
                                    <A href="https://opendatacommons.org/licenses/odbl/">
                                        {T("Açık Veritabanı Lisansı (ODbL)")}
                                    </A>
                                ),
                            })}
                        </p>
                    </Section>

                    <Section title={T("Harita görüntüsü")}>
                        <ul className="list-disc space-y-1.5 pl-5">
                            {style === "std" && credit === "osm" && (
                                <li>
                                    {TN("Standart katman {osm} karo sunucusundan gelir.", {
                                        osm: (
                                            <A href="https://operations.osmfoundation.org/policies/tiles/">
                                                OpenStreetMap Foundation
                                            </A>
                                        ),
                                    })}
                                </li>
                            )}
                            {style === "sade" && vector && (
                                <li>{T("Vektör katman: {credit}", { credit: vector })}</li>
                            )}
                            {style === "sade" && <li>{T("Sade stil Encriva tarafından çizilir.")}</li>}
                            {style === "sat" && credit === "eox" && (
                                <li>
                                    {TN(
                                        "Uydu katmanı: {s2} (EOX IT Services GmbH), değiştirilmiş Copernicus Sentinel verisi içerir (2023), {lic} ile sunulur.",
                                        {
                                            s2: <A href="https://s2maps.eu">Sentinel-2 cloudless</A>,
                                            lic: (
                                                <A href="https://creativecommons.org/licenses/by-nc-sa/4.0/">
                                                    CC BY-NC-SA 4.0
                                                </A>
                                            ),
                                        },
                                    )}
                                </li>
                            )}
                            {style === "sat" && credit !== "eox" && <li>{T("Uydu görüntüsü")}</li>}
                            {style !== "sat" && style !== "sade" && credit !== "osm" && (
                                <li>
                                    {T("Harita karoları bu sunucunun yöneticisinin seçtiği kaynaktan gelir.")}
                                </li>
                            )}
                            <li>
                                {TN("Etiketler {noto} yazı tipiyle yazılır ({ofl}).", {
                                    noto: <A href="https://notofonts.github.io/">Noto Sans</A>,
                                    ofl: <A href="https://openfontlicense.org/">SIL Open Font License 1.1</A>,
                                })}
                            </li>
                        </ul>
                    </Section>

                    <Section title={T("Arama ve yol tarifi")}>
                        <ul className="list-disc space-y-1.5 pl-5">
                            <li>
                                {TN("Yer arama ve adresler: {photon}, {nominatim}", {
                                    photon: <A href="https://photon.komoot.io">Photon (komoot)</A>,
                                    nominatim: <A href="https://nominatim.org">Nominatim</A>,
                                })}
                            </li>
                            <li>
                                {TN("Yer ayrıntıları: {overpass}", {
                                    overpass: <A href="https://overpass-api.de">Overpass API</A>,
                                })}
                            </li>
                            <li>
                                {TN("Yol tarifi: {osrm}, {fossgis} sunucularında", {
                                    osrm: <A href="https://project-osrm.org">OSRM</A>,
                                    fossgis: (
                                        <A href="https://routing.openstreetmap.de/about.html">FOSSGIS</A>
                                    ),
                                })}
                            </li>
                            <li>
                                {TN("Toplu taşıma: {transitous} ve şehirlerin açık verisi", {
                                    transitous: <A href="https://transitous.org/sources/">Transitous</A>,
                                })}
                            </li>
                        </ul>
                    </Section>
                </Dialog.Popup>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

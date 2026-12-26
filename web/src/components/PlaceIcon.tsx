// One lucide glyph per kind of place (lib/places.ts), on the map's pins, in the list and on the chips.
import {
    Banknote,
    BedDouble,
    Building2,
    Bus,
    Coffee,
    Dumbbell,
    Fuel,
    GraduationCap,
    Hospital,
    Landmark,
    MapPin,
    Pill,
    ShoppingBag,
    SquareParking,
    TowerControl,
    Trees,
    UtensilsCrossed,
    Wine,
    type LucideIcon,
} from "lucide-react";
import { TX } from "@/lib/i18n";
import type { Kind } from "@/lib/places";

export const KIND_ICON: Record<Kind, LucideIcon> = {
    fuel: Fuel,
    cafe: Coffee,
    food: UtensilsCrossed,
    bar: Wine,
    museum: Landmark,
    sight: TowerControl,
    park: Trees,
    health: Hospital,
    pharmacy: Pill,
    school: GraduationCap,
    hotel: BedDouble,
    shop: ShoppingBag,
    worship: Landmark,
    transit: Bus,
    parking: SquareParking,
    bank: Banknote,
    sport: Dumbbell,
    area: Building2,
    place: MapPin,
};

/** Chip labels for the kinds (plural, as a filter reads). */
export const KIND_NAME: Record<Kind, string> = {
    fuel: TX("Akaryakıt"),
    cafe: TX("Kafeler"),
    food: TX("Restoranlar"),
    bar: TX("Barlar"),
    museum: TX("Müzeler"),
    sight: TX("Gezilecek yerler"),
    park: TX("Parklar"),
    health: TX("Sağlık"),
    pharmacy: TX("Eczaneler"),
    school: TX("Okullar"),
    hotel: TX("Oteller"),
    shop: TX("Mağazalar"),
    worship: TX("İbadet yerleri"),
    transit: TX("Ulaşım"),
    parking: TX("Otoparklar"),
    bank: TX("Bankalar"),
    sport: TX("Spor"),
    area: TX("Yerleşim yerleri"),
    place: TX("Yerler"),
};

/**
 * A clear hue per kind of place, as map apps colour their pins: food orange, shopping blue, health red, parks
 * green, sights violet, stays pink, the everyday rest slate. The same hues tint the base map's own points
 * (lib/mapstyle.ts); white glyphs sit on all of them. Plain places take the accent.
 */
export const KIND_HUE: Partial<Record<Kind, string>> = {
    food: "#ee7a1e",
    cafe: "#ee7a1e",
    bar: "#ee7a1e",
    shop: "#1a86e3",
    museum: "#9763e6",
    sight: "#9763e6",
    worship: "#6b8093",
    park: "#1f9d5c",
    sport: "#1f9d5c",
    health: "#ea4757",
    pharmacy: "#ea4757",
    transit: "#4a6fae",
    parking: "#4a6fae",
    fuel: "#4a6fae",
    hotel: "#e84aa3",
    school: "#6b8093",
    bank: "#6b8093",
};

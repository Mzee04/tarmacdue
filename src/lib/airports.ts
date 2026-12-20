/**
 * Airport codes for the boarding-pass card. Only real IATA codes are used:
 * a city that isn't listed is shown by name instead of an invented code.
 */
export const AIRPORTS: Record<string, string> = {
  // Nigeria
  lagos: "LOS",
  abuja: "ABV",
  "port harcourt": "PHC",
  kano: "KAN",
  enugu: "ENU",
  calabar: "CBQ",
  benin: "BNI",
  "benin city": "BNI",
  owerri: "QOW",
  uyo: "QUO",
  kaduna: "KAD",
  ibadan: "IBA",
  ilorin: "ILR",
  jos: "JOS",
  maiduguri: "MIU",
  sokoto: "SKO",
  yola: "YOL",
  warri: "QRW",
  asaba: "ABB",
  akure: "AKR",
  anambra: "ANA",
  awka: "ANA",
  minna: "MXJ",
  gombe: "GMO",
  bauchi: "BCU",
  katsina: "DKA",
  makurdi: "MDI",
  "ado ekiti": "ADO",
  zaria: "ZAR",
  // common international destinations
  london: "LHR",
  accra: "ACC",
  johannesburg: "JNB",
  dubai: "DXB",
  doha: "DOH",
  "new york": "JFK",
  amsterdam: "AMS",
  paris: "CDG",
  istanbul: "IST",
  "addis ababa": "ADD",
  nairobi: "NBO",
  cairo: "CAI",
  atlanta: "ATL",
  houston: "IAH",
  washington: "IAD",
  frankfurt: "FRA",
  jeddah: "JED",
  lome: "LFW",
  cotonou: "COO",
  douala: "DLA",
};

const KNOWN_CODES = new Set(Object.values(AIRPORTS));

function normalise(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(international|intl|airport|city)\b/g, " ")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Lagos (LOS)" → "Lagos"; empty → fallback */
export function cityName(place: string | undefined, fallback: string): string {
  if (!place || !place.trim()) return fallback;
  return place.replace(/\s*\([^)]*\)\s*/, " ").trim() || fallback;
}

/**
 * The code to print on the card, or null when the city isn't known.
 * A code the passenger typed in brackets ("Lagos (LOS)") is kept if it is a real code we know
 * or three letters; otherwise the city name is looked up.
 */
export function airportCode(place: string | undefined): string | null {
  if (!place || !place.trim()) return null;
  const inParens = /\(([A-Za-z]{3})\)/.exec(place);
  if (inParens) return inParens[1].toUpperCase();
  const bare = place.trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(bare) && KNOWN_CODES.has(bare)) return bare;
  const key = normalise(place.replace(/\([^)]*\)/g, " "));
  if (AIRPORTS[key]) return AIRPORTS[key];
  // "Lagos, Nigeria" → lagos
  const first = normalise(place.split(",")[0]);
  return AIRPORTS[first] ?? null;
}

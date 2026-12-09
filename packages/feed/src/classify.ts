import type { Severity } from "@repo/types";

/**
 * Local severity and location classification for feed items.
 *
 * RSS carries neither, so without this the ring loses two of its channels.
 * This is a keyword heuristic, NOT analysis: it mirrors the slot `apps/jobs`
 * fills with Workers AI behind its `AiProcessor` interface. Doing it locally
 * keeps `/api/feed` free of per-request inference cost, and swapping in the
 * real classifier later replaces these two functions and nothing else.
 */

/**
 * Evaluated most severe first; the first match wins. Unmatched items default
 * to "medium", the same fallback `apps/jobs` uses when an AI batch fails.
 */
const SEVERITY_RULES: readonly (readonly [Severity, RegExp])[] = [
  [
    "critical",
    /\b(?:war|invasion|invades?|genocide|massacre|airstrikes?|bombing|shelling|nuclear|famine|tsunami|earthquakes?|coup|state of emergency|mass shooting)\b/i,
  ],
  [
    // `injur\w*|wounded` is here because of a real miss: "Houthi rebels strike
    // skyscraper in Saudi capital ... injuring at least 13 people" scored
    // medium, since no rule covered injuries and "strike" matched the
    // labour-action pattern below. Casualties outrank the ambiguous word.
    "high",
    /\b(?:killed|dead|deaths?|casualt\w*|injur\w*|wounded|wildfires?|floods?|flooding|hurricanes?|cyclones?|evacuat\w*|clashes?|sanctions?|indicted?|resign\w*|crash(?:ed|es)?|outbreak|epidemic|drought|siege|hostages?)\b/i,
  ],
  [
    "medium",
    /\b(?:election\w*|vote[sd]?|summit|talks|negotiat\w*|inflation|tariffs?|court|ruling|verdict|trial|budget|deal|agreement|treaty|protests?|strike[sd]?|recall|ban(?:s|ned)?)\b/i,
  ],
];

/**
 * Historical references must not read as current events. Without this, "first
 * time since the second world war" scores critical on the word "war".
 */
const HISTORICAL =
  /\b(?:second|first)\s+world\s+war\b|\bworld\s+war\s+(?:one|two|i|ii|1|2)\b|\bww(?:1|2|i|ii)\b|\bcold\s+war\b|\bpost-?war\b/gi;

/**
 * Deliberately conservative: unambiguous country and city names only, longest
 * first so "South Africa" wins over "Africa". Names that double as common
 * words or personal names (Chad, Niger) are left out on purpose -- a missing
 * location is better than a confidently wrong one.
 *
 * Known limit, since first match wins: a headline naming an actor and a target
 * is tagged with whichever appears in this list, not with where the event
 * happened. "Iran-backed Houthi rebels strike skyscraper in Saudi capital"
 * tags as Iran, because "Saudi capital" is not "Saudi Arabia". Fixing that
 * needs an entity model rather than a word list, which is the job of the AI
 * classifier in apps/jobs; treat these as a hint, not a geocode.
 */
const PLACES: readonly string[] = [
  "United Kingdom",
  "United States",
  "South Africa",
  "South Korea",
  "North Korea",
  "New Zealand",
  "Saudi Arabia",
  "Czech Republic",
  "Netherlands",
  "Switzerland",
  "Afghanistan",
  "Bangladesh",
  "Philippines",
  "Argentina",
  "Australia",
  "Venezuela",
  "Indonesia",
  "Colombia",
  "Ethiopia",
  "Pakistan",
  "Zimbabwe",
  "Nicaragua",
  "Guatemala",
  "Lithuania",
  "Sri Lanka",
  "Palestine",
  "Myanmar",
  "Ukraine",
  "Belarus",
  "Germany",
  "Denmark",
  "Finland",
  "Hungary",
  "Romania",
  "Bulgaria",
  "Portugal",
  "Slovakia",
  "Slovenia",
  "Thailand",
  "Vietnam",
  "Malaysia",
  "Morocco",
  "Algeria",
  "Tunisia",
  "Nigeria",
  "Somalia",
  "Tanzania",
  "Uganda",
  "Rwanda",
  "Senegal",
  "Ecuador",
  "Bolivia",
  "Uruguay",
  "Paraguay",
  "Honduras",
  "Panama",
  "Mexico",
  "Canada",
  "Brazil",
  "France",
  "Poland",
  "Sweden",
  "Norway",
  "Ireland",
  "Greece",
  "Turkey",
  "Russia",
  "Israel",
  "Jordan",
  "Lebanon",
  "Syria",
  "Iraq",
  "Iran",
  "Yemen",
  "Egypt",
  "Kenya",
  "Ghana",
  "India",
  "China",
  "Japan",
  "Taiwan",
  "Spain",
  "Italy",
  "Austria",
  "Belgium",
  "Croatia",
  "Serbia",
  "Georgia",
  "Armenia",
  "Nepal",
  "Cuba",
  "Haiti",
  "Chile",
  "Peru",
  "Gaza",
  "Sudan",
  "Libya",
  "Mali",
  "Qatar",
  "Kuwait",
  "Oman",
  "Bahrain",
  "London",
  "Washington",
  "Brussels",
  "Geneva",
  "Moscow",
  "Beijing",
  "Tokyo",
  "Berlin",
  "Paris",
  "Madrid",
  "Rome",
  "Vienna",
  "Dublin",
  "Kyiv",
  "Seoul",
  "Delhi",
  "Mumbai",
  "Cairo",
  "Lagos",
  "Nairobi",
  "Jakarta",
  "Manila",
  "Bangkok",
  "Sydney",
  "Toronto",
  "Caracas",
  "Bogota",
  "Santiago",
  "Lima",
  "Tehran",
  "Baghdad",
  "Beirut",
  "Damascus",
  "Ankara",
  "Istanbul",
].toSorted((left, right) => right.length - left.length);

const classifySeverity = (text: string): Severity => {
  const scrubbed = text.replaceAll(HISTORICAL, " ");
  const found = SEVERITY_RULES.find(([, pattern]) => pattern.test(scrubbed));

  return found === undefined ? "medium" : found[0];
};

const findLocation = (text: string): string | null =>
  PLACES.find((place) => text.includes(place)) ?? null;

export { classifySeverity, findLocation, HISTORICAL, PLACES, SEVERITY_RULES };

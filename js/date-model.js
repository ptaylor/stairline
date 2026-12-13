/** Historical date helpers, mirroring dates.py. Pure; no DOM and no Date. */

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const DAYS_PER_YEAR = 365.2425;

export function astroYear(year) {
  const value = Number(year);
  if (!Number.isFinite(value) || value === 0 || !Number.isInteger(value)) {
    throw new Error("year 0 is not a historical year");
  }
  return value < 0 ? value + 1 : value;
}

export function historicalYear(astro) {
  return astro <= 0 ? astro - 1 : astro;
}

export function isLeapYear(year, calendar = "gregorian") {
  const astro = astroYear(year);
  if (calendar === "julian") return astro % 4 === 0;
  return astro % 4 === 0 && (astro % 100 !== 0 || astro % 400 === 0);
}

export function daysInMonth(year, month, calendar = "gregorian") {
  if (month === 2) return isLeapYear(year, calendar) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function decadeStartAstro(year) {
  if (year > 0) return Math.floor(year / 10) * 10;
  const magnitude = -year;
  const base = Math.floor(magnitude / 10) * 10;
  return -base - 8;
}

export function centuryStartAstro(year) {
  if (year > 0) return 100 * Math.floor((year - 1) / 100) + 1;
  const magnitude = -year;
  const base = Math.ceil(magnitude / 100) * 100;
  return -base + 1;
}

export function dateRange(date) {
  if (!date || date.precision === "unknown" || date.year === null || date.year === undefined) {
    return null;
  }
  if (Number(date.year) === 0) return null;
  const astro = astroYear(Number(date.year));
  if (date.precision === "day") {
    const month = Number(date.month) || 1;
    const day = Number(date.day) || 1;
    const start = astro + (month - 1) / 12 + (day - 1) / DAYS_PER_YEAR;
    return [start, start + 1 / DAYS_PER_YEAR];
  }
  if (date.precision === "month") {
    const month = Number(date.month) || 1;
    return [astro + (month - 1) / 12, astro + month / 12];
  }
  if (date.precision === "year") return [astro, astro + 1];
  if (date.precision === "decade") {
    const start = decadeStartAstro(Number(date.year));
    return [start, start + 10];
  }
  if (date.precision === "century") {
    const start = centuryStartAstro(Number(date.year));
    return [start, start + 100];
  }
  return null;
}

export function nominalPosition(date) {
  const range = dateRange(date);
  return range ? (range[0] + range[1]) / 2 : null;
}

function ordinal(number) {
  const mod100 = number % 100;
  if (mod100 >= 10 && mod100 <= 20) return `${number}th`;
  const suffix = { 1: "st", 2: "nd", 3: "rd" }[number % 10] || "th";
  return `${number}${suffix}`;
}

export function formatYear(year, withEra = false) {
  if (year < 0) return `${Math.abs(year)} BCE`;
  return withEra ? `${year} CE` : String(year);
}

export function formatAstroYear(astro, withEra = false) {
  if (astro <= 0) return `${1 - astro} BCE`;
  return withEra ? `${astro} CE` : String(astro);
}

export function decadeLabel(year) {
  if (year > 0) return `${Math.floor(year / 10) * 10}s`;
  const base = Math.floor(-year / 10) * 10;
  return `${base}s BCE`;
}

export function centuryLabel(year) {
  if (year > 0) return `${ordinal(Math.floor((year - 1) / 100) + 1)} century`;
  const base = Math.ceil(-year / 100) * 100;
  return `${ordinal(base / 100)} century BCE`;
}

export function formatDate(date, { short = false } = {}) {
  if (!date || date.precision === "unknown" || date.year === null || date.year === undefined) {
    return "date unknown";
  }
  let text;
  switch (date.precision) {
    case "decade":
      text = decadeLabel(Number(date.year));
      break;
    case "century":
      text = centuryLabel(Number(date.year));
      break;
    case "month":
      text = `${MONTH_NAMES[(Number(date.month) || 1) - 1]} ${formatYear(Number(date.year))}`;
      break;
    case "day":
      text = `${date.day} ${MONTH_NAMES[(Number(date.month) || 1) - 1]} ${formatYear(Number(date.year))}`;
      break;
    default:
      text = formatYear(Number(date.year));
  }
  if (date.certainty === "approximate") text = `c. ${text}`;
  if (date.certainty === "disputed") text += " (disputed)";
  else if (date.certainty === "unknown" && !short) text += " (uncertain)";
  return text;
}

export function formatBounds(bounds) {
  if (!bounds) return "";
  const start = Number(bounds.start_year);
  const end = Number(bounds.end_year);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "";
  const withEra = start < 0 || end < 0;
  return `${formatYear(start, withEra)}–${formatYear(end, withEra)}`;
}

export function dateInBounds(date, startYear, endYear) {
  const range = dateRange(date);
  if (!range) return null;
  const low = astroYear(Number(startYear));
  const high = astroYear(Number(endYear)) + 1;
  return range[0] >= low && range[1] <= high;
}

/**
 * Parse the "Go to year" field into an astronomical-year range.
 * Accepts 1789, 384 BCE, c. 1789, 1780s, 18th century.
 */
export function parseYearQuery(input) {
  let text = String(input || "").trim().toLowerCase();
  if (!text) return null;
  text = text.replace(/^c\.?\s*/, "").replace(/\s+/g, " ");
  const bce = /\b(bce|bc)\b/.test(text);

  const century = text.match(/(\d+)(?:st|nd|rd|th)\s+century/);
  if (century) {
    const number = Number(century[1]);
    if (!number) return null;
    const year = bce ? -(number * 100 - 50) : number * 100 - 1;
    const start = centuryStartAstro(year);
    return { start, end: start + 100 };
  }

  const decade = text.match(/(\d+)s\b/);
  if (decade) {
    const number = Number(decade[1]);
    if (!number) return null;
    const year = bce ? -number : number;
    const start = decadeStartAstro(year);
    return { start, end: start + 10 };
  }

  const plain = text.match(/-?\d+/);
  if (!plain) return null;
  let year = Number(plain[0]);
  if (!Number.isFinite(year) || year === 0) return null;
  if (bce) year = -Math.abs(year);
  const astro = astroYear(year);
  return { start: astro, end: astro + 1 };
}

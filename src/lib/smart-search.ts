/**
 * Reads a search typed like a sentence: "boarding on 13th September",
 * "rabies in March", "cats here now", "grooming last week". Pulls out the
 * service, the vaccine, the dates and dog or cat; what's left is searched
 * as plain words (names, breeds, parents).
 *
 * No AI and nothing sent anywhere: it's word lists and date patterns, so it
 * answers instantly and the same way every time.
 */

export type Range = { from: string; to: string; label: string };

export type Understood = {
  /** Words a service or add-on name must contain, e.g. ["board"]. */
  service?: { label: string; keys: string[] };
  /** Any vaccine, or one by name. */
  vaccine?: { name?: string };
  range?: Range;
  species?: "dog" | "cat";
  here?: boolean;
  /** Leftover words, each of which must match a name, parent or breed. */
  words: string[];
};

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
// "sept" and "sep" both mean September.
const MONTH_RE =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const monthOf = (word: string) =>
  MONTHS.findIndex((m) => m.startsWith(word.slice(0, 3)));

const SERVICES: { label: string; keys: string[]; words: RegExp }[] = [
  {
    label: "Boarding",
    keys: ["board"],
    words: /\b(boarding|boarded|board|overnight)\b/,
  },
  {
    // Any stay at all: boarding, day care, anything booked.
    label: "Any stay",
    keys: [""],
    words: /\b(stayed|stays|stay|staying|visited|came)\b/,
  },
  {
    label: "Day care",
    keys: ["day care", "daycare"],
    words: /\b(day[\s-]?care)\b/,
  },
  {
    label: "Swimming",
    keys: ["swim", "pool"],
    words: /\b(swimming|swim|swam|swims|pool)\b/,
  },
  {
    label: "Grooming",
    keys: ["groom", "bath", "hair"],
    words: /\b(grooming|groomed|groom|bath|haircut)\b/,
  },
  {
    label: "Training",
    keys: ["train", "behaviour", "behavior"],
    words: /\b(training|trained|train|behaviou?r)\b/,
  },
  {
    label: "Birthday party",
    keys: ["birthday", "party"],
    words: /\b(birthday|party)\b/,
  },
];

const VACCINE_WORDS =
  /\b(vaccines?|vaccinated|vaccinations?|vaccine shots?|shots?|jabs?)\b/;

// Words that carry no meaning for the search.
const STOP = new Set(
  "people person pets pet who whose which that did do does done took take taken got get had has have was were is are came come on of in at for the a an and or with show me all any list find from to between during by their them they there".split(
    " ",
  ),
);

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const lastDay = (y: number, m: number) =>
  new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
const nice = (d: string, withYear: boolean) =>
  `${Number(d.slice(8))} ${SHORT[Number(d.slice(5, 7)) - 1]}${withYear ? ` ${d.slice(0, 4)}` : ""}`;

/**
 * A day and month with no year means the latest one that has already
 * happened, unless it's within the next two months (an upcoming stay).
 */
function guessYear(m: number, d: number, today: string) {
  const y = Number(today.slice(0, 4));
  const thisYear = iso(y, m, d);
  return thisYear > addDays(today, 60) ? y - 1 : y;
}

type Found = { from: string; to: string; label: string; at?: number };

/** Finds every date or period in the text, and removes it from the text. */
function takeDates(text: string, today: string): [Found[], string] {
  const found: Found[] = [];
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  let t = ` ${text} `;
  const take = (re: RegExp, fn: (m: RegExpExecArray) => Found | null) => {
    for (;;) {
      const m = re.exec(t);
      if (!m) return;
      const f = fn(m);
      t = t.slice(0, m.index) + " " + t.slice(m.index + m[0].length);
      if (f) found.push({ ...f, at: m.index });
    }
  };
  const day = (y: number, m: number, d: number): Found | null => {
    if (m < 0 || d < 1 || d > lastDay(y, m)) return null;
    const s = iso(y, m, d);
    return { from: s, to: s, label: nice(s, y !== year) };
  };
  const monthRange = (y: number, m: number): Found => ({
    from: iso(y, m, 1),
    to: iso(y, m, lastDay(y, m)),
    label: `${MONTHS[m][0].toUpperCase()}${MONTHS[m].slice(1)}${y !== year ? ` ${y}` : ""}`,
  });

  // 2026-09-13
  take(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/, (m) =>
    day(Number(m[1]), Number(m[2]) - 1, Number(m[3])),
  );
  // 13/9/2026, 13-9-26, 13/9
  take(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/, (m) => {
    const d = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const y = m[3]
      ? Number(m[3].length === 2 ? `20${m[3]}` : m[3])
      : guessYear(mo, d, today);
    return day(y, mo, d);
  });
  // 13th of September 2026, 13 sep
  take(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${MONTH_RE}\\b,?(?:\\s*(20\\d\\d))?`,
    ),
    (m) => {
      const mo = monthOf(m[2]);
      const d = Number(m[1]);
      return day(m[3] ? Number(m[3]) : guessYear(mo, d, today), mo, d);
    },
  );
  // September 13th 2026, sep 13
  take(
    new RegExp(
      `\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b,?(?:\\s*(20\\d\\d))?`,
    ),
    (m) => {
      const mo = monthOf(m[1]);
      const d = Number(m[2]);
      return day(m[3] ? Number(m[3]) : guessYear(mo, d, today), mo, d);
    },
  );
  // September 2026, or just September (the latest one so far)
  take(new RegExp(`\\b${MONTH_RE}\\b(?:\\s*(20\\d\\d))?`), (m) => {
    const mo = monthOf(m[1]);
    const y = m[2] ? Number(m[2]) : mo > month ? year - 1 : year;
    return monthRange(y, mo);
  });
  take(/\btoday\b/, () => day(year, month, Number(today.slice(8))));
  take(/\byesterday\b/, () => {
    const s = addDays(today, -1);
    return { from: s, to: s, label: "Yesterday" };
  });
  take(/\btomorrow\b/, () => {
    const s = addDays(today, 1);
    return { from: s, to: s, label: "Tomorrow" };
  });
  take(/\b(last|this|next)\s+week\b/, (m) => {
    const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday 0
    const monday = addDays(today, -dow);
    const shift = m[1] === "last" ? -7 : m[1] === "next" ? 7 : 0;
    const from = addDays(monday, shift);
    return {
      from,
      to: addDays(from, 6),
      label: `${m[1][0].toUpperCase()}${m[1].slice(1)} week`,
    };
  });
  take(/\b(last|this|next)\s+month\b/, (m) => {
    const shift = m[1] === "last" ? -1 : m[1] === "next" ? 1 : 0;
    const d = new Date(Date.UTC(year, month + shift, 1));
    const r = monthRange(d.getUTCFullYear(), d.getUTCMonth());
    return {
      ...r,
      label: `${m[1][0].toUpperCase()}${m[1].slice(1)} month`,
    };
  });
  take(/\b(last|this)\s+year\b/, (m) => {
    const y = m[1] === "last" ? year - 1 : year;
    return { from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) };
  });
  take(/\b(?:last|past)\s+(\d{1,3})\s+days?\b/, (m) => ({
    from: addDays(today, -Number(m[1])),
    to: today,
    label: `Last ${m[1]} days`,
  }));
  // in 2025
  take(/\b(20\d\d)\b/, (m) => ({
    from: `${m[1]}-01-01`,
    to: `${m[1]}-12-31`,
    label: m[1],
  }));
  // Just a day, "on 20th" or "the 3rd": that day this month, or last month
  // if it hasn't come yet.
  take(
    /\b(?:on\s+(?:the\s+)?)?(\d{1,2})(st|nd|rd|th)\b|\bon\s+(?:the\s+)?(\d{1,2})\b/,
    (m) => {
      const d = Number(m[1] ?? m[3]);
      const back = d > Number(today.slice(8)) ? 1 : 0;
      const when = new Date(Date.UTC(year, month - back, 1));
      return day(when.getUTCFullYear(), when.getUTCMonth(), d);
    },
  );
  // In the order they were typed, so "from 1 Sep to 15 Sep" reads right.
  return [found.sort((a, b) => (a.at ?? 0) - (b.at ?? 0)), t];
}

export function understand(
  query: string,
  today: string,
  vaccineNames: string[] = [],
): Understood {
  let t = query
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9/.\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const out: Understood = { words: [] };

  const [dates, rest] = takeDates(t, today);
  t = rest;
  if (dates.length === 1) out.range = dates[0];
  else if (dates.length > 1) {
    // "from 1 Sep to 15 Sep": from the earliest start to the latest end.
    const from = dates.map((d) => d.from).sort()[0];
    const to = dates
      .map((d) => d.to)
      .sort()
      .at(-1)!;
    out.range = {
      from,
      to,
      label: `${dates[0].label} to ${dates.at(-1)!.label}`,
    };
  }

  // A vaccine by name, longest names first ("kennel cough" before "cough").
  for (const name of [...vaccineNames].sort((a, b) => b.length - a.length)) {
    const n = name.toLowerCase();
    if (n.length < 3) continue;
    const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
    if (re.test(t)) {
      out.vaccine = { name };
      t = t.replace(re, " ");
      break;
    }
  }
  if (VACCINE_WORDS.test(t)) {
    out.vaccine ??= {};
    t = t.replace(VACCINE_WORDS, " ");
  }

  for (const s of SERVICES) {
    if (s.words.test(t)) {
      out.service = { label: s.label, keys: s.keys };
      t = t.replace(s.words, " ");
      break;
    }
  }

  if (
    /\b(here now|with us now|in now|currently here|staying now|here)\b/.test(t)
  ) {
    out.here = true;
    t = t.replace(
      /\b(here now|with us now|in now|currently here|staying now|here|now|currently)\b/g,
      " ",
    );
  }
  if (/\b(dogs?|pupp(?:y|ies)|pups?)\b/.test(t)) {
    out.species = "dog";
    t = t.replace(/\b(dogs?|pupp(?:y|ies)|pups?)\b/g, " ");
  } else if (/\b(cats?|kittens?|kitty)\b/.test(t)) {
    out.species = "cat";
    t = t.replace(/\b(cats?|kittens?|kitty)\b/g, " ");
  }

  out.words = t
    .split(" ")
    .map((w) => w.trim())
    .filter((w) => w && !STOP.has(w));
  return out;
}

/** True when the sentence asked for more than plain words. */
export const isSmart = (u: Understood) =>
  Boolean(u.service || u.vaccine || u.range || u.here || u.species);

export type History = {
  stays: { service: string; from: string; to: string }[];
  extras: { name: string; date: string }[];
  shots: { vaccine: string; on: string }[];
};

const within = (d: string, r?: Range) => !r || (d >= r.from && d <= r.to);
const overlaps = (from: string, to: string, r?: Range) =>
  !r || (from <= r.to && to >= r.from);

/** Whether one pet's record fits the dated part of the search. */
export function historyFits(h: History | undefined, u: Understood): boolean {
  if (!u.service && !u.vaccine && !u.range) return true;
  if (!h) return false;
  if (u.vaccine) {
    const name = u.vaccine.name?.toLowerCase();
    return h.shots.some(
      (s) =>
        (!name || s.vaccine.toLowerCase().includes(name)) &&
        within(s.on, u.range),
    );
  }
  if (u.service) {
    const has = (text: string) =>
      u.service!.keys.some((k) => text.toLowerCase().includes(k));
    return (
      h.stays.some((s) => has(s.service) && overlaps(s.from, s.to, u.range)) ||
      h.extras.some((x) => has(x.name) && within(x.date, u.range))
    );
  }
  // Only a date: anything that happened then.
  return (
    h.stays.some((s) => overlaps(s.from, s.to, u.range)) ||
    h.extras.some((x) => within(x.date, u.range)) ||
    h.shots.some((s) => within(s.on, u.range))
  );
}

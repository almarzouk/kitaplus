import type { EventItem } from "./types";

/** Datumsrechnung mit reinen Kalendertagen (YYYY-MM-DD), ohne Zeitzonen. */
const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const shiftDay = (day: string, by: number) => iso(new Date(at(day).getTime() + by * 86_400_000));
/** Prüft einen Tag aus der Adresszeile: richtige Form und wirklich im Kalender. */
export const isDay = (day: string | null | undefined): day is string => Boolean(day && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(at(day).getTime()) && iso(at(day)) === day);
export const weekdayOf = (day: string) => at(day).getUTCDay();
export const mondayOfDay = (day: string) => shiftDay(day, -((weekdayOf(day) + 6) % 7));

function easter(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7;
  const f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114;
  return `${year}-${String(Math.floor(f / 31)).padStart(2, "0")}-${String((f % 31) + 1).padStart(2, "0")}`;
}

/** Gesetzliche Feiertage in Nordrhein-Westfalen, dazu Heiligabend und Silvester (Kitas geschlossen). */
export function holiday(day: string): { de: string; en: string } | null {
  const fixed: Record<string, [string, string]> = {
    "01-01": ["Neujahr", "New Year's Day"],
    "05-01": ["Tag der Arbeit", "Labour Day"],
    "10-03": ["Tag der Deutschen Einheit", "German Unity Day"],
    "11-01": ["Allerheiligen", "All Saints' Day"],
    "12-24": ["Heiligabend", "Christmas Eve"],
    "12-25": ["1. Weihnachtstag", "Christmas Day"],
    "12-26": ["2. Weihnachtstag", "Boxing Day"],
    "12-31": ["Silvester", "New Year's Eve"],
  };
  const hit = fixed[day.slice(5)];
  if (hit) return { de: hit[0], en: hit[1] };
  const sunday = easter(Number(day.slice(0, 4)));
  const moving: [number, string, string][] = [
    [-2, "Karfreitag", "Good Friday"],
    [1, "Ostermontag", "Easter Monday"],
    [39, "Christi Himmelfahrt", "Ascension Day"],
    [50, "Pfingstmontag", "Whit Monday"],
    [60, "Fronleichnam", "Corpus Christi"],
  ];
  const m = moving.find(([by]) => shiftDay(sunday, by) === day);
  return m ? { de: m[1], en: m[2] } : null;
}

/** Warum die Kita an diesem Tag zu ist, oder null, wenn sie öffnet. */
export function closedReason(day: string, events: EventItem[] = [], facilityId?: number | null): { de: string; en: string } | null {
  const h = holiday(day);
  if (h) return h;
  const w = weekdayOf(day);
  if (w === 0 || w === 6) return { de: "Wochenende", en: "Weekend" };
  const e = events.find((x) => x.closed_day && (!facilityId || x.facility_id === facilityId) && berlinDay(x.starts_at) <= day && (x.ends_at ? berlinDay(x.ends_at) : berlinDay(x.starts_at)) >= day);
  return e ? { de: e.title, en: e.title } : null;
}

export function openDay(day: string, step: 1 | -1, events: EventItem[] = [], facilityId?: number | null) {
  let d = day;
  for (let i = 0; i < 30 && closedReason(d, events, facilityId); i++) d = shiftDay(d, step);
  return d;
}

const berlin = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" });
/** Kalendertag in Berlin zu einem UTC-Zeitpunkt der API. */
export const berlinDay = (stamp: string) => berlin.format(new Date(`${stamp.replace(" ", "T")}Z`));

const hm = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" });
/** Uhrzeit in Berlin als Dezimalstunde, zum Beispiel 14.5 für 14:30 Uhr. */
export function berlinHour(when: string | number | Date) {
  const d = typeof when === "string" ? new Date(`${when.replace(" ", "T")}Z`) : new Date(when);
  const [h, m] = hm.format(d).split(":").map(Number);
  return h! + m! / 60;
}

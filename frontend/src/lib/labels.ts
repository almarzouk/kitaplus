export type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "primary" | "promo";
type L = { de: string; en: string; tone: Tone };

export const ROLE: Record<string, { de: string; en: string }> = {
  plattform: { de: "Plattform-Admin", en: "Platform admin" },
  traeger: { de: "Träger-Admin", en: "Provider admin" },
  leitung: { de: "Kita-Leitung", en: "Kita manager" },
  erzieher: { de: "Erzieher/in", en: "Educator" },
  verwaltung: { de: "Verwaltung", en: "Administration" },
  eltern: { de: "Eltern", en: "Parents" },
};

export const ATTENDANCE_STATE: Record<string, L> = {
  expected: { de: "Erwartet", en: "Expected", tone: "neutral" },
  present: { de: "Anwesend", en: "Present", tone: "success" },
  picked_up: { de: "Abgeholt", en: "Picked up", tone: "info" },
  absent: { de: "Abwesend", en: "Absent", tone: "warning" },
  absent_sick: { de: "Krank", en: "Sick", tone: "warning" },
  absent_excused: { de: "Entschuldigt", en: "Excused", tone: "neutral" },
  absent_unexcused: { de: "Unentschuldigt", en: "Unexcused", tone: "danger" },
};

export const FEE_RUN_STATUS: Record<string, L> = {
  draft: { de: "Entwurf", en: "Draft", tone: "neutral" },
  confirmed: { de: "Bestätigt", en: "Confirmed", tone: "info" },
  exported: { de: "Eingezogen", en: "Collected", tone: "success" },
};

export const FEE_ITEM_STATUS: Record<string, L> = {
  open: { de: "Offen", en: "Open", tone: "neutral" },
  collected: { de: "Eingezogen", en: "Collected", tone: "success" },
  paid: { de: "Bezahlt", en: "Paid", tone: "success" },
  returned: { de: "Rücklastschrift", en: "Returned", tone: "danger" },
};

export const RETURN_STATUS: Record<string, L> = {
  open: { de: "Offen", en: "Open", tone: "danger" },
  reminded: { de: "Erinnert", en: "Reminded", tone: "warning" },
  resolved: { de: "Erledigt", en: "Resolved", tone: "success" },
};

export const WAITLIST_STATUS: Record<string, L> = {
  waiting: { de: "Wartet", en: "Waiting", tone: "neutral" },
  offered: { de: "Angebot offen", en: "Offer open", tone: "info" },
  accepted: { de: "Angenommen", en: "Accepted", tone: "success" },
  declined: { de: "Abgelehnt", en: "Declined", tone: "warning" },
  expired: { de: "Frist abgelaufen", en: "Expired", tone: "danger" },
  contracted: { de: "Vertrag erstellt", en: "Contracted", tone: "primary" },
  withdrawn: { de: "Zurückgezogen", en: "Withdrawn", tone: "neutral" },
};

export const CONTRACT_STATUS: Record<string, L> = {
  active: { de: "Laufend", en: "Active", tone: "success" },
  terminated: { de: "Gekündigt", en: "Terminated", tone: "warning" },
  ended: { de: "Beendet", en: "Ended", tone: "neutral" },
};

export const MEETING_STATUS: Record<string, L> = {
  planned: { de: "Geplant", en: "Planned", tone: "info" },
  done: { de: "Durchgeführt", en: "Done", tone: "success" },
  cancelled: { de: "Abgesagt", en: "Cancelled", tone: "neutral" },
};

export const VACCINATION: Record<string, L> = {
  nachgewiesen: { de: "Nachgewiesen", en: "Proven", tone: "success" },
  immun: { de: "Immunität belegt", en: "Immunity proven", tone: "success" },
  kontraindikation: { de: "Kontraindikation (Attest)", en: "Contraindication", tone: "info" },
  ausstehend: { de: "Ausstehend", en: "Pending", tone: "danger" },
};

export const AREA: Record<string, { de: string; en: string }> = {
  sprache: { de: "Sprache", en: "Language" },
  motorik: { de: "Motorik", en: "Motor skills" },
  sozial: { de: "Sozialverhalten", en: "Social" },
  kognitiv: { de: "Kognition", en: "Cognition" },
  kreativ: { de: "Kreativität", en: "Creativity" },
  emotional: { de: "Emotionale Entwicklung", en: "Emotional" },
};

export const ABSENCE_REASON: Record<string, { de: string; en: string }> = {
  krank: { de: "Krankheit", en: "Illness" },
  urlaub: { de: "Urlaub", en: "Holiday" },
  sonstiges: { de: "Sonstiges", en: "Other" },
};

export const RELATION: Record<string, { de: string; en: string }> = {
  mutter: { de: "Mutter", en: "Mother" },
  vater: { de: "Vater", en: "Father" },
  sorgeberechtigt: { de: "Sorgeberechtigt", en: "Legal guardian" },
  pflegeeltern: { de: "Pflegeeltern", en: "Foster parent" },
};

export const AGE_BAND: Record<string, { de: string; en: string }> = {
  u3: { de: "unter 3 Jahren", en: "under 3" },
  ue3: { de: "über 3 Jahren", en: "over 3" },
  mixed: { de: "altersgemischt", en: "mixed ages" },
};

export const GROUP_COLOR: Record<string, string> = {
  amber: "bg-amber-100 text-amber-900 ring-amber-300",
  orange: "bg-orange-100 text-orange-900 ring-orange-300",
  violet: "bg-violet-100 text-violet-900 ring-violet-300",
  rose: "bg-rose-100 text-rose-900 ring-rose-300",
  sky: "bg-sky-100 text-sky-900 ring-sky-300",
  teal: "bg-teal-100 text-teal-900 ring-teal-300",
  lime: "bg-lime-100 text-lime-900 ring-lime-300",
  emerald: "bg-emerald-100 text-emerald-900 ring-emerald-300",
  indigo: "bg-indigo-100 text-indigo-900 ring-indigo-300",
};

/** Label in der aktuellen Sprache */
export const lbl = (m: Record<string, { de: string; en: string }>, key: string | null | undefined, locale: "de" | "en") =>
  key ? (m[key]?.[locale] ?? key) : "–";

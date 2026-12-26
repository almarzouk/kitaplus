export const DEMO_PASSWORD = "KitaPlus-Demo!";

/** Demo-Konten in der Reihenfolge, in der die Bauklötze auf Startseite und Anmeldung stehen. */
export const DEMO_ACCOUNTS = [
  { email: "demo-leitung@kitaplus.example", de: "Kita-Leitung", en: "Kita manager", hintDe: "Der Tag im Haus, Lücken, Warteliste", hintEn: "The day, gaps, waiting list", shape: "gate", fill: "#3552c4", ink: "#ffffff" },
  { email: "demo-erzieher@kitaplus.example", de: "Erzieherin", en: "Educator", hintDe: "Einchecken in der Gruppe Mäuse", hintEn: "Check-in for the Mäuse group", shape: "arch", fill: "#ffc72c", ink: "#151a3a" },
  { email: "demo-eltern@kitaplus.example", de: "Eltern", en: "Parents", hintDe: "Der Tag von Lotta und Jakob", hintEn: "The day of Lotta and Jakob", shape: "twin", fill: "#ffa98c", ink: "#151a3a" },
  { email: "demo-verwaltung@kitaplus.example", de: "Verwaltung", en: "Administration", hintDe: "Beiträge, Lastschrift, Verträge", hintEn: "Fees, direct debit, contracts", shape: "gable", fill: "#ffffff", ink: "#151a3a" },
  { email: "demo-traeger@kitaplus.example", de: "Träger-Admin", en: "Provider admin", hintDe: "Drei Kitas nebeneinander", hintEn: "Three Kitas side by side", shape: "quarter", fill: "#0b6a58", ink: "#ffffff" },
  { email: "demo-superadmin@kitaplus.example", de: "Plattform-Admin", en: "Platform admin", hintDe: "Alle Träger und Konten", hintEn: "All providers and accounts", shape: "steps", fill: "#151a3a", ink: "#ffffff" },
] as const;

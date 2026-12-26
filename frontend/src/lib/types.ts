export interface Group {
  id: number;
  facility_id: number;
  name: string;
  color: string;
  age_band: string;
  capacity: number;
  room: string | null;
  facility: string;
  children_count: number;
  present_now: number;
  staff_count: number;
}

export interface Age {
  years: number;
  months: number;
  total_months: number;
}

export interface ChildRow {
  id: number;
  facility_id: number;
  facility: string;
  first_name: string;
  last_name: string;
  birth_date: string;
  age: Age;
  gender: string;
  status: string;
  photo_consent: boolean;
  group: { id: number; name: string; color: string } | null;
  has_allergies: boolean;
}

export interface EventItem {
  id: number;
  facility_id: number;
  facility: string;
  group_id: number | null;
  group: string | null;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string | null;
  location: string | null;
  closed_day: boolean;
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  facility: string;
  group: string | null;
  group_id: number | null;
  author: string;
  published_at: string;
  requires_read_receipt: boolean;
  read_at: string | null;
  read_count: number | null;
}

export interface ThreadSummary {
  id: number;
  subject: string;
  child: { id: number; name: string } | null;
  sender: string;
  is_mine: boolean;
  created_at: string;
  last_activity_at: string;
  reply_count: number;
  unread: number;
}

export interface ConsentForm {
  id: number;
  facility_id: number;
  facility: string;
  group_id: number | null;
  group: string | null;
  kind: string;
  title: string;
  description: string;
  event_date: string | null;
  due_date: string | null;
  is_open: boolean;
  created_at: string;
  stats?: { total: number; yes: number; no: number; missing: number };
  my_children?: { child_id: number; name: string; group: string; answer: "yes" | "no" | null; comment: string | null; answered_at: string | null }[];
}

export interface MealItem {
  id: number;
  day: string;
  course: string;
  title: string;
  vegetarian: boolean;
  allergens: { code: string; name_de: string; name_en: string }[];
}

export interface MealPlan {
  id: number;
  facility_id: number;
  week_start: string;
  published: boolean;
  items: MealItem[];
}

// ---- Startseiten ----

export interface RatioRule {
  id: number;
  age_band: string;
  children_per_staff: number;
  label: string;
}

export interface RatioCheck {
  facility_id: number;
  day: string;
  alerts: number;
  groups: {
    group_id: number;
    group: string;
    color: string;
    age_band: string;
    children_expected: number;
    ok: boolean;
    short_hours: number[];
    slots: { hour: number; children: number; staff: number; required: number; ok: boolean }[];
    absent_staff: { shift_id: number; staff_id: number; name: string; reason: string; starts_at: string; ends_at: string }[];
  }[];
  available_substitutes: { id: number; name: string; position: string }[];
}

export interface RatioWeek {
  week_start: string;
  days: string[];
  gaps: { day: string; hour: number; facility_id: number; group_id: number; group: string; color: string; missing: number }[];
}

export interface Shift {
  id: number;
  staff_id: number;
  staff: string;
  group_id: number;
  group: string;
  color: string;
  day: string;
  starts_at: string;
  ends_at: string;
  is_substitute: boolean;
  staff_absent: boolean;
}

export interface AttendanceDay {
  day: string;
  group_id: number;
  group: string;
  color: string;
  facility_id: number;
  present: number;
  sick: number;
  excused: number;
  unexcused: number;
  total: number;
}

export interface AttendanceRow {
  day: string;
  child_id: number;
  first_name: string;
  last_name: string;
  group_name: string;
  status: string;
  check_in_at: string | null;
  check_out_at: string | null;
  picked_up_by_name: string | null;
}

export interface CarrierDashboard {
  facilities: {
    id: number;
    name: string;
    short_name: string;
    city: string;
    capacity: number;
    children: number;
    u3: number;
    occupancy_percent: number | null;
    present_today: number;
    staff: number;
    staff_absent_today: number;
    waiting: number;
  }[];
  totals: { capacity: number; children: number; present: number; staff: number; waiting: number; occupancy_percent: number | null };
  attendance_trend: { day: string; present: number; total: number }[];
  finance?: { last_runs: { period: string; status: string; total_cents: number }[]; open_returns: number };
}

export interface OccupancyRow {
  group_id: number;
  group: string;
  color: string;
  facility: string;
  age_band: string;
  capacity: number;
  children: number;
  u3: number;
  hours_25: number;
  hours_35: number;
  hours_45: number;
  free: number;
}

export interface PreRegistration {
  id: number;
  facility: string;
  child_first_name: string;
  child_last_name: string;
  desired_start: string;
  desired_hours: number;
  status: string;
  score: number;
  breakdown: Record<string, number>;
  rank: number | null;
}

export interface AbsenceNotice {
  id: number;
  child_id: number;
  child_name: string;
  date_from: string;
  date_to: string;
  reason: string;
  note: string | null;
}

export interface GroupToday {
  group: { id: number; name: string; color: string };
  day: string;
  counts: { expected: number; present: number; picked_up: number; absent: number };
  children: {
    id: number;
    first_name: string;
    last_name: string;
    birth_date: string;
    state: string;
    check_in_at: string | null;
    check_out_at: string | null;
    absence: { reason: string; note: string | null } | null;
    allergies: string | null;
    instructions: string | null;
    authorized_pickups: { type: "guardian" | "pickup_person"; id: number; name: string; relation: string | null }[];
  }[];
}

export interface FeeRun {
  id: number;
  period: string;
  status: string;
  collection_date: string;
  total_cents: number;
  item_count: number;
}

export interface FeeRunDetail extends FeeRun {
  items: { id: number; child_id: number; child: string; facility: string; payer: string; kind: string; description: string; amount_cents: number; status: string; mandate_ref: string | null }[];
  without_mandate: number;
}

export interface FeeReturn {
  id: number;
  fee_item_id: number;
  period: string;
  child: string;
  payer: string;
  amount_cents: number;
  return_fee_cents: number;
  reason: string;
  returned_on: string;
  status: string;
  resolved_at: string | null;
}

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

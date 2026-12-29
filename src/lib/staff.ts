/**
 * What someone can see and do in the app.
 * admin: everything, including money, prices, settings and the team.
 * staff: the daily work (today, pets, bookings, care updates), no money.
 */
export type Access = "admin" | "staff";

export type StaffMember = {
  id: string;
  name: string;
  /** Job title shown under the face. Not used for permissions. */
  role: string;
  access: Access;
  /** Portrait in /public/photos/team. Missing for people we have no photo of yet. */
  photo?: string;
  /**
   * Face crop for round avatars: centre of the face as a fraction of the photo
   * (x, y), the photo's height/width ratio, and how far to zoom in.
   */
  face?: { x: number; y: number; ratio: number; zoom: number };
  /** Colour of the initial badge until a photo arrives. Taken from the place itself. */
  tone?: "blue" | "sunflower" | "terracotta" | "lawn";
};

/** A doctor is told apart by their job title. */
export const isDoctorRole = (role: string) =>
  /\b(vet|veterinarian|doctor|dr)\b/i.test(role);

/** Pet handlers work from the BAU list and nothing else. */
export const isHandlerRole = (role: string) => /\bhandler\b/i.test(role);

/**
 * The pages someone who is not an owner may open, in the order their menu
 * shows them. Owners get null: every page.
 */
export function screensFor(m: { access: Access; role: string }) {
  if (m.access === "admin") return null;
  if (isDoctorRole(m.role)) return ["/bau", "/checkouts", "/payments"];
  if (isHandlerRole(m.role)) return ["/bau"];
  return [
    "/reminders",
    "/bau",
    "/payments",
    "/bookings",
    "/updates",
    "/enquiries/approvals",
  ];
}

/**
 * The page that always opens first for this person, whatever they had open
 * last. Null: they pick up where they left off.
 */
export function openerFor(m: { access: Access; role: string }) {
  return m.access !== "admin" && isDoctorRole(m.role) ? "/checkouts" : null;
}

/** The name to greet someone by: "Kuldeep", or "Dr Poornima" for a doctor. */
export function firstName(name: string): string {
  const [a = name, b] = name.trim().split(/\s+/);
  return /^dr\.?$/i.test(a) && b ? `Dr ${b}` : a;
}

/** Who can sign in. Kuldeep, Rihanshi and Nikhilesh share the admin view. */
export const staff: readonly StaffMember[] = [
  {
    id: "kuldeep",
    name: "Kuldeep",
    role: "Owner",
    access: "admin",
    photo: "/photos/team/kuldeep.jpg",
    face: { x: 0.49, y: 0.33, ratio: 1.438, zoom: 1.3 },
  },
  {
    id: "rihanshi",
    name: "Rihanshi",
    role: "Owner",
    access: "admin",
    tone: "terracotta",
  },
  {
    id: "nikhilesh",
    name: "Nikhilesh",
    role: "Developer",
    access: "admin",
    photo: "/photos/team/nikhilesh.jpg",
    face: { x: 0.4, y: 0.38, ratio: 1.317, zoom: 1.2 },
  },
  {
    id: "poornima",
    name: "Dr Poornima",
    role: "Vet",
    access: "staff",
    photo: "/photos/team/poornima.jpg",
    face: { x: 0.53, y: 0.28, ratio: 1.25, zoom: 2.05 },
  },
  {
    id: "kumar",
    name: "Kumar",
    role: "Senior Pet Handler",
    access: "staff",
    photo: "/photos/team/kumar.jpg",
    face: { x: 0.51, y: 0.24, ratio: 1.333, zoom: 2 },
  },
  {
    id: "suresh",
    name: "Suresh",
    role: "Pet Handler",
    access: "staff",
    photo: "/photos/team/suresh.jpg",
    face: { x: 0.5, y: 0.4, ratio: 1.333, zoom: 2.2 },
  },
  {
    id: "ram",
    name: "Ram",
    role: "House Captain",
    access: "staff",
    tone: "lawn",
  },
];

export function findStaff(id: string): StaffMember | undefined {
  return staff.find((s) => s.id === id);
}

export function staffLabel(s: StaffMember): string {
  return s.role ? `${s.name} (${s.role})` : s.name;
}

/**
 * Employees: everyone who works shifts. The owners and the developer (the
 * admins) don't clock in or take leave, so they're left out of those screens.
 */
export const employees: readonly StaffMember[] = staff.filter(
  (s) => s.access !== "admin",
);

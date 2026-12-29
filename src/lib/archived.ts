/**
 * The rebuild switch. While this is on, only the pages in OPEN_PAGES can
 * be opened: every other staff page goes back to Home, and the parents' side
 * (their app, the booking link, the forms) shows a short "back soon" page.
 * Nothing is deleted. Turn it off, or open pages one by one below, as each
 * is rebuilt.
 */
export const ARCHIVED = true;

/** Menu pages rebuilt so far, in the order they were opened. */
export const OPEN_PAGES = [
  "/home",
  "/assistant",
  "/attendance",
  "/expenses",
  "/payments",
  "/customers",
  "/reminders",
  "/requests",
  "/kennels",
  "/checkouts",
  "/bau",
];

/** Paths that stay open while archived. */
export const STILL_OPEN =
  /^\/($|assistant$|attendance$|expenses$|payments$|bau$|checkouts$|customers(\/[A-Za-z0-9]+)?$|home$|kennels(\/[a-z0-9-]+){0,2}$|invoices\/[A-Za-z0-9]+$|reminders$|requests$|reports\/full$|profile(\/|$)|sign-in(\/|$)|snap\/[a-f0-9]{64}$|closed$)/;

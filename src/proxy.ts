import { NextResponse, type NextRequest } from "next/server";
import { ARCHIVED, STILL_OPEN } from "@/lib/archived";

// Two addresses, one app:
//   admin.rishospawlounge.pet   the team's CRM
//   parent.rishospawlounge.pet  the pet parents' app
// Each one only serves its own pages and sends the rest to the other address.
// Anywhere else (localhost, Vercel previews) everything is served as before.
const ADMIN = "admin.rishospawlounge.pet";
const PARENT = "parent.rishospawlounge.pet";

// Pages that belong to pet parents.
const PARENT_PAGES = /^\/(pet(\/|$)|p\/|admission\/|enquiryform|book$)/;
// Behind-the-scenes routes either side may call.
const SHARED =
  /^\/(api\/|_next\/|sw\.js|parent\.webmanifest|manifest\.webmanifest|app-icons\/|brand\/|breeds\/|photos\/|icon\.png|favicon)/;

export function proxy(request: NextRequest) {
  const host = (request.headers.get("host") ?? "").split(":")[0];
  const { pathname, search } = request.nextUrl;
  if (SHARED.test(pathname)) return NextResponse.next();

  // The demo copy shows the CRM only: no booking form, no parents' pages.
  if (process.env.NEXT_PUBLIC_DEMO === "1" && pathname !== "/closed") {
    if (PARENT_PAGES.test(pathname))
      return NextResponse.rewrite(new URL("/closed", request.url));
  }

  // The rebuild: only Home is open. Parents get a "back soon" page.
  if (ARCHIVED) {
    if (pathname === "/closed") return NextResponse.next();
    // The booking form is live: it lives on the parents' address and its
    // leads land in Booking requests.
    if (pathname === "/book") {
      if (host === ADMIN)
        return NextResponse.redirect(
          new URL(`https://${PARENT}/book${search}`),
        );
      return NextResponse.next();
    }
    if (host === PARENT && pathname === "/")
      return NextResponse.redirect(new URL(`/book${search}`, request.url));
    if (host === PARENT || PARENT_PAGES.test(pathname))
      return NextResponse.rewrite(new URL("/closed", request.url));
    if (!STILL_OPEN.test(pathname))
      return NextResponse.redirect(new URL("/home", request.url));
    return NextResponse.next();
  }

  const go = (to: string, path: string) =>
    NextResponse.redirect(new URL(`https://${to}${path}${search}`));

  if (host === PARENT) {
    if (pathname === "/")
      return NextResponse.redirect(new URL(`/pet${search}`, request.url));
    if (!PARENT_PAGES.test(pathname)) return go(ADMIN, pathname);
  }
  if (host === ADMIN && PARENT_PAGES.test(pathname))
    return go(PARENT, pathname);
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};

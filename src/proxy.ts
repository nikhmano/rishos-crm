import { NextResponse, type NextRequest } from "next/server";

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

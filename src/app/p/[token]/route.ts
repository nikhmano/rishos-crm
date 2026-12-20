import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  PARENT_COOKIE,
  PARENT_MAX_AGE_S,
  isLinkSecret,
} from "@/lib/parent-session";

// The private link a pet parent gets on WhatsApp. Remembers it on this phone
// and goes straight to their pets, so the address bar never shows the secret.
export async function GET(_req: Request, ctx: RouteContext<"/p/[token]">) {
  const { token } = await ctx.params;
  if (isLinkSecret(token)) {
    (await cookies()).set(PARENT_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: PARENT_MAX_AGE_S,
    });
  }
  redirect("/pet");
}

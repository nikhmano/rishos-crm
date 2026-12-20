import { ConvexError } from "convex/values";

/** The error's code, for the few that ask something back ("friends"). */
export function errorCode(e: unknown): string | undefined {
  if (
    e instanceof ConvexError &&
    typeof e.data === "object" &&
    e.data !== null &&
    typeof (e.data as { code?: unknown }).code === "string"
  )
    return (e.data as { code: string }).code;
  return undefined;
}

/** The sentence to show for a failed save. Our own errors carry a readable message. */
export function errorText(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === "string") return e.data;
  if (
    e instanceof ConvexError &&
    typeof e.data === "object" &&
    e.data !== null &&
    typeof (e.data as { message?: unknown }).message === "string"
  )
    return (e.data as { message: string }).message;
  return "Something went wrong. Try again.";
}

// Clerk only mounts once real keys are set. Without keys, Clerk's "keyless"
// mode would silently create a temporary Clerk app, so we skip it entirely.
export const clerkEnabled = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
);

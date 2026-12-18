import { redirect } from "next/navigation";

// Sign-in lives on the home page.
export default function SignInPage() {
  redirect("/");
}

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { resolveLandingPath } from "@/lib/data/agencies";

/** `/` only routes: to the login page, the agency picker, or the agency the person last used. */
export default async function RootPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  redirect(await resolveLandingPath(user.id));
}

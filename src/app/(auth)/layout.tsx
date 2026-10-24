import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

/** Pages for people who are not signed in. Anyone with a session is sent to their workspace. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/");
  return <div className="flex min-h-dvh flex-col">{children}</div>;
}

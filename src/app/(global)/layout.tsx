import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/sign-out-button";
import { UserAvatar } from "@/components/user-avatar";
import { UserProvider } from "@/components/user-provider";
import { Wordmark } from "@/components/wordmark";
import { getCurrentUser } from "@/lib/auth";

/** Pages that belong to the person, not to an agency: the agency picker and the account. */
export default async function GlobalLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <UserProvider user={user}>
      <div className="flex min-h-dvh flex-col">
        <header className="border-b border-border">
          <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-4 px-4">
            <Link href="/" className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <Wordmark className="text-sm" />
            </Link>
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/account"
                className="flex min-w-0 items-center gap-2 rounded-full outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <UserAvatar name={user.name} avatarUrl={user.avatarUrl} size="sm" />
                <span className="hidden truncate text-sm text-muted-foreground sm:inline">{user.name}</span>
              </Link>
              <SignOutButton />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">{children}</main>
      </div>
    </UserProvider>
  );
}

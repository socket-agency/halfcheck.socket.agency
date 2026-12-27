import type { Metadata } from "next";
import { Wordmark } from "@/components/wordmark";
import { safeNextPath } from "@/lib/next-path";
import { LoginForm } from "./_components/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const nextPath = safeNextPath(Array.isArray(next) ? next[0] : next);

  return (
    <main className="flex flex-1 flex-col lg:flex-row">
      <section
        aria-hidden
        className="bg-ember-mesh bg-noise relative hidden flex-1 items-center justify-center overflow-hidden lg:flex"
      >
        <div className="relative z-10 flex flex-col items-center gap-5 px-12">
          <Wordmark withDomain className="text-4xl text-foreground xl:text-5xl" />
          <p className="max-w-md text-center text-sm leading-relaxed text-muted-foreground">
            Boards, people and progress for every client, in one place.
          </p>
        </div>
      </section>

      <section className="bg-noise relative flex flex-1 items-center justify-center bg-card px-4 py-12 lg:max-w-[40%]">
        <div className="relative z-10 w-full max-w-sm">
          <Wordmark className="mb-10 block text-sm text-muted-foreground lg:hidden" />
          <LoginForm nextPath={nextPath} />
          <Wordmark className="mt-12 hidden text-center text-xs text-muted-foreground/70 lg:block" />
        </div>
      </section>
    </main>
  );
}

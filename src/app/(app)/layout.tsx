import { getCurrentUser } from "@/lib/auth";
import { getBoardSummary } from "@/lib/board-summary";
import { redirect } from "next/navigation";
import { EmberNav } from "./_components/nav";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, summary] = await Promise.all([
    getCurrentUser(),
    getBoardSummary(),
  ]);
  if (!user) redirect("/login");

  return (
    <div className="flex h-dvh overflow-hidden">
      <EmberNav
        userName={user.name}
        userRole={user.role}
        progressDone={summary.done}
        progressTotal={summary.total}
      />
      <main className="flex-1 overflow-hidden bg-background">{children}</main>
    </div>
  );
}

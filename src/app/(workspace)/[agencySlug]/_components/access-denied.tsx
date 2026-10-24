import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shown in place of a page the viewer belongs to the agency for, but lacks the role to open. */
export function AccessDenied({
  agencySlug,
  what,
  who = "agency staff",
}: {
  agencySlug: string;
  what: string;
  /** Who may open it, completing "Only … can open …". */
  who?: string;
}) {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="max-w-sm text-center">
        <h1 className="text-2xl font-semibold">Not available to you</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Only {who} can open {what}. Ask an owner of the agency if you need it.
        </p>
        <Link href={`/${agencySlug}`} className={cn(buttonVariants({ variant: "outline" }), "mt-6")}>
          Back to the agency
        </Link>
      </div>
    </div>
  );
}

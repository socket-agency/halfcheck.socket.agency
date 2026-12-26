import Link from "next/link";
import { Button } from "@/components/ui/button";

/** The page for a URL that does not exist or that this person cannot see; both read the same so nothing leaks. */
export function NotFoundView({ homeHref = "/" }: { homeHref?: string }) {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="max-w-sm text-center">
        <p className="font-mono text-sm text-muted-foreground">404</p>
        <h1 className="mt-2 text-2xl font-semibold">Nothing here</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          The link may be wrong, or this page belongs to a workspace you are not part of.
        </p>
        <Button variant="outline" className="mt-6" nativeButton={false} render={<Link href={homeHref} />}>
          Back to your workspace
        </Button>
      </div>
    </div>
  );
}

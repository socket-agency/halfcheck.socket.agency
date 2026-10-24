export default function AgencyLoading() {
  return (
    <div className="p-6" role="status" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <div className="h-7 w-48 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

export function Stat({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: number;
  detail?: string;
  /** A colour for the number when it carries a warning or a win. */
  tone?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card px-5 py-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 flex items-baseline gap-2">
        <span className="text-3xl font-semibold tabular-nums" style={tone ? { color: tone } : undefined}>
          {value}
        </span>
        {detail ? <span className="text-sm text-muted-foreground">{detail}</span> : null}
      </p>
    </div>
  );
}

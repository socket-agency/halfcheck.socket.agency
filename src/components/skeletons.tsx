import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const CARDS_PER_BOARD_COLUMN = [4, 3, 2, 2, 1, 3];
const TABLE_ROWS = 10;
const LIST_ROWS = 5;
const FORM_FIELDS = 3;

function Bone({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-muted motion-reduce:animate-none", className)} />;
}

function LoadingRegion({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

function FilterBarBones() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Bone className="h-8 w-40" />
      <Bone className="h-8 w-24" />
      <Bone className="h-8 w-24" />
      <Bone className="h-8 w-20" />
    </div>
  );
}

function PageHeadingBones() {
  return (
    <div className="space-y-2">
      <Bone className="h-8 w-56" />
      <Bone className="h-4 w-72 max-w-full" />
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <LoadingRegion label="Loading the board" className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
        <Bone className="h-7 w-56" />
        <Bone className="h-8 w-28" />
      </div>
      <div className="border-b border-border px-4 py-2 sm:px-6">
        <FilterBarBones />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden p-4 sm:p-6">
        <div className="flex h-full gap-4">
          {CARDS_PER_BOARD_COLUMN.map((cards, column) => (
            <div key={column} className="flex w-72 shrink-0 flex-col">
              <Bone className="mb-3 h-9 rounded-lg" />
              <div className="flex flex-col gap-2.5 p-1">
                {Array.from({ length: cards }, (_, card) => (
                  <Bone key={card} className={cn("rounded-lg", card % 2 === 0 ? "h-24" : "h-20")} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </LoadingRegion>
  );
}

export function AllTasksSkeleton() {
  return (
    <LoadingRegion label="Loading all tasks" className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-6">
      <PageHeadingBones />
      <FilterBarBones />
      <div className="overflow-hidden rounded-xl border border-border">
        <Bone className="h-9 rounded-none" />
        {Array.from({ length: TABLE_ROWS }, (_, row) => (
          <div key={row} className="flex items-center gap-4 border-t border-border px-3.5 py-3">
            <Bone className="h-4 flex-1" />
            <Bone className="hidden h-4 w-36 md:block" />
            <Bone className="hidden h-4 w-20 md:block" />
            <Bone className="h-5 w-16" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function DashboardSkeleton() {
  return (
    <LoadingRegion label="Loading the dashboard" className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeadingBones />
        <Bone className="h-8 w-32" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, tile) => (
          <Bone key={tile} className="h-20 rounded-xl" />
        ))}
      </div>
      <Bone className="h-28 rounded-xl" />
      <Bone className="h-64 rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, chart) => (
          <Bone key={chart} className="h-56 rounded-xl" />
        ))}
      </div>
    </LoadingRegion>
  );
}

export function ListPageSkeleton({ label }: { label: string }) {
  return (
    <LoadingRegion label={label} className="mx-auto w-full max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeadingBones />
        <Bone className="h-8 w-32" />
      </div>
      <div className="overflow-hidden rounded-xl border border-border">
        {Array.from({ length: LIST_ROWS }, (_, row) => (
          <div key={row} className={cn("flex items-center gap-3 px-4 py-3", row > 0 && "border-t border-border")}>
            <Bone className="size-8 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Bone className="h-4 w-40 max-w-full" />
              <Bone className="h-3 w-56 max-w-full" />
            </div>
            <Bone className="h-7 w-24" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

export function SettingsSkeleton() {
  return (
    <LoadingRegion label="Loading the settings" className="mx-auto w-full max-w-xl space-y-8 p-4 sm:p-6">
      <PageHeadingBones />
      <div className="space-y-5">
        {Array.from({ length: FORM_FIELDS }, (_, field) => (
          <div key={field} className="space-y-2">
            <Bone className="h-4 w-28" />
            <Bone className="h-9" />
          </div>
        ))}
        <Bone className="h-8 w-28" />
      </div>
    </LoadingRegion>
  );
}

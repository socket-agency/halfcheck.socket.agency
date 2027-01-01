"use client";

import { usePathname } from "next/navigation";
import {
  AllTasksSkeleton,
  BoardSkeleton,
  DashboardSkeleton,
  ListPageSkeleton,
  SettingsSkeleton,
} from "@/components/skeletons";
import { skeletonForPath, type SkeletonKind } from "@/lib/skeleton-for-path";

const skeletons: Record<SkeletonKind, React.ReactNode> = {
  dashboard: <DashboardSkeleton />,
  board: <BoardSkeleton />,
  allTasks: <AllTasksSkeleton />,
  members: <ListPageSkeleton label="Loading the members" />,
  apiKeys: <ListPageSkeleton label="Loading the API keys" />,
  settings: <SettingsSkeleton />,
};

export default function AgencyLoading() {
  return skeletons[skeletonForPath(usePathname())];
}

"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  size?: "sm" | "default" | "lg";
  className?: string;
}

/** A person's picture, or their initials on the muted surface when they have none. */
export function UserAvatar({ name, avatarUrl, size = "default", className }: UserAvatarProps) {
  return (
    <Avatar size={size} className={cn("bg-muted", className)}>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
      <AvatarFallback aria-hidden className="font-medium text-foreground/80">
        {initials(name)}
      </AvatarFallback>
      <span className="sr-only">{name}</span>
    </Avatar>
  );
}

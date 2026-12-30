import type React from "react";
import { avatarColorClass, initials } from "@/lib/avatar";
import { cn } from "@/lib/utils";

interface AvatarProps {
  name: string;
  src?: string | null;
  label?: string;
  className?: string;
}

export function Avatar({ name, src, label = name, className }: AvatarProps): React.ReactNode {
  if (src !== null && src !== undefined && src !== "") {
    return (
      // biome-ignore lint/performance/noImgElement: small avatar, next/image not warranted here
      <img
        src={src}
        alt={label}
        className={cn(
          "inline-block h-7 w-7 shrink-0 rounded-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10",
          className,
        )}
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={label}
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
        avatarColorClass(name),
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

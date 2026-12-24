"use client";
import { LogOut, Settings, User } from "lucide-react";
import Link from "next/link";
import type React from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { VersionStamp } from "@/features/release/ui/VersionStamp";
import { AppearanceMenuSection } from "@/features/theme/AppearanceMenuSection";
import { APPEARANCE_DEFAULT, type Appearance } from "@/features/theme/appearance";
import { useAppearanceChoice } from "@/features/theme/useAppearanceChoice";
import { avatarColorClass, initials } from "@/lib/avatar";
import { cn } from "@/lib/utils";
import { useLogout } from "./useLogout";

export function UserMenu({
  userId,
  userName,
  avatarUrl,
  appearance = APPEARANCE_DEFAULT,
}: {
  userId: string;
  userName?: string;
  avatarUrl?: string | null;
  appearance?: Appearance;
}): React.ReactNode {
  const hasPhoto = avatarUrl !== undefined && avatarUrl !== null && avatarUrl !== "";
  const appearanceChoice = useAppearanceChoice(appearance);
  const logout = useLogout();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Account menu"
          className={cn(
            "flex h-8 w-8 items-center justify-center overflow-hidden rounded-full text-xs font-semibold transition-transform active:scale-[0.96]",
            hasPhoto
              ? "outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
              : avatarColorClass(userName !== undefined && userName !== "" ? userName : userId),
          )}
        >
          {hasPhoto ? (
            // biome-ignore lint/performance/noImgElement: tiny header avatar, next/image not warranted
            <img
              src={avatarUrl}
              alt={userName ?? "Account"}
              className="h-full w-full rounded-full object-cover"
            />
          ) : userName !== undefined && userName !== "" ? (
            initials(userName)
          ) : (
            <User aria-hidden="true" className="h-4 w-4" />
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent aria-label="Account" align="end" className="w-56">
        <DropdownMenuLabel className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          My account
        </DropdownMenuLabel>
        <DropdownMenuItem asChild className="gap-2.5">
          <Link href="/settings/profile">
            <Settings aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
            Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2.5" onSelect={() => void logout()}>
          <LogOut aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
          Log out
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <AppearanceMenuSection choice={appearanceChoice} />
        <VersionStamp />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

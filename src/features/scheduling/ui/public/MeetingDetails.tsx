import { Clock, type LucideIcon, MapPin, User, Video } from "lucide-react";
import type React from "react";
import type { PublicLinkView } from "../../publicView";
import { PUBLIC_STRINGS as T } from "./strings";

export function Fact({
  icon: Icon,
  children,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <li className="flex gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

export function MeetingDetails({ view }: { view: PublicLinkView }): React.ReactNode {
  const video = T.video[view.videoMode];
  return (
    <div className="space-y-4 text-sm [overflow-wrap:anywhere]">
      <div className="space-y-1">
        {view.companyName !== null && (
          <p className="font-medium text-muted-foreground">{view.companyName}</p>
        )}
        <h1 className="text-display leading-tight tracking-tight">{view.meetingName}</h1>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 md:flex-col">
        <Fact icon={User}>{view.hostName}</Fact>
        <Fact icon={Clock}>{T.duration(view.durationMinutes)}</Fact>
        {video !== null && <Fact icon={Video}>{video}</Fact>}
        {view.location !== null && <Fact icon={MapPin}>{view.location}</Fact>}
      </ul>
      {view.description !== null && (
        <p className="whitespace-pre-line text-muted-foreground">{view.description}</p>
      )}
    </div>
  );
}

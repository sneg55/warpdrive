import type { Metadata } from "next";
import type React from "react";
import type { TokenContext } from "@/features/scheduling/publicHttp";
import { loadManagePage, publicPageMetadata } from "@/features/scheduling/publicPage";
import { ManagePage } from "@/features/scheduling/ui/public/ManagePage";
import { Unavailable } from "@/features/scheduling/ui/public/Unavailable";

export async function generateMetadata({ params }: TokenContext): Promise<Metadata> {
  return publicPageMetadata(await loadManagePage((await params).token));
}

export default async function ManageRoute({ params }: TokenContext): Promise<React.ReactElement> {
  const page = await loadManagePage((await params).token);
  if (page.state !== "ready") return <Unavailable reason={page.state} />;
  return <ManagePage {...page.props} />;
}

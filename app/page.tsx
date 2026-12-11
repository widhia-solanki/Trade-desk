import { Workspace } from "./workspace";
import { demoSnapshot } from "@/lib/demo";
import { publicDemoEnabled } from "@/lib/public-demo";

export const dynamic = "force-dynamic";
export default async function Page({searchParams}: {searchParams: Promise<{ view?: string; mode?: string; gmail?: string }>}) {
  const query = await searchParams;
  const publicDemo = publicDemoEnabled();
  const mode = !publicDemo && query.mode === "live" ? "live" : "demo";
  const initial = publicDemo ? demoSnapshot() : (await import("@/lib/db")).snapshot(mode);
  return <Workspace initial={initial} publicDemo={publicDemo} initialMode={mode} initialView={query.view === "Discover" || query.view === "Leads" || query.view === "Outreach" ? query.view : "Overview"} gmailNotice={query.gmail || ""}/>;
}

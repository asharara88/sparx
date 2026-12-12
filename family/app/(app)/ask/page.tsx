import { createClient } from "@/lib/supabase/server";
import type { AskChat, HomeSummary, Me, RpcError } from "@/lib/types";
import { can } from "@/lib/types";
import { childName } from "@/lib/names";
import { Assistant } from "@/components/Assistant";
import { quickContextOf } from "@/lib/assistant/quick-context";
import { meOnce } from "@/lib/server/me";
import { homeSummary } from "@/lib/server/child";
import { questionsFor } from "@/lib/assistant/screen-questions";

export const dynamic = "force-dynamic";

export default async function AskPage({ searchParams }: { searchParams: Promise<{ c?: string; q?: string; say?: string; from?: string }> }) {
  const supabase = await createClient();
  const { c, q, say, from } = await searchParams;
  const { data: meData } = await meOnce();
  const me = meData as Me;
  if (!can(me, "assistant", "view")) {
    return (
      <div className="card mt-4">
        <h1 className="page-title">Ask</h1>
        <p className="mt-2">The assistant is not switched on for your role. Ask an admin.</p>
      </div>
    );
  }
  const child = childName(me);
  // The screen the star was tapped on (components/HelperFab): its own questions come first.
  const screen = from && /^(home|child|lana|patterns|milk|plan|calendar|simple)$/.test(from) ? from : null;
  const s: string[] = [];
  if (q && q.trim()) s.push(q.trim().slice(0, 200));
  s.push(...questionsFor(screen, me));
  if (can(me, "lana", "view")) s.push(`When did ${child} last feed?`, `How did ${child} sleep last night?`);
  if (can(me, "calendar", "view")) s.push("Who's home Thursday?", "What's on tomorrow?");
  if (can(me, "assistant", "add") && can(me, "lana", "add")) s.push("Log a 120 ml bottle now");
  // Plain logs ("120 ml bottle", "wet nappy") are read on the phone and saved at once: it needs
  // the child, her entry types and any running sleep. With two or more children the context
  // carries them all and a log that names nobody asks "Whose?" (lib/assistant/quick-who.ts), as
  // Home's Tell me does; the child on screen is the one this phone shows (homeSummary).
  const quickOn = can(me, "lana", "add");
  const [{ data: chatRows }, { data: current }, { data: sumData }] = await Promise.all([
    supabase.from("ask_chats").select("id, title, updated_at").order("updated_at", { ascending: false }).limit(30),
    c && /^[0-9a-f-]{36}$/.test(c) ? supabase.from("ask_chats").select("*").eq("id", c).maybeSingle() : Promise.resolve({ data: null }),
    quickOn ? homeSummary(supabase, me) : Promise.resolve({ data: null }),
  ]);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: me.household.timezone }).format(new Date()));
  const greeting = `${hour < 5 ? "Hello" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}, ${me.member.display_name}`;
  const quick = quickContextOf(sumData as HomeSummary | RpcError | null, me);
  return <Assistant key={c ?? say ?? "new"} suggestions={[...new Set(s)].slice(0, 5)} greeting={greeting} chats={(chatRows as Pick<AskChat, "id" | "title" | "updated_at">[] | null) ?? []} initial={(current as AskChat | null) ?? null} autoAsk={say?.trim().slice(0, 300) || null} screen={screen} quick={quick} />;
}

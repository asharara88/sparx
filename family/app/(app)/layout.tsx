import { redirect } from "next/navigation";
import { accountLabel } from "@/lib/phone";
import { cookies } from "next/headers";
import { isConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { PREVIEW_COOKIE } from "@/lib/server/preview";
import type { Me, RpcError } from "@/lib/types";
import { MeProvider } from "@/lib/me-context";
import { consentOn } from "@/lib/photo-consent";
import { Nav } from "@/components/Nav";
import { NotConfigured } from "@/components/NotConfigured";
import { SignOutButton } from "@/components/SignOutButton";
import { CreateHome } from "@/components/CreateHome";
import { HomeSwitcher } from "@/components/HomeSwitcher";
import { OfflineFlusher } from "@/components/OfflineFlusher";
import { HelperFab } from "@/components/HelperFab";
import { PreviewBanner } from "@/components/PreviewBanner";
import { BindHome } from "@/components/RememberHome";
import { PageSwap, PageSwapProvider } from "@/components/PageSwap";
import { NightScreen } from "@/components/NightScreen";
import { nightWindow } from "@/lib/night";
import { firstChild } from "@/lib/names";
import dynamic from "next/dynamic";
import { meOnce } from "@/lib/server/me";
import { START_COOKIE, codeFromCookie } from "@/lib/start-code";

// Drawn only in a home with two or more children (me.shown), so one-child screens load no more script.
const ChildBind = dynamic(() => import("@/components/ChildBind").then((m) => m.ChildBind));

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isConfigured()) return <NotConfigured />;
  const supabase = await createClient();
  // Who is signed in, and who they are in the home, asked together: each is a round trip.
  const [{ data: auth }, meRes] = await Promise.all([
    supabase.auth.getUser(),
    meOnce(),
  ]);
  if (!auth.user) {
    // A "view as" token the database no longer accepts must not look like a sign-out:
    // end the preview and come back as the admin.
    if ((await cookies()).get(PREVIEW_COOKIE)?.value)
      redirect("/api/view-as/exit");
    redirect("/login");
  }

  const { data, error } = meRes;
  const me = data as Me | RpcError | null;

  // In no home yet: make one, or wait to be added (docs/MULTI_HOME.md). A start code's link
  // left the code in a cookie (app/start/[code]): the form opens with it.
  if (me && !me.ok && me.error === "no_member")
    return <CreateHome email={auth.user.email || null} phone={auth.user.phone || null} code={codeFromCookie((await cookies()).get(START_COOKIE)?.value)} />;

  // This device was showing a home the account is no longer in (removed, or deleted):
  // nothing runs as it; pick one of the others (the switch binds the device to it).
  if (me && !me.ok && me.error === "not_in_home") {
    return (
      <main className="mx-auto max-w-md p-6 pt-16">
        <div className="card">
          <h1 className="mb-2 text-2xl font-bold">Not in that home any more</h1>
          <p>{me.message}</p>
          <div className="mt-4">
            <HomeSwitcher homes={me.homes ?? []} recover />
          </div>
          <p className="muted mt-2 text-sm">Signed in as {accountLabel(auth.user)}</p>
          <div className="mt-6">
            <SignOutButton />
          </div>
        </div>
      </main>
    );
  }

  if (error || !me || !me.ok) {
    return (
      <main className="mx-auto max-w-md p-6 pt-16">
        <div className="card">
          <h1 className="mb-2 text-2xl font-bold">Almost there</h1>
          <p>
            {me && !me.ok
              ? me.message
              : "We could not load your details. Check your connection and try again."}
          </p>
          <p className="muted mt-2 text-sm">Signed in as {accountLabel(auth.user)}</p>
          <div className="mt-6">
            <SignOutButton />
          </div>
        </div>
      </main>
    );
  }

  const large = me.member.large_text ?? me.role.id !== "admin";
  // The first child's night is the home's night: the screen goes very dark during it (whichever child the phone shows).
  const night = nightWindow(firstChild(me));
  return (
    <MeProvider me={{ ...me, photo_consent_on: consentOn(process.env.PHOTO_CONSENT) }}>
      <PageSwapProvider>
        <div
          data-size={large ? "large" : undefined}
          className="mx-auto flex min-h-dvh max-w-2xl flex-col"
        >
          {me.preview && (
            <PreviewBanner name={me.member.display_name} role={me.role.label} />
          )}
          <main className="flex-1">
            <PageSwap>{children}</PageSwap>
          </main>
          <Nav />
          <HelperFab />
          <OfflineFlusher />
          {me.shown && <ChildBind shown={me.shown} />}
          <NightScreen
            from={night.from}
            to={night.to}
            timezone={me.household.timezone}
          />
          {!me.preview && (
            <BindHome id={me.household.id} name={me.household.name} />
          )}
        </div>
      </PageSwapProvider>
    </MeProvider>
  );
}

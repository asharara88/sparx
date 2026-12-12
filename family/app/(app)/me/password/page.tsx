import Link from "next/link";
import { PasswordForm } from "@/components/PasswordForm";
import { PasskeyCard } from "@/components/PasskeyCard";
import { PageHeader } from "@/components/PageHeader";

export const dynamic = "force-dynamic";

/** Reached from More → Sign-in (a passkey, then the password), and from the "forgot password" e-mail link. */
export default async function PasswordPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const { reset } = await searchParams;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/me" title={reset === "1" ? "Password" : "Sign-in"} />
      {reset !== "1" && <PasskeyCard />}
      <PasswordForm afterReset={reset === "1"} />
    </div>
  );
}

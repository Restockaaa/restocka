"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthCard, CodeField, DemoAccounts, DemoCodeNote, PhoneField, Submit } from "@/components/auth-ui";
import { HOME_FOR, useStore } from "@/components/store-provider";
import type { Me } from "@/lib/auth";

/** Only same-site paths are allowed as a return address. */
function nextPath(me: Me) {
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") ? n : HOME_FOR[me.role];
}

export default function LoginPage() {
  const router = useRouter();
  const { refreshMe, toast } = useStore();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [demoCode, setDemoCode] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const done = (me: Me) => {
    toast(`Welcome back, ${me.name.split(" ")[0]}.`);
    router.replace(nextPath(me));
  };

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, mode: "login" }) });
    const j = await res.json();
    setBusy(false);
    if (!res.ok) return setError(j.error);
    setDemoCode(j.demoCode);
    setCode("");
    setStep("code");
  }

  async function verify(c = code) {
    if (c.length !== 6) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, code: c }) });
    const j = await res.json();
    setBusy(false);
    if (!res.ok) return setError(j.error);
    const me = await refreshMe();
    if (me) done(me);
  }

  return (
    <div className="py-4 sm:py-10">
      {step === "phone" ? (
        <AuthCard
          title="Welcome back"
          sub="Log in with your phone number. We'll send you a 6-digit code."
          footer={
            <>
              New to ReStocka?{" "}
              <Link href="/signup" className="text-leaf font-medium underline-offset-2 hover:underline">
                Create an account
              </Link>
            </>
          }
        >
          <form onSubmit={sendCode} className="space-y-4">
            <PhoneField value={phone} onChange={setPhone} autoFocus />
            {error && (
              <p role="alert" className="text-sm text-tomato">
                {error}{" "}
                {error.includes("no account") && (
                  <Link href="/signup" className="underline font-medium">
                    Sign up
                  </Link>
                )}
              </p>
            )}
            <Submit busy={busy} disabled={phone.replace(/\D/g, "").length < 10}>
              Send code
            </Submit>
          </form>
          <DemoAccounts onDone={done} />
        </AuthCard>
      ) : (
        <AuthCard title="Enter your code" sub={`We sent a 6-digit code to +234 ${phone.replace(/^0/, "")}.`}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              verify();
            }}
            className="space-y-4"
          >
            <DemoCodeNote
              code={demoCode}
              onUse={() => {
                setCode(demoCode!);
                verify(demoCode!);
              }}
            />
            <CodeField value={code} onChange={setCode} onComplete={verify} />
            {error && (
              <p role="alert" className="text-sm text-tomato">
                {error}
              </p>
            )}
            <Submit busy={busy} disabled={code.length !== 6}>
              Log in
            </Submit>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted hover:text-ink" onClick={() => setStep("phone")}>
                Change number
              </button>
              <button type="button" className="text-leaf hover:underline" onClick={() => sendCode()}>
                Send a new code
              </button>
            </div>
          </form>
        </AuthCard>
      )}
    </div>
  );
}

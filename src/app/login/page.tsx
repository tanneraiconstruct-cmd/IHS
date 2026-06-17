"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function sanitizeNext(raw: string | null): string {
  if (!raw) return "/";
  if (!raw.startsWith("/")) return "/";
  if (raw.startsWith("//")) return "/";
  return raw;
}

const DEV_USERS = [
  { label: "Scheduler (IHS)", email: "scheduler@ihs.test", password: "password123" },
  { label: "Trade Editor", email: "tp-editor@trade.test", password: "password123" },
  { label: "Trade Viewer", email: "tp-viewer@trade.test", password: "password123" },
];

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = sanitizeNext(searchParams.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function signIn(creds: { email: string; password: string }) {
    setError(null);
    setSubmitting(true);
    const sb = createSupabaseBrowserClient();
    const { error } = await sb.auth.signInWithPassword(creds);
    setSubmitting(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.push(next);
    router.refresh();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await signIn({ email, password });
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-slate-50 p-6">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm"
      >
        <h1 className="mb-1 text-lg font-semibold text-slate-900">IHS Schedule</h1>
        <p className="mb-4 text-xs text-slate-500">Sign in to continue</p>

        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Email</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-sky-500 focus:outline-none"
          />
        </label>

        <label className="mb-4 block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Password</span>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-sky-500 focus:outline-none"
          />
        </label>

        {error && (
          <p className="mb-3 text-xs text-red-600" role="alert">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
        >
          {submitting ? "Signing in…" : "Sign in"}
        </button>

        {process.env.NODE_ENV !== "production" && (
          <div className="mt-5 border-t border-slate-200 pt-4">
            <p className="mb-2 text-xs font-medium text-slate-500">Dev quick sign-in</p>
            <div className="flex flex-col gap-1.5">
              {DEV_USERS.map((u) => (
                <button
                  key={u.email}
                  type="button"
                  disabled={submitting}
                  onClick={() => signIn({ email: u.email, password: u.password })}
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {u.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

"use client";

import { AlertCircle, CheckCircle2, FileCheck2, Lock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { ApiError, login, signup } from "@/lib/api";

interface AuthFormProps {
  mode: "login" | "signup";
  expired?: boolean;
}

export function AuthForm({ mode, expired }: AuthFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isSignup = mode === "signup";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        await signup(email.trim(), password);
      } else {
        await login(email.trim(), password);
      }
      router.push("/documents");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Unable to reach the server. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900">
      <AppHeader />

      <main className="page-container page-shell flex flex-1 items-start justify-center lg:items-center">
        <div className="grid w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-12">
          {/* Left editorial column */}
          <div className="flex flex-col justify-between border-b border-slate-200 bg-slate-50/80 p-6 sm:p-7 lg:col-span-6 lg:border-r lg:border-b-0">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Private Document Workspace
              </span>

              <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                No evidence, no answer.
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Upload private PDFs with complex tables, ask questions, and inspect exact verbatim
                quotes linked straight to the source page.
              </p>

              <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong className="font-semibold text-slate-900">Verified citations:</strong>{" "}
                    ungrounded claims and fabricated quotes are stripped automatically.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                  <span>
                    <strong className="font-semibold text-slate-900">Atomic versions:</strong>{" "}
                    replacing a PDF switches versions cleanly and flags outdated answers.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                  <span>
                    <strong className="font-semibold text-slate-900">Private by user:</strong>{" "}
                    every document, chunk, and citation is scoped strictly to your account.
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs leading-relaxed text-slate-600">
              <strong className="font-semibold text-slate-800">AI privacy note:</strong> Document
              pages are processed via the configured Gemini API key. Use a paid-tier key for
              confidential files; Gemini&apos;s free tier may use submitted content to improve Google
              products.
            </div>
          </div>

          {/* Right form column */}
          <div className="flex flex-col justify-center p-6 sm:p-7 lg:col-span-6">
            <div className="mx-auto w-full max-w-sm">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                {isSignup ? "Create your workspace" : "Sign in to your workspace"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {isSignup
                  ? "Start uploading and querying verified PDFs."
                  : "Enter your email and password to continue."}
              </p>

              {expired && !error && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>Your session expired. Please sign in again.</span>
                </div>
              )}

              {error && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
                <div>
                  <label
                    htmlFor="email"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                  >
                    Email
                  </label>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                  >
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    autoComplete={isSignup ? "new-password" : "current-password"}
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 focus:ring-2 focus:ring-blue-200 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting
                    ? isSignup
                      ? "Creating account..."
                      : "Signing in..."
                    : isSignup
                    ? "Create account"
                    : "Sign in"}
                </button>
              </form>

              <p className="mt-5 text-center text-sm text-slate-600">
                {isSignup ? (
                  <>
                    Already have an account?{" "}
                    <Link href="/login" className="font-semibold text-blue-600 hover:underline">
                      Sign in
                    </Link>
                  </>
                ) : (
                  <>
                    Need an account?{" "}
                    <Link href="/signup" className="font-semibold text-blue-600 hover:underline">
                      Sign up
                    </Link>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

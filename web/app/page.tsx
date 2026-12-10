"use client";

import { ArrowRight, CheckCircle2, FileSearch, Lock, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getMe } from "@/lib/api";

export default function HomePage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    getMe()
      .then(() => router.replace("/documents"))
      .catch(() => setChecking(false));
  }, [router]);

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5 font-semibold tracking-tight text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <ShieldCheck className="h-4.5 w-4.5" />
            </span>
            <span>ViralLens Docs</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Strict Grounded Document Q&amp;A
          </span>
          <h1 className="mt-5 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            No evidence, no answer.
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-slate-600">
            Ask questions across your private PDFs and multi-page tables. Every claim is checked on
            the server against exact quotes and numbers—or refused cleanly.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700"
            >
              Create free workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Sign in
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">Verified Quotes</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Every claim must carry a verbatim substring quote and matching numeric values from the
              source chunk.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <FileSearch className="h-5 w-5 text-blue-600" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">Page-wise Tables</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              PDFs are parsed page-by-page with carried table headers and cited straight to{" "}
              <code className="font-mono text-xs text-slate-800">#page=N</code>.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <Lock className="h-5 w-5 text-slate-700" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">Atomic Lifecycle</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Replace PDFs without downtime, flag outdated answers automatically, and cascade-delete
              on request.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

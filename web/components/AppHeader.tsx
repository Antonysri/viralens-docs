"use client";

import { FileText, LogOut, Menu, MessageSquare, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { logout } from "@/lib/api";

interface AppHeaderProps {
  email?: string;
}

export function AppHeader({ email }: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      router.push("/login");
    }
  }

  const isAuthenticated = Boolean(email);
  const isDocs = pathname.startsWith("/documents");
  const isChat = pathname.startsWith("/chat");
  const isLogin = pathname.startsWith("/login");
  const isSignup = pathname.startsWith("/signup");

  return (
    <header className="sticky top-0 z-40 h-14 w-full shrink-0 border-b border-slate-200 bg-white/95 shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur">
      <div className="page-container flex h-full items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-5">
          <Link
            href={isAuthenticated ? "/documents" : "/"}
            className="flex shrink-0 items-center gap-2 font-semibold tracking-tight whitespace-nowrap text-slate-900"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
              <ShieldCheck className="h-4.5 w-4.5" />
            </span>
            <span className="text-sm sm:text-[15px]">ViralLens Docs</span>
          </Link>

          {isAuthenticated && (
            <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
              <Link
                href="/documents"
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition ${
                  isDocs
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <FileText className="h-4 w-4 shrink-0" />
                Documents
              </Link>
              <Link
                href="/chat"
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition ${
                  isChat
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <MessageSquare className="h-4 w-4 shrink-0" />
                Q&amp;A Workspace
              </Link>
            </nav>
          )}
        </div>

        {isAuthenticated ? (
          <>
            <div className="hidden items-center gap-2.5 lg:flex">
              <span className="max-w-[220px] truncate rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
                {email}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                disabled={signingOut}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                Sign out
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 lg:hidden"
              aria-label="Toggle navigation menu"
            >
              {menuOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
            </button>
          </>
        ) : (
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href="/login"
              className={`inline-flex shrink-0 items-center rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition sm:px-3 sm:text-sm ${
                isLogin
                  ? "bg-slate-100 text-slate-900"
                  : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className={`inline-flex shrink-0 items-center rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition sm:px-3.5 sm:text-sm ${
                isSignup
                  ? "bg-blue-700 text-white"
                  : "bg-blue-600 text-white shadow-xs hover:bg-blue-700"
              }`}
            >
              Get started
            </Link>
          </div>
        )}
      </div>

      {isAuthenticated && menuOpen && (
        <div className="border-b border-slate-200 bg-white px-4 py-3 shadow-md lg:hidden">
          <div className="flex flex-col gap-1">
            <Link
              href="/documents"
              onClick={() => setMenuOpen(false)}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                isDocs ? "bg-blue-50 text-blue-700" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              <FileText className="h-4 w-4 shrink-0" />
              Documents
            </Link>
            <Link
              href="/chat"
              onClick={() => setMenuOpen(false)}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                isChat ? "bg-blue-50 text-blue-700" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              <MessageSquare className="h-4 w-4 shrink-0" />
              Q&amp;A Workspace
            </Link>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            <span className="truncate text-xs font-medium text-slate-600">{email}</span>
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      )}
    </header>
  );
}

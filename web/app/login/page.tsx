"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";

function LoginInner() {
  const searchParams = useSearchParams();
  const expired = searchParams.get("expired") === "1";
  return <AuthForm mode="login" expired={expired} />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F8FAFC]" />}>
      <LoginInner />
    </Suspense>
  );
}

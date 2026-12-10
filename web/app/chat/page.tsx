"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ApiError, createChat, listChats } from "@/lib/api";

export default function ChatIndexPage() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const chats = await listChats();
        if (cancelled) return;
        if (chats.length > 0) {
          router.replace(`/chat/${chats[0].id}`);
          return;
        }
        const created = await createChat();
        if (!cancelled) {
          router.replace(`/chat/${created.id}`);
        }
      } catch (err) {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          router.replace("/login?expired=1");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
      <div className="flex items-center gap-2.5 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
        Opening workspace...
      </div>
    </div>
  );
}

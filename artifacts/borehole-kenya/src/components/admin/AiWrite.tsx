import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { API } from "@/lib/member";

/** A small "Write for me" button under a text box: the free AI writes (or improves) the text from what the form already says. */
export default function AiWrite({ adminKey, label, hint, context, value, onText }: { adminKey: string; label: string; hint?: string; context: string; value: string; onText: (t: string) => void }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch(`${API}/api/admin/ai-assist`, { method: "POST", headers: { "x-admin-key": adminKey, "content-type": "application/json" }, body: JSON.stringify({ label, hint, context, draft: value }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || "Could not write");
      onText(String(j.text ?? ""));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="mt-1 flex items-center gap-2">
      <button type="button" disabled={busy} onClick={go} className="flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/5 px-2.5 py-1 text-[11px] font-bold text-primary disabled:opacity-50">{busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />} {value.trim() ? "Improve with AI" : "Write for me"}</button>
      {err && <span className="text-[11px] text-red-600">{err}</span>}
    </div>
  );
}

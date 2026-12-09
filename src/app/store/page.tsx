"use client";
import React, { useEffect, useState } from "react";
import { Coins, Store } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { LOOK_CHANGED_EVENT, RafiqAvatar } from "@/components/learn/RafiqAvatar";
import { RAFIQ_CHARACTERS, type EquippedLook } from "@/lib/rafiq-companion-core";
import { NewBadge } from "@/components/NewBadge";

interface Item { id: string; name: string; emoji: string; price: number; slot: string; color?: string; owned: boolean; equipped: boolean }
interface State { xpTotal: number; minted: number; spent: number; balance: number; equipped: Record<string, string>; items: Item[] }
const SLOT_LABEL: Record<string, string> = { hat: "قبعات 🎩", glasses: "نضارات 👓", outfit: "ملابس 👕", theme: "ألوان البرنامج 🎨" };

function Inner() {
  const { activeChild, character, setCharacter } = useApp();
  const [state, setState] = useState<State | null>(null);
  const [msg, setMsg] = useState("");
  // Hover/focus/tap a card to preview the piece ON Rafiq before buying.
  const [preview, setPreview] = useState<Item | null>(null);
  const load = () => fetch("/api/learn/store", { cache: "no-store" }).then((r) => r.json()).then(setState).catch(() => {});
  useEffect(() => { void load(); }, [activeChild?.id]);
  async function act(action: string, itemId?: string, slot?: string) {
    const res = await fetch("/api/learn/store", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, itemId, slot }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok) { setMsg(j?.error || "حصلت مشكلة"); return; }
    setMsg(action === "buy" ? "مبروك! لبّستها لرفيق 🎉" : "تمام ✅");
    setState(j.state);
    // Floating Rafiq + journey + levels re-dress immediately.
    window.dispatchEvent(new Event(LOOK_CHANGED_EVENT));
  }
  const look = (slot: string) => state?.items.find((i) => i.id === state.equipped[slot]);
  const theme = look("theme");
  const equipped: EquippedLook = { ...(state?.equipped || {}) };
  if (preview) equipped[preview.slot as keyof EquippedLook] = preview.id;
  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="tactile-card rounded-3xl p-6 text-center space-y-3" style={theme?.color ? { borderTop: `8px solid ${theme.color}` } : undefined}>
        <Store className="w-10 h-10 text-[#9A6B16] mx-auto" />
        <h1 className="text-2xl sm:text-3xl font-extrabold">متجر رفيق 🛍️</h1>
        {/* Extra top room so tall hats (party/crown) are never clipped. */}
        <div className="pt-10">
          <RafiqAvatar mood="happy" equipped={equipped} showChild className="w-32 sm:w-36" />
        </div>
        <div className="space-y-2" data-testid="character-picker">
          <div className="flex items-center justify-center gap-1.5 font-extrabold text-sm">اختار شخصية رفيقك <NewBadge featureId="girl-character" /></div>
          <div className="flex justify-center gap-3">
            {RAFIQ_CHARACTERS.map((c) => (
              <button key={c.id} type="button" onClick={() => setCharacter(c.id)}
                aria-pressed={character === c.id}
                className={`rounded-3xl border-2 px-4 py-2 font-extrabold min-h-[44px] ${character === c.id ? "border-[#146B5E] bg-[#146B5E]/10 ring-4 ring-[#146B5E]/30" : "border-[#E4D9C8] bg-white"}`}>
                <RafiqAvatar mood="happy" character={c.id} equipped={{}} className="w-14 mx-auto" />
                <span className="block text-sm mt-1">{c.id === "girl" ? "👧 رفيقة" : "👦 رفيق"}{character === c.id ? " ✓" : ""}{c.id === "girl" && <> <NewBadge featureId="girl-character" /></>}</span>
              </button>
            ))}
          </div>
          <p className="text-xs font-bold text-[#5C6370]">اختيارك بيتحفظ ليك وبيظهر في كل الشاشات والأسئلة</p>
        </div>
        <p className="text-xs font-bold text-[#5C6370]">
          {preview ? `معاينة: ${preview.name} — ${preview.owned ? "لابسها دلوقتي في الصورة" : "جرّبها على رفيق قبل ما تشتريها"}` : "مرّر أو دوس على أي قطعة عشان تشوفها على رفيق قبل الشراء"}
        </p>
        {state && (
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-2xl font-extrabold text-[#9A6B16]"><Coins className="w-6 h-6" /> {state.balance} عملة متجر</div>
            <p className="text-xs font-bold text-[#5C6370]">كل 10 XP تكسبهم = عملة واحدة (كسبت {state.minted}، صرفت {state.spent}). الشراء مش بينقّص نجومك ولا XP بتاع تقدمك أبداً ⭐</p>
          </div>
        )}
        {msg && <div className="font-extrabold text-[#146B5E]">{msg}</div>}
      </section>
      {state && ["hat", "glasses", "outfit", "theme"].map((slot) => (
        <section key={slot} className="space-y-2">
          <h2 className="font-extrabold text-lg">{SLOT_LABEL[slot]}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {state.items.filter((i) => i.slot === slot).map((i) => (
              <div
                key={i.id}
                onMouseEnter={() => setPreview(i)}
                onMouseLeave={() => setPreview(null)}
                onFocus={() => setPreview(i)}
                onBlur={() => setPreview(null)}
                onClick={() => setPreview(i)}
                className={`tactile-card rounded-3xl p-4 text-center space-y-2 ${i.equipped ? "ring-4 ring-[#146B5E]/40" : ""} ${preview?.id === i.id ? "ring-4 ring-[#E6A817]/50" : ""}`}
              >
                <div className="text-4xl">{i.emoji}</div>
                <div className="font-extrabold text-sm">{i.name}</div>
                {i.owned ? (
                  <button type="button" onClick={() => void act(i.equipped ? "unequip" : "equip", i.id, slot)}
                    className={`w-full py-2.5 rounded-xl font-extrabold text-sm min-h-[44px] ${i.equipped ? "bg-[#146B5E] text-white" : "bg-[#F2EADB]"}`}>
                    {i.equipped ? "لابسها ✓ (شيلها)" : "لبّسها"}
                  </button>
                ) : (
                  <button type="button" onClick={() => void act("buy", i.id)} disabled={state.balance < i.price}
                    className="w-full py-2.5 rounded-xl font-extrabold text-sm min-h-[44px] bg-[#E6A817] text-white disabled:opacity-40">
                    اشتري بـ {i.price} 🪙
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }

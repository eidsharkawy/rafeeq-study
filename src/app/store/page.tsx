"use client";
import React, { useEffect, useState } from "react";
import {
  Check,
  Coins,
  Glasses,
  HardHat,
  Palette,
  Shirt,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  UserRound,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { AccessoryArt, LOOK_CHANGED_EVENT, RafiqAvatar } from "@/components/learn/RafiqAvatar";
import { RAFIQ_CHARACTERS, THEME_COLORS, type EquippedLook } from "@/lib/rafiq-companion-core";
import { NewBadge } from "@/components/NewBadge";

interface Item {
  id: string;
  name: string;
  emoji: string;
  price: number;
  slot: string;
  color?: string;
  owned: boolean;
  equipped: boolean;
}
interface State {
  xpTotal: number;
  minted: number;
  spent: number;
  balance: number;
  equipped: Record<string, string>;
  items: Item[];
}

const SLOT_META: Record<string, { label: string; Icon: typeof HardHat; cls: string }> = {
  hat: { label: "قبعات", Icon: HardHat, cls: "text-[#C44A20]" },
  glasses: { label: "نضارات", Icon: Glasses, cls: "text-[#2457A7]" },
  outfit: { label: "ملابس", Icon: Shirt, cls: "text-[#146B5E]" },
  theme: { label: "ألوان البرنامج", Icon: Palette, cls: "text-[#7A4FB5]" },
};

const OUTFIT_STAGE_META: Record<
  string,
  { tag: string; tint: string; accent: string }
> = {
  "outfit-original": {
    tag: "الزي الكلاسيكي",
    tint: "bg-[#FAF6EE]",
    accent: "#C44A20",
  },
  "outfit-rocket": {
    tag: "الفضاء",
    tint: "bg-[#E8EEF9]",
    accent: "#2457A7",
  },
  "outfit-ball": {
    tag: "الكورة",
    tint: "bg-[#E4F3EE]",
    accent: "#146B5E",
  },
  "outfit-palette": {
    tag: "الرسم والفن",
    tint: "bg-[#FFF3D6]",
    accent: "#C44A20",
  },
};

/** Clear visual theme badge beside each outfit so every theme reads at a glance. */
function OutfitThemeElement({ outfitId }: { outfitId: string }) {
  if (outfitId === "outfit-rocket") {
    // Crisp retro astronaut helmet emblem
    return (
      <svg viewBox="0 0 80 80" className="w-full h-full block" aria-hidden="true" focusable="false">
        <circle cx="40" cy="40" r="36" fill="#2457A7" stroke="#FFFDF9" strokeWidth="4" />
        {/* Helmet shell */}
        <circle cx="40" cy="42" r="22" fill="#FFFDF9" stroke="#1F242B" strokeWidth="3" />
        {/* Visor */}
        <path
          d="M24 39 Q40 27 56 39 Q55 53 40 54 Q25 53 24 39 Z"
          fill="#146B5E"
          stroke="#1F242B"
          strokeWidth="2.5"
        />
        {/* Visor highlight */}
        <path d="M30 37 Q37 33 44 35" stroke="#FAF6EE" strokeWidth="3" strokeLinecap="round" fill="none" />
        {/* Collar ring */}
        <rect x="24" y="58" width="32" height="7" rx="3.5" fill="#C44A20" stroke="#1F242B" strokeWidth="2" />
        {/* Small star twinkle */}
        <circle cx="62" cy="19" r="3" fill="#E6A817" />
        <circle cx="19" cy="21" r="2.2" fill="#FAF6EE" />
      </svg>
    );
  }
  if (outfitId === "outfit-ball") {
    return <AccessoryArt itemId="outfit-ball" />;
  }
  if (outfitId === "outfit-palette") {
    return <AccessoryArt itemId="outfit-palette" />;
  }
  return (
    <svg viewBox="0 0 80 80" className="w-full h-full block" aria-hidden="true" focusable="false">
      <circle cx="40" cy="40" r="36" fill="#C44A20" stroke="#FFFDF9" strokeWidth="4" />
      <polygon
        points="40,16 46.5,31 63,32.5 50.5,43.5 54,60 40,51.5 26,60 29.5,43.5 17,32.5 33.5,31"
        fill="#E6A817"
        stroke="#FFFDF9"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Inner() {
  const { activeChild, character, setCharacter } = useApp();
  const [state, setState] = useState<State | null>(null);
  const [msg, setMsg] = useState("");
  // Hover/focus/tap a card to preview the piece ON Rafiq before buying.
  const [preview, setPreview] = useState<Item | null>(null);

  const load = () =>
    fetch("/api/learn/store", { cache: "no-store" })
      .then((r) => r.json())
      .then(setState)
      .catch(() => {});

  useEffect(() => {
    void load();
  }, [activeChild?.id]);

  async function act(action: string, itemId?: string, slot?: string) {
    const res = await fetch("/api/learn/store", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, itemId, slot }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok) {
      setMsg(j?.error || "حصلت مشكلة");
      return;
    }
    setMsg(action === "buy" ? "مبروك! لبّستها لرفيق" : "تم التحديث بنجاح");
    setState(j.state);
    // Floating Rafiq + journey + levels re-dress immediately.
    window.dispatchEvent(new Event(LOOK_CHANGED_EVENT));
  }

  const look = (slot: string) => state?.items.find((i) => i.id === state.equipped[slot]);
  const theme = look("theme");
  const equipped: EquippedLook = { ...(state?.equipped || {}) };
  if (preview) {
    if (preview.id === "outfit-original") delete equipped.outfit;
    else equipped[preview.slot as keyof EquippedLook] = preview.id;
  }

  const originalOutfitItem: Item = {
    id: "outfit-original",
    name: "الزي الأصلي",
    emoji: "",
    price: 0,
    slot: "outfit",
    owned: true,
    equipped: !state?.equipped.outfit,
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-6">
      <section
        className="tactile-card rounded-3xl p-5 sm:p-7 text-center space-y-3.5"
        style={theme?.color ? { borderTop: `8px solid ${theme.color}` } : undefined}
      >
        <div className="w-12 h-12 rounded-2xl bg-[#E6A817]/18 text-[#9A6B16] flex items-center justify-center mx-auto">
          <Store className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">متجر رفيق</h1>

        {/* Extra top room so tall hats (party/crown) are never clipped. */}
        <div className="pt-8 pb-2 flex justify-center">
          <div className="relative px-8 pt-6 pb-2 rounded-3xl bg-[#FAF6EE] border-[1.5px] border-[#E4D9C8]">
            <RafiqAvatar mood="happy" equipped={equipped} showChild bob className="w-32 sm:w-40" />
          </div>
        </div>

        <div className="space-y-2" data-testid="character-picker">
          <div className="flex items-center justify-center gap-1.5 font-extrabold text-sm text-[#1F242B]">
            <UserRound className="w-4 h-4 text-[#146B5E]" aria-hidden="true" />
            <span>اختار شخصية رفيقك</span>
            <NewBadge featureId="girl-character" />
          </div>
          <div className="flex justify-center gap-3">
            {RAFIQ_CHARACTERS.map((c) => {
              const selected = character === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCharacter(c.id)}
                  aria-pressed={selected}
                  className={`rounded-3xl border-2 px-4 py-2.5 font-extrabold min-h-[44px] transition-all cursor-pointer ${
                    selected
                      ? "border-[#146B5E] bg-[#146B5E]/10 ring-4 ring-[#146B5E]/25"
                      : "border-[#E4D9C8] bg-[#FFFDF9] hover:border-[#146B5E]/50"
                  }`}
                >
                  <RafiqAvatar mood="happy" character={c.id} equipped={{}} idle={false} className="w-14 mx-auto" />
                  <span className="flex items-center justify-center gap-1 text-sm mt-1">
                    {c.id === "girl" ? "رفيقة" : "رفيق"}
                    {selected && <Check className="w-4 h-4 text-[#146B5E]" aria-hidden="true" />}
                    {c.id === "girl" && <NewBadge featureId="girl-character" />}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-xs font-bold text-[#5C6370]">اختيارك بيتحفظ ليك وبيظهر في كل الشاشات والأسئلة</p>
        </div>

        <p className="text-xs font-bold text-[#5C6370]">
          {preview
            ? `معاينة: ${preview.name} — ${preview.owned ? "لابسها دلوقتي في الصورة" : "جرّبها على رفيق قبل ما تشتريها"}`
            : "مرّر أو دوس على أي قطعة عشان تشوفها على رفيق قبل الشراء"}
        </p>

        {state && (
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#FFF3D6] border border-[#E6A817]/40 text-xl sm:text-2xl font-extrabold text-[#7A5410]">
              <Coins className="w-6 h-6 text-[#9A6B16]" aria-hidden="true" />
              <span>{state.balance} عملة متجر</span>
            </div>
            <p className="text-xs font-bold text-[#5C6370] inline-flex flex-wrap items-center justify-center gap-1">
              <span>كل 10 XP تكسبهم = عملة واحدة (كسبت {state.minted}، صرفت {state.spent}). الشراء مش بينقّص نجومك ولا XP بتاع تقدمك أبداً</span>
              <Star className="w-3.5 h-3.5 text-[#E6A817] fill-[#E6A817] inline-block" aria-hidden="true" />
            </p>
          </div>
        )}

        {msg && (
          <div role="status" className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#146B5E]/12 text-sm font-extrabold text-[#146B5E]">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>{msg}</span>
          </div>
        )}
      </section>

      {state &&
        ["outfit", "hat", "glasses", "theme"].map((slot) => {
          const SlotIcon = SLOT_META[slot].Icon;
          const itemsForSlot =
            slot === "outfit"
              ? [originalOutfitItem, ...state.items.filter((i) => i.slot === slot)]
              : state.items.filter((i) => i.slot === slot);

          return (
            <section key={slot} className="space-y-3">
              <h2 className="font-extrabold text-lg sm:text-xl text-[#1F242B] flex items-center gap-2">
                <SlotIcon className={`w-5 h-5 shrink-0 ${SLOT_META[slot].cls}`} aria-hidden="true" />
                <span>{SLOT_META[slot].label}</span>
              </h2>

              <div
                className={
                  slot === "outfit"
                    ? "grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3.5"
                    : "grid grid-cols-2 sm:grid-cols-4 gap-3.5"
                }
              >
                {itemsForSlot.map((i) => {
                  const isOriginal = i.id === "outfit-original";
                  const isEquipped = isOriginal ? !state.equipped.outfit : i.equipped;
                  const isPreviewed = preview?.id === i.id;
                  const outfitStage = OUTFIT_STAGE_META[i.id] || OUTFIT_STAGE_META["outfit-original"];
                  const themeHex = THEME_COLORS[i.id] || i.color || "#146B5E";

                  return (
                    <div
                      key={i.id}
                      data-testid={`store-card-${i.id}`}
                      data-equipped={isEquipped ? "true" : "false"}
                      onMouseEnter={() => setPreview(i)}
                      onMouseLeave={() => setPreview(null)}
                      onFocus={() => setPreview(i)}
                      onBlur={() => setPreview(null)}
                      onClick={() => setPreview(i)}
                      className={`tactile-card rounded-3xl p-3.5 flex flex-col justify-between gap-3 text-center transition-all ${
                        isEquipped
                          ? "border-2 border-[#146B5E] ring-4 ring-[#146B5E]/25 bg-[#F1F9F6]"
                          : isPreviewed
                            ? "border-2 border-[#C44A20] ring-4 ring-[#E6A817]/35"
                            : ""
                      }`}
                    >
                      {/* Consistent retro preview stage frame */}
                      <div className="space-y-2.5">
                        <div
                          className={`relative rounded-2xl border-[1.5px] overflow-hidden flex items-end justify-center ${
                            slot === "outfit"
                              ? `h-40 sm:h-44 px-2 pt-3 pb-1 ${outfitStage.tint}`
                              : "h-24 p-3 items-center bg-[#FAF6EE]"
                          } ${isEquipped ? "border-[#146B5E]/45" : "border-[#E4D9C8]"}`}
                        >
                          {/* Obvious equipped pill badge */}
                          {isEquipped && (
                            <span className="absolute top-2 start-2 z-20 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#146B5E] text-[#FFFDF9] text-[11px] font-extrabold shadow-xs">
                              <Check className="w-3 h-3" aria-hidden="true" />
                              <span>لابسها</span>
                            </span>
                          )}

                          {slot === "outfit" ? (
                            <>
                              {/* Wider full-body crop so torso/shirt theme reads immediately */}
                              <div className="relative z-10 flex items-end justify-center w-full h-full">
                                <RafiqAvatar
                                  mood="happy"
                                  character={character}
                                  equipped={isOriginal ? {} : { outfit: i.id }}
                                  idle={false}
                                  className="w-28 sm:w-32"
                                />
                              </div>
                              {/* Theme badge element beside Rafiq (astronaut helmet / football / artist palette / star) */}
                              <div
                                className="absolute bottom-2 end-2 z-20 w-11 h-11 rounded-2xl bg-[#FFFDF9] border-2 border-[#E4D9C8] p-1 shadow-[0_2px_0_0_#E4D9C8]"
                                title={outfitStage.tag}
                              >
                                <OutfitThemeElement outfitId={i.id} />
                              </div>
                            </>
                          ) : slot === "theme" ? (
                            <div className="flex flex-col items-center justify-center gap-1.5">
                              <span
                                className="w-12 h-12 rounded-2xl border-2 border-[#FFFDF9] shadow-[0_3px_0_0_rgba(31,36,43,0.22)] block"
                                style={{ backgroundColor: themeHex }}
                                aria-hidden="true"
                              />
                            </div>
                          ) : (
                            <div className="h-16 w-24 mx-auto flex items-center justify-center">
                              <AccessoryArt itemId={i.id} />
                            </div>
                          )}
                        </div>

                        <div className="space-y-0.5">
                          <div className="font-extrabold text-sm sm:text-base text-[#1F242B] leading-snug">
                            {i.name}
                          </div>
                          {slot === "outfit" && (
                            <div className="text-[11px] font-bold text-[#5C6370]">
                              {outfitStage.tag}
                            </div>
                          )}
                        </div>
                      </div>

                      {isOriginal ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void act("unequip", undefined, "outfit");
                          }}
                          className={`tactile-btn w-full py-2.5 rounded-2xl font-extrabold text-sm min-h-[44px] inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                            isEquipped
                              ? "tactile-btn-teal"
                              : "tactile-btn-soft"
                          }`}
                        >
                          {isEquipped ? (
                            <>
                              <Check className="w-4 h-4" aria-hidden="true" />
                              <span>لابسه الآن</span>
                            </>
                          ) : (
                            <>
                              <Shirt className="w-4 h-4" aria-hidden="true" />
                              <span>البس الأصلي</span>
                            </>
                          )}
                        </button>
                      ) : i.owned ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void act(isEquipped ? "unequip" : "equip", i.id, slot);
                          }}
                          className={`tactile-btn w-full py-2.5 rounded-2xl font-extrabold text-sm min-h-[44px] inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                            isEquipped ? "tactile-btn-teal" : "tactile-btn-soft"
                          }`}
                        >
                          {isEquipped ? (
                            <>
                              <Check className="w-4 h-4" aria-hidden="true" />
                              <span>لابسها (شيلها)</span>
                            </>
                          ) : (
                            <>
                              <Shirt className="w-4 h-4" aria-hidden="true" />
                              <span>لبّسها</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void act("buy", i.id);
                          }}
                          disabled={state.balance < i.price}
                          className="tactile-btn tactile-btn-primary w-full py-2.5 rounded-2xl font-extrabold text-sm min-h-[44px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>اشتري بـ {i.price}</span>
                          <Coins className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Inner />
    </AppShell>
  );
}

"use client";

import React from "react";

type SvgRenderer = () => React.ReactNode;

const SIZE_CLS: Record<"sm" | "md" | "lg" | "xl", string> = {
  sm: "w-12 h-12",
  md: "w-16 h-16",
  lg: "w-24 h-24 sm:w-28 sm:h-28",
  xl: "w-32 h-32 sm:w-40 sm:h-40",
};

const BG_MAP: Record<string, string> = {
  cat: "#FFF1E0",
  dog: "#F5ECE2",
  lion: "#FFF3D6",
  duck: "#E6F4FF",
  fish: "#E0F7FA",
  rabbit: "#FCEEF5",
  turtle: "#E6F6EA",
  elephant: "#EAEFF8",
  monkey: "#FAF0E2",
  cow: "#F3F6FA",
  camel: "#FFF3DF",
  ant: "#FDECEC",
  frog: "#E8F8E8",
  wolf: "#ECEFF5",
  insect: "#FFF5DF",
  nest: "#F7EFE4",
  grapes: "#F4EBFA",
  apple: "#FDE8E8",
  banana: "#FFF8DB",
  orange: "#FFF0DD",
  kiwi: "#ECF8E5",
  egg: "#FFF7EB",
  juice: "#FFF1DF",
  milk: "#EBF4FF",
  honey: "#FFF4D8",
  cake: "#FCEBF2",
  sandwich: "#FFF2DF",
  water: "#E5F5FF",
  ball: "#EEF6EA",
  kite: "#E8F5FF",
  train: "#FDEEE8",
  car: "#E9F2FF",
  bus: "#FFF6D9",
  boat: "#E6F5FF",
  robot: "#EEF2FA",
  toys: "#FFF0EB",
  guitar: "#FFF3E0",
  dress: "#FDEAF1",
  tshirt: "#E8F3FF",
  pants: "#EAF0FA",
  skirt: "#FCEBF4",
  shorts: "#FFF5DB",
  cap: "#EAF2FF",
  shoes: "#FBEBF2",
  socks: "#FFF2E2",
  book: "#EAF4FF",
  pencil: "#FFF5DF",
  pen: "#ECF3FF",
  bag: "#F3ECFA",
  ruler: "#FFF7DC",
  school: "#FFF1E6",
  house: "#FFF3E2",
  bed: "#EDF2FC",
  lamp: "#FFF8DC",
  watch: "#EDF4FF",
  umbrella: "#F3ECFA",
  sun: "#FFF8D9",
  moon: "#EDF1FB",
  star: "#FFF6D9",
  cloud: "#E9F5FF",
  tree: "#E8F7EA",
  flower: "#FCECF3",
  leaf: "#E7F7EA",
  flag: "#FDECEC",
  heart: "#FDE9EC",
  cup: "#EDF5FF",
  boy: "#EAF3FF",
  girl: "#FCECF4",
  happy: "#FFF7DB",
  sad: "#EAEFF8",
  eye: "#EEF6FF",
  ear: "#FFF1E5",
  nose: "#FFF0E6",
  mouth: "#FDEAF0",
  hand: "#FFF2E2",
};

const ALIAS_TO_KEY: Record<string, string> = {
  cat: "cat",
  قطة: "cat",
  dog: "dog",
  كلب: "dog",
  lion: "lion",
  أسد: "lion",
  duck: "duck",
  بطة: "duck",
  fish: "fish",
  سمكة: "fish",
  سمك: "fish",
  rabbit: "rabbit",
  أرنب: "rabbit",
  turtle: "turtle",
  سلحفاة: "turtle",
  elephant: "elephant",
  فيل: "elephant",
  monkey: "monkey",
  قرد: "monkey",
  cow: "cow",
  بقرة: "cow",
  camel: "camel",
  جمل: "camel",
  ant: "ant",
  نملة: "ant",
  frog: "frog",
  ضفدع: "frog",
  wolf: "wolf",
  ذئب: "wolf",
  insect: "insect",
  insects: "insect",
  حشرة: "insect",
  حشرات: "insect",
  nest: "nest",
  عش: "nest",
  grapes: "grapes",
  عنب: "grapes",
  apple: "apple",
  تفاحة: "apple",
  تفاح: "apple",
  banana: "banana",
  موز: "banana",
  orange: "orange",
  برتقالة: "orange",
  kiwi: "kiwi",
  كيوي: "kiwi",
  egg: "egg",
  بيضة: "egg",
  juice: "juice",
  عصير: "juice",
  milk: "milk",
  لبن: "milk",
  honey: "honey",
  عسل: "honey",
  cake: "cake",
  كعكة: "cake",
  sandwich: "sandwich",
  ساندوتش: "sandwich",
  water: "water",
  ماء: "water",
  ball: "ball",
  كرة: "ball",
  kite: "kite",
  طائرةورقية: "kite",
  train: "train",
  قطار: "train",
  car: "car",
  سيارة: "car",
  bus: "bus",
  حافلة: "bus",
  boat: "boat",
  قارب: "boat",
  مركب: "boat",
  robot: "robot",
  toys: "toys",
  guitar: "guitar",
  جيتار: "guitar",
  dress: "dress",
  فستان: "dress",
  tshirt: "tshirt",
  "t-shirt": "tshirt",
  تيشيرت: "tshirt",
  pants: "pants",
  بنطلون: "pants",
  skirt: "skirt",
  جيبة: "skirt",
  shorts: "shorts",
  شورت: "shorts",
  cap: "cap",
  hat: "cap",
  قبعة: "cap",
  shoes: "shoes",
  حذاء: "shoes",
  socks: "socks",
  شراب: "socks",
  book: "book",
  كتاب: "book",
  pencil: "pencil",
  قلمرصاص: "pencil",
  pen: "pen",
  قلم: "pen",
  bag: "bag",
  حقيبة: "bag",
  ruler: "ruler",
  مسطرة: "ruler",
  school: "school",
  مدرسة: "school",
  house: "house",
  home: "house",
  بيت: "house",
  bed: "bed",
  سرير: "bed",
  lamp: "lamp",
  مصباح: "lamp",
  watch: "watch",
  ساعة: "watch",
  umbrella: "umbrella",
  شمسية: "umbrella",
  sun: "sun",
  شمس: "sun",
  moon: "moon",
  قمر: "moon",
  star: "star",
  نجمة: "star",
  cloud: "cloud",
  سحابة: "cloud",
  غيمة: "cloud",
  tree: "tree",
  شجرة: "tree",
  flower: "flower",
  زهرة: "flower",
  وردة: "flower",
  leaf: "leaf",
  ورقةشجر: "leaf",
  flag: "flag",
  علم: "flag",
  heart: "heart",
  قلب: "heart",
  cup: "cup",
  mug: "cup",
  كوب: "cup",
  boy: "boy",
  ولد: "boy",
  girl: "girl",
  بنت: "girl",
  أخت: "girl",
  happy: "happy",
  سعيد: "happy",
  sad: "sad",
  حزين: "sad",
  eye: "eye",
  عين: "eye",
  ear: "ear",
  أذن: "ear",
  nose: "nose",
  أنف: "nose",
  mouth: "mouth",
  فم: "mouth",
  hand: "hand",
  يد: "hand",
};

const EMOJI_TO_KEY: Record<string, string> = {
  "🐱": "cat",
  "🐶": "dog",
  "🦁": "lion",
  "🦆": "duck",
  "🐟": "fish",
  "🐰": "rabbit",
  "🐢": "turtle",
  "🐘": "elephant",
  "🐵": "monkey",
  "🐄": "cow",
  "🐪": "camel",
  "🐜": "ant",
  "🐸": "frog",
  "🐺": "wolf",
  "🐛": "insect",
  "🐞": "insect",
  "🪺": "nest",
  "🍇": "grapes",
  "🍎": "apple",
  "🍌": "banana",
  "🍊": "orange",
  "🥝": "kiwi",
  "🥚": "egg",
  "🧃": "juice",
  "🥛": "milk",
  "🍯": "honey",
  "🍰": "cake",
  "🥪": "sandwich",
  "💧": "water",
  "⚽": "ball",
  "🪁": "kite",
  "🚂": "train",
  "🚗": "car",
  "🚌": "bus",
  "⛵": "boat",
  "🤖": "robot",
  "🧸": "toys",
  "🎸": "guitar",
  "👗": "dress",
  "👕": "tshirt",
  "👖": "pants",
  "🩳": "shorts",
  "👒": "cap",
  "🧢": "cap",
  "👟": "shoes",
  "🧦": "socks",
  "📖": "book",
  "✏️": "pencil",
  "🖊️": "pen",
  "🎒": "bag",
  "📏": "ruler",
  "🏫": "school",
  "🏠": "house",
  "🛏️": "bed",
  "💡": "lamp",
  "⌚": "watch",
  "☂️": "umbrella",
  "☀️": "sun",
  "🌙": "moon",
  "⭐": "star",
  "☁️": "cloud",
  "🌳": "tree",
  "🌸": "flower",
  "🌹": "flower",
  "🍃": "leaf",
  "🚩": "flag",
  "❤️": "heart",
  "🥤": "cup",
  "👦": "boy",
  "👧": "girl",
  "😊": "happy",
  "😢": "sad",
  "👁️": "eye",
  "👂": "ear",
  "👃": "nose",
  "👄": "mouth",
  "✋": "hand",
};

const SVG_ITEMS: Record<string, SvgRenderer> = {
  cat: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="30,48 36,20 54,36" fill="#FFAB5E" />
      <polygon points="90,48 84,20 66,36" fill="#FFAB5E" />
      <polygon points="35,44 39,27 49,37" fill="#FF8FA3" stroke="none" />
      <polygon points="85,44 81,27 71,37" fill="#FF8FA3" stroke="none" />
      <ellipse cx="60" cy="64" rx="33" ry="29" fill="#FFBA7A" />
      <ellipse cx="60" cy="73" rx="18" ry="13" fill="#FFF4E6" stroke="none" />
      <circle cx="47" cy="58" r="4.5" fill="#1F242B" stroke="none" />
      <circle cx="73" cy="58" r="4.5" fill="#1F242B" stroke="none" />
      <circle cx="45.5" cy="56.5" r="1.5" fill="#FFFFFF" stroke="none" />
      <circle cx="71.5" cy="56.5" r="1.5" fill="#FFFFFF" stroke="none" />
      <polygon points="60,68 55,63 65,63" fill="#FF6B8B" />
      <path d="M52,74 Q60,80 68,74" fill="none" />
      <path d="M22,62 L37,65 M22,70 L37,70 M98,62 L83,65 M98,70 L83,70" fill="none" strokeWidth="2.4" />
    </g>
  ),
  dog: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="29" cy="58" rx="11" ry="22" transform="rotate(14 29 58)" fill="#9E6234" />
      <ellipse cx="91" cy="58" rx="11" ry="22" transform="rotate(-14 91 58)" fill="#9E6234" />
      <ellipse cx="60" cy="61" rx="31" ry="29" fill="#E3AA70" />
      <ellipse cx="60" cy="71" rx="17" ry="14" fill="#FFF3E0" stroke="none" />
      <circle cx="47" cy="54" r="4.5" fill="#1F242B" stroke="none" />
      <circle cx="73" cy="54" r="4.5" fill="#1F242B" stroke="none" />
      <ellipse cx="60" cy="65" rx="7" ry="5" fill="#2E2522" />
      <path d="M53,75 Q60,83 67,75" fill="none" />
      <ellipse cx="60" cy="80" rx="5" ry="6" fill="#FF6B8B" />
    </g>
  ),
  lion: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <circle cx="60" cy="60" r="39" fill="#D97426" strokeDasharray="10 4" />
      <circle cx="35" cy="34" r="9" fill="#F9B44C" />
      <circle cx="85" cy="34" r="9" fill="#F9B44C" />
      <circle cx="60" cy="62" r="27" fill="#FFD175" />
      <circle cx="49" cy="57" r="4" fill="#1F242B" stroke="none" />
      <circle cx="71" cy="57" r="4" fill="#1F242B" stroke="none" />
      <polygon points="60,67 54,61 66,61" fill="#8D4925" />
      <path d="M52,74 Q60,79 68,74" fill="none" />
    </g>
  ),
  duck: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="63" cy="74" rx="28" ry="20" fill="#FFE047" />
      <circle cx="48" cy="44" r="18" fill="#FFE047" />
      <path d="M23,46 Q33,40 38,49 Q31,55 23,46 Z" fill="#FF8A00" />
      <circle cx="44" cy="40" r="3.6" fill="#1F242B" stroke="none" />
      <path d="M56,70 Q74,64 80,76 Q66,85 54,78 Z" fill="#F5C400" />
    </g>
  ),
  fish: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <polygon points="82,60 103,40 103,80" fill="#FF8A00" />
      <ellipse cx="53" cy="60" rx="33" ry="23" fill="#2EB5E5" />
      <path d="M46,37 Q56,22 68,38" fill="#FF8A00" />
      <circle cx="36" cy="54" r="4.5" fill="#1F242B" stroke="none" />
      <circle cx="34.5" cy="52.5" r="1.5" fill="#FFFFFF" stroke="none" />
      <path d="M56,48 Q64,60 56,72" fill="none" stroke="#FFFDF9" strokeWidth="3" />
    </g>
  ),
  rabbit: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="45" cy="30" rx="8.5" ry="22" fill="#FFFFFF" />
      <ellipse cx="75" cy="30" rx="8.5" ry="22" fill="#FFFFFF" />
      <ellipse cx="45" cy="31" rx="4" ry="14" fill="#FFA8C5" stroke="none" />
      <ellipse cx="75" cy="31" rx="4" ry="14" fill="#FFA8C5" stroke="none" />
      <ellipse cx="60" cy="70" rx="28" ry="24" fill="#FFFFFF" />
      <circle cx="48" cy="65" r="4" fill="#1F242B" stroke="none" />
      <circle cx="72" cy="65" r="4" fill="#1F242B" stroke="none" />
      <polygon points="60,74 55,69 65,69" fill="#FF6B9D" />
      <path d="M53,80 Q60,85 67,80" fill="none" />
    </g>
  ),
  turtle: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="38" cy="83" rx="7" ry="10" fill="#6BCB77" />
      <ellipse cx="76" cy="83" rx="7" ry="10" fill="#6BCB77" />
      <circle cx="91" cy="57" r="13" fill="#6BCB77" />
      <circle cx="95" cy="54" r="3" fill="#1F242B" stroke="none" />
      <path d="M22,74 Q24,34 57,34 Q88,34 86,74 Z" fill="#2EAD4B" />
      <polygon points="57,40 44,54 49,68 65,68 70,54" fill="#9EE493" />
      <path d="M20,74 L88,74" strokeWidth="4" />
    </g>
  ),
  elephant: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="26" cy="58" rx="14" ry="22" fill="#89A7C2" />
      <ellipse cx="94" cy="58" rx="14" ry="22" fill="#89A7C2" />
      <ellipse cx="26" cy="58" rx="8" ry="14" fill="#F6B2C6" stroke="none" />
      <ellipse cx="94" cy="58" rx="8" ry="14" fill="#F6B2C6" stroke="none" />
      <circle cx="60" cy="58" r="27" fill="#A5BED4" />
      <path d="M55,64 Q55,89 72,88 Q76,88 74,81 Q64,82 65,64" fill="#A5BED4" />
      <circle cx="48" cy="52" r="4" fill="#1F242B" stroke="none" />
      <circle cx="72" cy="52" r="4" fill="#1F242B" stroke="none" />
    </g>
  ),
  monkey: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <circle cx="25" cy="56" r="11" fill="#A46133" />
      <circle cx="95" cy="56" r="11" fill="#A46133" />
      <circle cx="60" cy="60" r="30" fill="#8D4F25" />
      <ellipse cx="60" cy="67" rx="22" ry="18" fill="#F8D7B0" stroke="none" />
      <circle cx="49" cy="54" r="4" fill="#1F242B" stroke="none" />
      <circle cx="71" cy="54" r="4" fill="#1F242B" stroke="none" />
      <path d="M49,73 Q60,82 71,73" fill="none" />
    </g>
  ),
  cow: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M36,34 Q28,22 36,20" fill="#FFD166" />
      <path d="M84,34 Q92,22 84,20" fill="#FFD166" />
      <ellipse cx="60" cy="58" rx="30" ry="28" fill="#FFFFFF" />
      <circle cx="43" cy="48" r="8" fill="#373F47" stroke="none" />
      <ellipse cx="60" cy="72" rx="22" ry="14" fill="#FFB3C6" />
      <circle cx="48" cy="50" r="3.8" fill="#1F242B" stroke="none" />
      <circle cx="72" cy="50" r="3.8" fill="#1F242B" stroke="none" />
      <circle cx="52" cy="71" r="2.5" fill="#8C3B53" stroke="none" />
      <circle cx="68" cy="71" r="2.5" fill="#8C3B53" stroke="none" />
    </g>
  ),
  camel: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M32,88 L32,68 Q32,46 46,46 Q55,30 67,46 Q78,52 84,40 Q88,30 96,34 Q98,42 90,46 Q84,60 78,66 L78,88 M44,68 L44,88 M66,68 L66,88" fill="#E6A552" />
      <circle cx="92" cy="36" r="2.2" fill="#1F242B" stroke="none" />
    </g>
  ),
  ant: () => (
    <g stroke="#1F242B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M40,56 L22,42 M40,64 L22,68 M60,64 L44,82 M60,64 L76,82 M78,56 L96,42 M78,64 L96,68" fill="none" />
      <ellipse cx="40" cy="60" rx="13" ry="11" fill="#D93838" />
      <ellipse cx="60" cy="58" rx="10" ry="9" fill="#B82525" />
      <circle cx="78" cy="54" r="11" fill="#D93838" />
      <circle cx="81" cy="52" r="2.5" fill="#1F242B" stroke="none" />
    </g>
  ),
  frog: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <circle cx="42" cy="39" r="11" fill="#46C95E" />
      <circle cx="78" cy="39" r="11" fill="#46C95E" />
      <circle cx="42" cy="39" r="6" fill="#FFFFFF" stroke="none" />
      <circle cx="78" cy="39" r="6" fill="#FFFFFF" stroke="none" />
      <circle cx="42" cy="39" r="3" fill="#1F242B" stroke="none" />
      <circle cx="78" cy="39" r="3" fill="#1F242B" stroke="none" />
      <ellipse cx="60" cy="65" rx="34" ry="23" fill="#46C95E" />
      <ellipse cx="60" cy="73" rx="22" ry="12" fill="#C7F5C7" stroke="none" />
      <path d="M43,65 Q60,77 77,65" fill="none" />
    </g>
  ),
  wolf: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <polygon points="32,48 34,20 52,36" fill="#7D8CA3" />
      <polygon points="88,48 86,20 68,36" fill="#7D8CA3" />
      <ellipse cx="60" cy="63" rx="30" ry="27" fill="#8F9EB3" />
      <ellipse cx="60" cy="73" rx="16" ry="13" fill="#F0F4F8" stroke="none" />
      <circle cx="48" cy="56" r="4" fill="#1F242B" stroke="none" />
      <circle cx="72" cy="56" r="4" fill="#1F242B" stroke="none" />
      <polygon points="60,72 54,65 66,65" fill="#1F242B" />
    </g>
  ),
  insect: () => (
    <g stroke="#1F242B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="60" cy="64" r="24" fill="#E53935" />
      <circle cx="60" cy="39" r="12" fill="#1F242B" />
      <path d="M60,42 L60,88" fill="none" />
      <circle cx="49" cy="58" r="4" fill="#1F242B" stroke="none" />
      <circle cx="71" cy="58" r="4" fill="#1F242B" stroke="none" />
      <circle cx="51" cy="73" r="3.5" fill="#1F242B" stroke="none" />
      <circle cx="69" cy="73" r="3.5" fill="#1F242B" stroke="none" />
      <path d="M52,30 L45,21 M68,30 L75,21" fill="none" />
    </g>
  ),
  nest: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <ellipse cx="49" cy="54" rx="11" ry="14" fill="#FFFDF5" />
      <ellipse cx="70" cy="54" rx="11" ry="14" fill="#FDEBD0" />
      <path d="M22,60 Q60,74 98,60 Q94,90 60,90 Q26,90 22,60 Z" fill="#A66B38" />
      <path d="M30,71 Q60,81 90,71" fill="none" stroke="#6E421B" />
    </g>
  ),
  grapes: () => (
    <g stroke="#1F242B" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M60,20 L60,34" fill="none" stroke="#6E421B" strokeWidth="4" />
      <ellipse cx="73" cy="27" rx="12" ry="7" transform="rotate(-18 73 27)" fill="#2EAD4B" />
      <circle cx="47" cy="46" r="11.5" fill="#8E24AA" />
      <circle cx="62" cy="45" r="11.5" fill="#9C27B0" />
      <circle cx="75" cy="47" r="11.5" fill="#7B1FA2" />
      <circle cx="52" cy="63" r="11.5" fill="#9C27B0" />
      <circle cx="68" cy="63" r="11.5" fill="#8E24AA" />
      <circle cx="60" cy="80" r="11.5" fill="#7B1FA2" />
      <circle cx="44" cy="42" r="3" fill="#E1BEE7" stroke="none" />
      <circle cx="64" cy="59" r="3" fill="#E1BEE7" stroke="none" />
    </g>
  ),
  apple: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M60,22 Q63,31 60,38" fill="none" stroke="#6E421B" strokeWidth="4" />
      <ellipse cx="73" cy="27" rx="12" ry="6" transform="rotate(-20 73 27)" fill="#2EAD4B" />
      <path d="M60,37 C43,29 25,42 28,65 C30,86 45,95 60,90 C75,95 90,86 92,65 C95,42 77,29 60,37 Z" fill="#E53935" />
      <ellipse cx="42" cy="54" rx="5" ry="10" transform="rotate(-18 42 54)" fill="#FF8A80" stroke="none" />
    </g>
  ),
  banana: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M30,82 Q66,92 89,40 Q94,30 85,26 Q73,62 28,73 Q22,76 30,82 Z" fill="#FFD600" />
      <path d="M84,26 L89,22" stroke="#6E421B" strokeWidth="4" />
    </g>
  ),
  orange: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <circle cx="60" cy="63" r="30" fill="#FF8A00" />
      <ellipse cx="72" cy="30" rx="12" ry="6" transform="rotate(-15 72 30)" fill="#2EAD4B" />
      <circle cx="47" cy="52" r="2.2" fill="#FFF3E0" stroke="none" />
      <circle cx="53" cy="46" r="2.2" fill="#FFF3E0" stroke="none" />
      <circle cx="43" cy="61" r="2.2" fill="#FFF3E0" stroke="none" />
    </g>
  ),
  kiwi: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <circle cx="60" cy="60" r="32" fill="#8D5524" />
      <circle cx="60" cy="60" r="26" fill="#7ED321" stroke="none" />
      <circle cx="60" cy="60" r="10" fill="#E8F8C8" stroke="none" />
      <circle cx="48" cy="52" r="2" fill="#1F242B" stroke="none" />
      <circle cx="72" cy="52" r="2" fill="#1F242B" stroke="none" />
      <circle cx="48" cy="69" r="2" fill="#1F242B" stroke="none" />
      <circle cx="72" cy="69" r="2" fill="#1F242B" stroke="none" />
    </g>
  ),
  egg: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M60,22 C41,22 30,52 30,71 C30,86 43,96 60,96 C77,96 90,86 90,71 C90,52 79,22 60,22 Z" fill="#FFF6E5" />
      <ellipse cx="47" cy="48" rx="5" ry="11" transform="rotate(14 47 48)" fill="#FFFFFF" stroke="none" />
    </g>
  ),
  juice: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M68,36 L78,16 L88,18" fill="none" stroke="#E53935" strokeWidth="5" />
      <rect x="37" y="34" width="46" height="60" rx="8" fill="#FF9800" />
      <circle cx="60" cy="64" r="14" fill="#FFD600" />
      <path d="M37,48 L83,48" fill="none" />
    </g>
  ),
  milk: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M40,42 L45,25 L75,25 L80,42 L80,92 L40,92 Z" fill="#FFFFFF" />
      <rect x="40" y="54" width="40" height="22" fill="#1E88E5" />
      <rect x="46" y="19" width="28" height="8" rx="3" fill="#1E88E5" />
    </g>
  ),
  honey: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M37,42 Q32,42 32,64 Q32,92 60,92 Q88,92 88,64 Q88,42 83,42 Z" fill="#FFB300" />
      <rect x="41" y="28" width="38" height="14" rx="5" fill="#8D5524" />
      <path d="M42,42 Q50,55 58,42 Q66,57 76,42" fill="#FFD600" />
    </g>
  ),
  cake: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <rect x="28" y="54" width="64" height="36" rx="8" fill="#F8BBD0" />
      <path d="M28,62 Q40,70 50,62 Q60,70 70,62 Q80,70 92,62 L92,54 L28,54 Z" fill="#FFFFFF" />
      <rect x="57" y="32" width="6" height="22" fill="#1E88E5" />
      <path d="M60,18 Q66,26 60,31 Q54,26 60,18 Z" fill="#FF8A00" />
    </g>
  ),
  sandwich: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <polygon points="22,74 62,32 98,74" fill="#F7C97E" />
      <path d="M24,74 L96,74 L96,84 L24,84 Z" fill="#E53935" />
      <path d="M24,78 Q36,87 48,78 Q60,87 72,78 Q84,87 96,78" fill="#2EAD4B" />
    </g>
  ),
  water: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M60,20 C42,46 31,61 31,74 C31,89 44,98 60,98 C76,98 89,89 89,74 C89,61 78,46 60,20 Z" fill="#29B6F6" />
      <path d="M46,66 Q45,82 54,87" fill="none" stroke="#E1F5FE" strokeWidth="4" strokeLinecap="round" />
    </g>
  ),
  ball: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <circle cx="60" cy="60" r="34" fill="#FFFFFF" />
      <polygon points="60,44 74,54 69,70 51,70 46,54" fill="#1F242B" />
      <path d="M60,44 L60,26 M74,54 L92,48 M69,70 L81,87 M51,70 L39,87 M46,54 L28,48" fill="none" />
    </g>
  ),
  kite: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <polygon points="60,18 90,48 60,82 30,48" fill="#FF8A00" />
      <polygon points="60,18 90,48 60,48" fill="#FFD600" />
      <polygon points="60,48 60,82 30,48" fill="#1E88E5" />
      <path d="M60,82 Q66,94 56,102" fill="none" />
    </g>
  ),
  train: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <rect x="64" y="25" width="12" height="18" fill="#5C6370" />
      <rect x="24" y="34" width="32" height="40" rx="5" fill="#1E88E5" />
      <rect x="30" y="42" width="18" height="14" rx="2" fill="#FFF8DC" />
      <rect x="54" y="43" width="38" height="31" rx="6" fill="#E53935" />
      <circle cx="38" cy="80" r="10" fill="#FFD600" />
      <circle cx="62" cy="80" r="10" fill="#FFD600" />
      <circle cx="84" cy="80" r="10" fill="#FFD600" />
    </g>
  ),
  car: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M32,54 L44,34 L76,34 L88,54 Z" fill="#81D4FA" />
      <rect x="20" y="52" width="80" height="24" rx="8" fill="#E53935" />
      <circle cx="38" cy="79" r="10" fill="#373F47" />
      <circle cx="82" cy="79" r="10" fill="#373F47" />
      <circle cx="38" cy="79" r="4" fill="#FFFFFF" stroke="none" />
      <circle cx="82" cy="79" r="4" fill="#FFFFFF" stroke="none" />
    </g>
  ),
  bus: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <rect x="20" y="34" width="80" height="44" rx="10" fill="#FFD600" />
      <rect x="28" y="42" width="18" height="14" rx="3" fill="#E1F5FE" />
      <rect x="51" y="42" width="18" height="14" rx="3" fill="#E1F5FE" />
      <rect x="74" y="42" width="18" height="14" rx="3" fill="#E1F5FE" />
      <circle cx="38" cy="81" r="9.5" fill="#1F242B" />
      <circle cx="82" cy="81" r="9.5" fill="#1F242B" />
    </g>
  ),
  boat: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M58,20 L58,64" fill="none" strokeWidth="4" />
      <polygon points="58,22 88,56 58,56" fill="#E53935" />
      <polygon points="55,28 32,56 55,56" fill="#FFD600" />
      <path d="M22,64 L98,64 L85,84 L35,84 Z" fill="#8D5524" />
      <path d="M18,90 Q35,84 52,90 Q70,96 102,88" fill="none" stroke="#1E88E5" strokeWidth="4" />
    </g>
  ),
  robot: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <line x1="60" y1="20" x2="60" y2="32" />
      <circle cx="60" cy="18" r="4.5" fill="#E53935" />
      <rect x="34" y="32" width="52" height="34" rx="9" fill="#90A4AE" />
      <circle cx="48" cy="47" r="5" fill="#FFD600" />
      <circle cx="72" cy="47" r="5" fill="#FFD600" />
      <rect x="46" y="57" width="28" height="4" rx="2" fill="#FFFFFF" />
      <rect x="38" y="68" width="44" height="26" rx="6" fill="#607D8B" />
    </g>
  ),
  toys: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <rect x="26" y="56" width="28" height="28" rx="4" fill="#1E88E5" />
      <rect x="64" y="56" width="28" height="28" rx="4" fill="#E53935" />
      <rect x="45" y="28" width="28" height="28" rx="4" fill="#FFD600" />
      <circle cx="40" cy="70" r="6" fill="#FFFFFF" />
      <circle cx="78" cy="70" r="6" fill="#FFFFFF" />
      <polygon points="59,34 66,48 52,48" fill="#2EAD4B" />
    </g>
  ),
  guitar: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M74,26 L88,16 L96,24 L82,36 L58,60" fill="#8D5524" />
      <ellipse cx="47" cy="72" rx="22" ry="20" transform="rotate(-35 47 72)" fill="#FF8A00" />
      <circle cx="51" cy="68" r="7" fill="#4E2A1E" />
    </g>
  ),
  dress: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M44,24 L52,32 Q60,36 68,32 L76,24 L82,32 L74,48 L92,88 Q60,96 28,88 L46,48 L38,32 Z" fill="#F06292" />
      <path d="M46,48 L74,48" stroke="#FFD600" strokeWidth="4" />
    </g>
  ),
  tshirt: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M38,26 Q60,37 82,26 L98,42 L86,54 L78,48 L78,90 L42,90 L42,48 L34,54 L22,42 Z" fill="#1E88E5" />
    </g>
  ),
  pants: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M36,24 L84,24 L88,92 L65,92 L60,52 L55,92 L32,92 Z" fill="#2457A7" />
      <line x1="36" y1="34" x2="84" y2="34" stroke="#FFD600" />
    </g>
  ),
  skirt: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <rect x="40" y="28" width="40" height="10" rx="3" fill="#8E24AA" />
      <polygon points="40,38 80,38 94,88 26,88" fill="#F06292" />
    </g>
  ),
  shorts: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M32,32 L88,32 L92,78 L66,78 L60,56 L54,78 L28,78 Z" fill="#FFD600" />
    </g>
  ),
  cap: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M26,64 Q28,30 60,30 Q90,30 90,64 Z" fill="#E53935" />
      <path d="M26,64 Q65,60 100,70 Q76,76 26,68 Z" fill="#1E88E5" />
      <circle cx="59" cy="28" r="4" fill="#FFD600" />
    </g>
  ),
  shoes: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M26,52 L44,44 L66,64 L92,68 Q98,70 96,80 L24,80 Z" fill="#E53935" />
      <rect x="24" y="74" width="72" height="8" rx="3" fill="#FFFFFF" />
    </g>
  ),
  socks: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M40,24 L66,24 L66,64 L84,74 Q90,82 82,90 L52,82 Q40,76 40,62 Z" fill="#FF8A00" />
      <rect x="40" y="30" width="26" height="8" fill="#FFFFFF" />
    </g>
  ),
  book: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M22,30 Q42,24 60,34 Q78,24 98,30 L98,84 Q78,78 60,88 Q42,78 22,84 Z" fill="#FFFDF9" />
      <line x1="60" y1="34" x2="60" y2="88" />
      <rect x="20" y="84" width="80" height="8" rx="3" fill="#1E88E5" />
    </g>
  ),
  pencil: () => (
    <g stroke="#1F242B" strokeWidth="3" strokeLinejoin="round">
      <g transform="rotate(-35 60 60)">
        <rect x="48" y="24" width="24" height="58" fill="#FFD600" />
        <rect x="48" y="20" width="24" height="10" rx="3" fill="#F06292" />
        <polygon points="48,82 72,82 60,102" fill="#F5D7B0" />
        <polygon points="56,95 64,95 60,102" fill="#1F242B" />
      </g>
    </g>
  ),
  pen: () => (
    <g stroke="#1F242B" strokeWidth="3" strokeLinejoin="round">
      <g transform="rotate(35 60 60)">
        <rect x="50" y="22" width="20" height="58" rx="4" fill="#1E88E5" />
        <polygon points="50,80 70,80 60,98" fill="#CFD8DC" />
        <circle cx="60" cy="96" r="2.5" fill="#1F242B" stroke="none" />
      </g>
    </g>
  ),
  bag: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M46,32 Q60,18 74,32" fill="none" strokeWidth="4" />
      <rect x="30" y="34" width="60" height="58" rx="14" fill="#8E24AA" />
      <rect x="40" y="56" width="40" height="24" rx="8" fill="#FFD600" />
    </g>
  ),
  ruler: () => (
    <g stroke="#1F242B" strokeWidth="3" strokeLinejoin="round">
      <g transform="rotate(-25 60 60)">
        <rect x="18" y="46" width="84" height="28" rx="4" fill="#FFD600" />
        <path d="M30,46 L30,56 M42,46 L42,53 M54,46 L54,56 M66,46 L66,53 M78,46 L78,56 M90,46 L90,53" />
      </g>
    </g>
  ),
  school: () => (
    <g stroke="#1F242B" strokeWidth="3" strokeLinejoin="round">
      <rect x="24" y="48" width="72" height="44" rx="4" fill="#FFF3E0" />
      <polygon points="18,48 60,24 102,48" fill="#E53935" />
      <rect x="50" y="64" width="20" height="28" fill="#8D5524" />
      <circle cx="60" cy="39" r="6" fill="#FFFFFF" />
    </g>
  ),
  house: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <rect x="28" y="52" width="64" height="40" fill="#FFF8E1" />
      <polygon points="20,54 60,22 100,54" fill="#E53935" />
      <rect x="50" y="64" width="20" height="28" fill="#8D5524" />
      <rect x="34" y="60" width="12" height="12" fill="#81D4FA" />
    </g>
  ),
  bed: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <rect x="20" y="52" width="80" height="24" rx="4" fill="#1E88E5" />
      <rect x="20" y="36" width="12" height="48" rx="3" fill="#8D5524" />
      <rect x="88" y="48" width="12" height="36" rx="3" fill="#8D5524" />
      <rect x="34" y="46" width="18" height="10" rx="4" fill="#FFFFFF" />
    </g>
  ),
  lamp: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <circle cx="60" cy="46" r="22" fill="#FFD600" />
      <rect x="49" y="66" width="22" height="14" rx="3" fill="#90A4AE" />
      <rect x="52" y="80" width="16" height="8" rx="3" fill="#5C6370" />
    </g>
  ),
  watch: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <rect x="48" y="18" width="24" height="84" rx="6" fill="#1E88E5" />
      <circle cx="60" cy="60" r="22" fill="#FFFFFF" />
      <path d="M60,46 L60,60 L70,64" fill="none" />
    </g>
  ),
  umbrella: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M22,56 Q60,16 98,56 Z" fill="#8E24AA" />
      <path d="M60,56 L60,84 Q60,94 70,92" fill="none" strokeWidth="4" />
    </g>
  ),
  sun: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinecap="round">
      <circle cx="60" cy="60" r="24" fill="#FFD600" />
      <path d="M60,18 L60,28 M60,92 L60,102 M18,60 L28,60 M92,60 L102,60 M30,30 L38,38 M82,82 L90,90 M90,30 L82,38 M38,82 L30,90" stroke="#FF8A00" strokeWidth="4" />
    </g>
  ),
  moon: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M74,24 A34,34 0 1,0 86,82 A26,26 0 1,1 74,24 Z" fill="#FFD600" />
    </g>
  ),
  star: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <polygon points="60,18 71,44 98,46 77,64 84,92 60,76 36,92 43,64 22,46 49,44" fill="#FFD600" />
    </g>
  ),
  cloud: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M34,78 Q20,78 20,63 Q20,50 33,48 Q38,32 56,32 Q74,32 79,48 Q96,49 96,64 Q96,78 82,78 Z" fill="#FFFFFF" />
    </g>
  ),
  tree: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <rect x="52" y="64" width="16" height="30" rx="3" fill="#8D5524" />
      <circle cx="60" cy="46" r="24" fill="#2EAD4B" />
      <circle cx="42" cy="54" r="16" fill="#2EAD4B" />
      <circle cx="78" cy="54" r="16" fill="#2EAD4B" />
    </g>
  ),
  flower: () => (
    <g stroke="#1F242B" strokeWidth="3" strokeLinejoin="round">
      <circle cx="60" cy="33" r="13" fill="#F06292" />
      <circle cx="85" cy="52" r="13" fill="#F06292" />
      <circle cx="75" cy="80" r="13" fill="#F06292" />
      <circle cx="45" cy="80" r="13" fill="#F06292" />
      <circle cx="35" cy="52" r="13" fill="#F06292" />
      <circle cx="60" cy="60" r="14" fill="#FFD600" />
    </g>
  ),
  leaf: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M28,82 Q30,30 88,26 Q86,84 28,82 Z" fill="#2EAD4B" />
      <path d="M24,86 L74,40" fill="none" />
    </g>
  ),
  flag: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <line x1="34" y1="20" x2="34" y2="96" strokeWidth="4" />
      <polygon points="36,24 92,38 36,56" fill="#E53935" />
    </g>
  ),
  heart: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M60,92 C28,70 20,52 20,38 A20,20 0 0,1 60,34 A20,20 0 0,1 100,38 C100,52 92,70 60,92 Z" fill="#E53935" />
    </g>
  ),
  cup: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M80,48 Q94,48 94,62 Q94,76 78,76" fill="none" strokeWidth="4" />
      <rect x="34" y="38" width="46" height="52" rx="10" fill="#1E88E5" />
      <ellipse cx="57" cy="40" rx="22" ry="5" fill="#FFFDF9" />
    </g>
  ),
  boy: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <circle cx="60" cy="58" r="28" fill="#FFD8B8" />
      <path d="M32,54 Q34,26 60,26 Q86,26 88,54 Q74,42 60,44 Q44,42 32,54 Z" fill="#3B2F2F" />
      <circle cx="49" cy="60" r="3.8" fill="#1F242B" stroke="none" />
      <circle cx="71" cy="60" r="3.8" fill="#1F242B" stroke="none" />
      <path d="M50,72 Q60,80 70,72" fill="none" />
    </g>
  ),
  girl: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
      <circle cx="28" cy="56" r="11" fill="#4A2C2A" />
      <circle cx="92" cy="56" r="11" fill="#4A2C2A" />
      <circle cx="60" cy="60" r="27" fill="#FFD8B8" />
      <path d="M34,54 Q40,28 60,28 Q80,28 86,54 Q70,40 60,44 Q50,40 34,54 Z" fill="#4A2C2A" />
      <circle cx="49" cy="62" r="3.8" fill="#1F242B" stroke="none" />
      <circle cx="71" cy="62" r="3.8" fill="#1F242B" stroke="none" />
      <path d="M50,74 Q60,81 70,74" fill="none" />
    </g>
  ),
  happy: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinecap="round">
      <circle cx="60" cy="60" r="34" fill="#FFD600" />
      <circle cx="47" cy="52" r="4" fill="#1F242B" stroke="none" />
      <circle cx="73" cy="52" r="4" fill="#1F242B" stroke="none" />
      <path d="M44,68 Q60,84 76,68" fill="none" />
    </g>
  ),
  sad: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinecap="round">
      <circle cx="60" cy="60" r="34" fill="#90CAF9" />
      <circle cx="47" cy="52" r="4" fill="#1F242B" stroke="none" />
      <circle cx="73" cy="52" r="4" fill="#1F242B" stroke="none" />
      <path d="M46,76 Q60,64 74,76" fill="none" />
    </g>
  ),
  eye: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M18,60 Q60,26 102,60 Q60,94 18,60 Z" fill="#FFFFFF" />
      <circle cx="60" cy="60" r="16" fill="#1E88E5" />
      <circle cx="60" cy="60" r="8" fill="#1F242B" />
      <circle cx="55" cy="54" r="3.5" fill="#FFFFFF" stroke="none" />
    </g>
  ),
  ear: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M44,36 Q66,18 80,38 Q90,58 72,82 Q60,96 46,84 Q42,76 52,72 Q66,64 60,48 Q54,42 46,50" fill="#F8C6A0" />
    </g>
  ),
  nose: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M56,28 L66,68 Q74,80 60,84 Q46,80 50,70" fill="#F8C6A0" />
    </g>
  ),
  mouth: () => (
    <g stroke="#1F242B" strokeWidth="3.2" strokeLinejoin="round">
      <path d="M24,60 Q45,38 60,48 Q75,38 96,60 Q60,92 24,60 Z" fill="#E53935" />
      <path d="M36,60 Q60,72 84,60" fill="#FFFFFF" />
    </g>
  ),
  hand: () => (
    <g stroke="#1F242B" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
      <path d="M38,60 L38,34 A4,4 0 0,1 46,34 L46,52 L48,24 A4,4 0 0,1 56,24 L56,50 L60,22 A4,4 0 0,1 68,22 L68,50 L72,28 A4,4 0 0,1 80,28 L80,62 Q86,58 90,62 Q92,68 78,84 Q66,94 50,92 Q36,88 38,60 Z" fill="#F8C6A0" />
    </g>
  ),
};

export function resolveIllustrationKey(input: {
  picture?: string;
  word?: string;
  label?: string;
  emoji?: string;
}): string | null {
  if (input.picture && SVG_ITEMS[input.picture]) return input.picture;
  for (const raw of [input.word, input.label]) {
    if (!raw) continue;
    const norm = raw
      .trim()
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\s]/g, "");
    if (ALIAS_TO_KEY[norm] && SVG_ITEMS[ALIAS_TO_KEY[norm]]) {
      return ALIAS_TO_KEY[norm];
    }
  }
  if (input.emoji && EMOJI_TO_KEY[input.emoji] && SVG_ITEMS[EMOJI_TO_KEY[input.emoji]]) {
    return EMOJI_TO_KEY[input.emoji];
  }
  return null;
}

export function KgIllustration({
  picture,
  word,
  label,
  emoji,
  size = "lg",
}: {
  picture?: string;
  word?: string;
  label?: string;
  emoji?: string;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const key = resolveIllustrationKey({ picture, word, label, emoji });
  const cls = SIZE_CLS[size];

  if (key && SVG_ITEMS[key]) {
    const bg = BG_MAP[key] || "#FAF6EE";
    return (
      <svg
        viewBox="0 0 120 120"
        className={`${cls} shrink-0 drop-shadow-sm select-none`}
        aria-hidden="true"
      >
        <circle cx="60" cy="60" r="54" fill={bg} stroke="#E4D9C8" strokeWidth="3" />
        {SVG_ITEMS[key]()}
      </svg>
    );
  }

  const fontSize =
    size === "xl" ? "text-7xl" : size === "lg" ? "text-5xl" : size === "md" ? "text-4xl" : "text-3xl";

  return (
    <span
      className={`${cls} rounded-full bg-[#FAF6EE] border-2 border-[#E4D9C8] inline-flex items-center justify-center leading-none shrink-0 select-none ${fontSize}`}
      aria-hidden="true"
    >
      {emoji || "🖼️"}
    </span>
  );
}

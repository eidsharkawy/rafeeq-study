import thinkingFace from "../../../assets/رفيق بيفكر.png";
import happyFace from "../../../assets/رفيق فرحان بالإجابة الصح.png";
import sadFace from "../../../assets/رفيق حزين بالإجابة الغلط.png";

export type RafiqMood = "thinking" | "happy" | "sad";

const FACES: Record<RafiqMood, typeof thinkingFace> = {
  thinking: thinkingFace,
  happy: happyFace,
  sad: sadFace,
};

/**
 * Rafiq's face next to a question: thinking while answering,
 * happy on a correct answer, sad on a wrong one.
 * Same images and size as ChoiceQuestion / SubjectQuizGame.
 */
export function RafiqFace({ mood, className }: { mood: RafiqMood; className?: string }) {
  const face = FACES[mood];
  return <img src={face.src} alt="" className={className ?? "w-20 shrink-0 sm:w-24"} />;
}

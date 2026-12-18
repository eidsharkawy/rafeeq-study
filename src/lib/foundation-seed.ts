import type { DatabaseSync } from "node:sqlite";
import { FOUNDATION_LIBRARY_ID } from "./grades";
import {
  FOUNDATION_ENGLISH_SUBJECT_ID,
  FOUNDATION_MATH_SUBJECT_ID,
  FOUNDATION_ROOT_ID,
} from "./foundation";
import type { LessonSummaryContent } from "./lesson-summary-core";
import englishMaterial from "../../data-seed/foundation/english.json";
import mathMaterial from "../../data-seed/foundation/math.json";

/**
 * Seed for the shared foundation library (`lib:foundation`): root "التأسيس"
 * with "تأسيس اللغة الإنجليزية" (english) and "تأسيس الرياضيات" (math), one
 * unit folder per material unit. Content reuses the existing tables:
 * flashcards -> study_cards, questions + unit quiz -> questions, and the
 * explanation + worked examples -> lesson_summaries (the "ملخص الشرح" panel
 * every unit already renders). Fixed ids + INSERT OR IGNORE make re-runs
 * no-ops and never overwrite a parent's later edits. No schema change.
 */

interface MaterialQuestion {
  type: "mcq" | "true_false" | "fill";
  prompt: string;
  options?: string[];
  answer: string;
  explanation?: string;
}

interface MaterialUnit {
  id: string;
  icon?: string;
  titleAr: string;
  titleEn?: string;
  explanation: string;
  examples: Array<Record<string, unknown>>;
  flashcards: Array<{ front: string; back: string; example?: string }>;
  questions: MaterialQuestion[];
  quiz: MaterialQuestion[];
}

interface FoundationSubject {
  folderId: string;
  name: string;
  subjectType: "english" | "math";
  color: string;
  icon: string;
  description: string;
  sortOrder: number;
  units: MaterialUnit[];
}

const SUBJECTS: FoundationSubject[] = [
  {
    folderId: FOUNDATION_ENGLISH_SUBJECT_ID,
    name: "تأسيس اللغة الإنجليزية",
    subjectType: "english",
    color: "#2457A7",
    icon: "languages",
    description: "أساسيات الإنجليزية لكل الأطفال: حروف الجر، الضمائر، الأزمنة والمزيد",
    sortOrder: 1,
    units: (englishMaterial as { units: MaterialUnit[] }).units,
  },
  {
    folderId: FOUNDATION_MATH_SUBJECT_ID,
    name: "تأسيس الرياضيات",
    subjectType: "math",
    color: "#C44A20",
    icon: "calculator",
    description: "أساسيات الرياضيات لكل الأطفال، وفيها جدول الضرب",
    sortOrder: 2,
    units: (mathMaterial as { units: MaterialUnit[] }).units,
  },
];

/** ChoiceQuestion/quiz helpers fix true_false options to صح/خطأ, so normalize answers to match. */
function normalizeQuestion(q: MaterialQuestion): {
  questionType: "mcq" | "true_false" | "fill_blank";
  options: string[];
  answer: string;
} {
  if (q.type === "true_false") {
    const truthy = ["صح", "صواب", "true"].includes(String(q.answer).trim().toLowerCase());
    return { questionType: "true_false", options: ["صح", "خطأ"], answer: truthy ? "صح" : "خطأ" };
  }
  if (q.type === "fill") return { questionType: "fill_blank", options: [], answer: q.answer };
  return { questionType: "mcq", options: q.options ?? [], answer: q.answer };
}

/** Bullet lines of the explanation ("• in = في / داخل…") become summary rules; plain paragraphs split by sentence. */
function summaryRules(unit: MaterialUnit): LessonSummaryContent["rules"] {
  const bullets = unit.explanation
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("•"))
    .map((l) => l.replace(/^•\s*/, ""));
  if (bullets.length > 0) {
    return bullets.map((line) => {
      const eq = line.indexOf("=");
      if (eq > 0 && eq < 40) {
        return { name: line.slice(0, eq).trim(), statement: line.slice(eq + 1).trim() };
      }
      return { name: unit.titleAr, statement: line };
    });
  }
  const sentences = unit.explanation
    .split(/(?<=[.。])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return (sentences.length > 0 ? sentences : [unit.explanation]).map((statement, i) => ({
    name: `قاعدة ${i + 1}`,
    statement,
  }));
}

function summaryContent(subject: FoundationSubject, unit: MaterialUnit): LessonSummaryContent {
  const english = subject.subjectType === "english";
  const examples = unit.examples.map((ex) => {
    if (english) {
      return {
        problem: String(ex.en ?? ""),
        steps: [String(ex.ar ?? "")].filter(Boolean),
        answer: String(ex.ar ?? ""),
      };
    }
    return {
      problem: String(ex.title ?? ""),
      steps: Array.isArray(ex.steps) ? ex.steps.map(String) : [],
      answer: String(ex.answer ?? ""),
    };
  });
  const content: LessonSummaryContent = {
    kind: english ? "english" : "math",
    idea: unit.explanation,
    rules: summaryRules(unit),
    examples,
    mistakes: [],
    // Self-check reuses the first unit-quiz questions (answer hidden behind a toggle).
    check: unit.quiz.slice(0, 3).map((q) => {
      const n = normalizeQuestion(q);
      return {
        question: q.prompt,
        answer: q.explanation ? `${n.answer} — ${q.explanation}` : n.answer,
      };
    }),
  };
  if (english) {
    content.vocab = unit.flashcards.map((c) => ({
      word: c.front,
      meaning: c.back,
      example: c.example ?? "",
    }));
  }
  return content;
}

export function ensureFoundationSeed(db: DatabaseSync): void {
  const now = new Date().toISOString();
  const insertFolder = db.prepare(
    `INSERT OR IGNORE INTO folders
       (id, parent_id, child_id, name, kind, subject_type, grade_level, color, icon, description, sort_order, created_at, term)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'general')`
  );
  const insertCard = db.prepare(
    `INSERT OR IGNORE INTO study_cards (id, folder_id, front, back, hint, mastery_level, source_page, created_at)
     VALUES (?, ?, ?, ?, ?, 0, NULL, ?)`
  );
  const insertQuestion = db.prepare(
    `INSERT OR IGNORE INTO questions
       (id, folder_id, question_type, prompt, options_json, correct_answer, explanation_ar, difficulty, source_page, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, NULL, ?)`
  );
  const insertSummary = db.prepare(
    `INSERT OR IGNORE INTO lesson_summaries
       (folder_id, content_json, model, source_chars, generated_by, created_at, updated_at)
     VALUES (?, ?, 'foundation-seed', ?, 'foundation-seed', ?, ?)`
  );

  // Large sort_order keeps the child's own grade tab first on the home page.
  insertFolder.run(
    FOUNDATION_ROOT_ID, null, FOUNDATION_LIBRARY_ID, "التأسيس", "grade", "other",
    "", "#146B5E", "sparkles", "مواد تأسيس متاحة لكل الأطفال", 900, now
  );

  for (const subject of SUBJECTS) {
    insertFolder.run(
      subject.folderId, FOUNDATION_ROOT_ID, FOUNDATION_LIBRARY_ID, subject.name, "subject",
      subject.subjectType, "", subject.color, subject.icon, subject.description, subject.sortOrder, now
    );
    subject.units.forEach((unit, unitIdx) => {
      const unitFolderId = `${subject.folderId}-${unit.id}`;
      const unitName = unit.titleEn ? `${unit.titleAr} (${unit.titleEn})` : unit.titleAr;
      insertFolder.run(
        unitFolderId, subject.folderId, FOUNDATION_LIBRARY_ID, unitName, "unit",
        subject.subjectType, "", subject.color, unit.icon ?? subject.icon, "", unitIdx + 1, now
      );
      unit.flashcards.forEach((card, i) => {
        insertCard.run(
          `${unitFolderId}-card-${i + 1}`, unitFolderId, card.front, card.back, card.example ?? "", now
        );
      });
      const addQuestions = (list: MaterialQuestion[], prefix: string) => {
        list.forEach((q, i) => {
          const n = normalizeQuestion(q);
          insertQuestion.run(
            `${unitFolderId}-${prefix}-${i + 1}`, unitFolderId, n.questionType, q.prompt,
            JSON.stringify(n.options), n.answer, q.explanation ?? "", now
          );
        });
      };
      addQuestions(unit.questions, "q");
      addQuestions(unit.quiz, "quiz");
      const summary = summaryContent(subject, unit);
      const summaryJson = JSON.stringify(summary);
      insertSummary.run(unitFolderId, summaryJson, summaryJson.length, now, now);
    });
  }
}

import type { ChildAppearance, ChildGender } from "./child-profile-core";
import type { Term } from "./term-core";

export type { ChildAppearance, ChildGender };
export type { Term };

export type FolderKind = "grade" | "subject" | "unit";
export type SubjectType = "english" | "arabic" | "science" | "social" | "math" | "other";
export type QuestionType = "mcq" | "true_false" | "fill_blank";
export type SourceType = "pdf" | "image" | "text";
export type MediaType = "audio" | "video";
export type MediaSourceOrigin = "upload" | "notebooklm" | "ai_podcast" | "ai_video" | "link" | "lecture";
export type ParentRole = "owner" | "parent" | "teacher";
export type ParentStatus = "active" | "disabled" | "pending";

export interface ParentAccount {
  id: string;
  email: string;
  name: string;
  avatar_url: string;
  role: ParentRole;
  status: ParentStatus;
  created_at: string;
  last_login_at: string;
  children_count?: number;
  folders_count?: number;
  words_count?: number;
  media_bytes?: number;
}

export interface ChildProfile {
  id: string;
  parent_id?: string;
  name: string;
  grade_level: string;
  avatar: string;
  color: string;
  sort_order: number;
  created_at: string;
  username?: string | null;
  has_password?: boolean;
  /** Parent-granted permission to upload audio lectures to their own folders. */
  can_upload_lectures?: boolean;
  /** Parent-granted permission to add PDF/image/text sources to their own folders. On by default. */
  can_add_sources?: boolean;
  /** Parent-granted permission to run AI generate (cards, questions, words) from sources. */
  can_generate_ai?: boolean;
  /** Shared per-grade library this child reads from ("lib:m2"). */
  library_id?: string;
  folders_count?: number;
  words_count?: number;
  total_stars?: number;
  /** Real student data, entered by parent/student; null until filled once. */
  gender?: ChildGender | null;
  /** YYYY-MM-DD, optional; age is computed from it, never stored. */
  birth_date?: string | null;
  /** Computed whole years from birth_date (null without one). */
  age_years?: number | null;
  /** Saved appearance choices (editor in phase 3). */
  appearance?: ChildAppearance;
  /** 1 until the parent starts term two for this student, then 2. */
  current_term?: 1 | 2;
  /** Temporary «إظهار الترم الأول» while in term two. */
  show_first_term?: boolean;
}

export interface Folder {
  id: string;
  parent_id: string | null;
  child_id?: string;
  name: string;
  kind: FolderKind;
  subject_type: SubjectType;
  grade_level: string;
  color: string;
  icon: string;
  description: string;
  sort_order: number;
  created_at: string;
  /** True when effectively hidden for the active child (itself or an ancestor book unchecked). */
  hidden?: boolean;
  /** True only when this exact folder was unchecked (not via an ancestor). */
  hidden_direct?: boolean;
  /** Content lives in the shared grade library. */
  shared?: boolean;
  /** Kept PDF whose first page is this subject's cover ('' = none, icon fallback). */
  cover_book_id?: string;
  /** Cover image URL derived from cover_book_id, or null when there is no cover. */
  cover_url?: string | null;
  /** Effective term (units inherit their subject book; foundation/grade = general). */
  term?: Term;
  /** True when hidden for the active child by the term switch (never by «اختيار كتبي»). */
  archived?: boolean;
}

export interface FolderWithStats extends Folder {
  words_count: number;
  mastered_words_count: number;
  weak_words_count: number;
  cards_count: number;
  questions_count: number;
  children_count: number;
}

export interface VocabWord {
  id: string;
  folder_id: string;
  word: string;
  meaning_ar: string;
  phonetic_ar: string;
  syllables: string;
  part_of_speech: string;
  example_en: string;
  example_ar: string;
  emoji: string;
  difficulty: number;
  mastery_level: number;
  correct_count: number;
  wrong_count: number;
  next_review_at: string | null;
  source_page?: number | null;
  created_at: string;
}

export interface StudyCard {
  id: string;
  folder_id: string;
  front: string;
  back: string;
  hint: string;
  mastery_level: number;
  source_page?: number | null;
  created_at: string;
}

export interface QuizQuestion {
  id: string;
  folder_id: string;
  question_type: QuestionType;
  prompt: string;
  options: string[];
  correct_answer: string;
  explanation_ar: string;
  difficulty: number;
  source_page?: number | null;
  created_at: string;
}

export interface FolderPageSummary {
  page: number | null;
  words_count: number;
  mastered_words_count: number;
  cards_count: number;
  questions_count: number;
}

export interface LessonSource {
  id: string;
  folder_id: string;
  source_name: string;
  source_type: SourceType;
  summary_text: string;
  created_at: string;
  uploaded_by?: string;
  /** Link back to the original (e.g. a YouTube video). Empty for uploaded files. */
  source_url?: string;
  can_delete?: boolean;
}

export interface LessonMedia {
  id: string;
  folder_id: string;
  title: string;
  media_type: MediaType;
  source_origin: MediaSourceOrigin;
  mime_type: string;
  file_path: string;
  external_url: string;
  script_text: string;
  source_page?: number | null;
  file_size: number;
  created_at: string;
}

export interface PracticeSession {
  id: string;
  folder_id: string | null;
  child_id?: string;
  folder_name?: string;
  subject_type?: SubjectType;
  mode: string;
  score: number;
  total: number;
  stars_earned: number;
  duration_sec: number;
  created_at: string;
}

export interface PublicSettings {
  childName: string;
  geminiModel: string;
  geminiExtractModel: string;
  geminiSmartModel: string;
  ttsAccent: "en-US" | "en-GB";
  soundEnabled: boolean;
  /** «مطاردة القط والفأر» في مجموعات الأسئلة — ولي الأمر يقدر يقفلها. */
  battleEnabled: boolean;
  pinConfigured: boolean;
  googleAuthConfigured?: boolean;
  hasGeminiKey: boolean;
  maskedKey: string;
  geminiKeysCount: number;
  maskedKeys: string[];
}

export interface ExtractedVocabDraft {
  word: string;
  meaning_ar: string;
  phonetic_ar: string;
  syllables: string;
  part_of_speech: string;
  example_en: string;
  example_ar: string;
  emoji: string;
  difficulty: number;
  source_page?: number | null;
}

export interface ExtractedCardDraft {
  front: string;
  back: string;
  hint: string;
  source_page?: number | null;
}

export interface ExtractedQuestionDraft {
  question_type: QuestionType;
  prompt: string;
  options: string[];
  correct_answer: string;
  explanation_ar: string;
  difficulty: number;
  source_page?: number | null;
}

export interface BookLessonPlan {
  title: string;
  start_page: number;
  end_page: number;
}

export interface BookUnitPlan {
  id: string;
  title: string;
  start_page: number;
  end_page: number;
  selected: boolean;
  lessons?: BookLessonPlan[];
}

export interface BookAnalysisResult {
  book_title: string;
  detected_subject: SubjectType;
  detected_grade: string;
  toc_found: boolean;
  page_offset: number;
  units: Array<{
    title: string;
    start_page: number;
    end_page: number;
    lessons?: BookLessonPlan[];
  }>;
  model_used?: string;
  /** Pages that are revisions / exams (kept out of units). */
  review_ranges?: Array<{ start_page: number; end_page: number; kind: string }>;
  /** What the automatic plan check fixed (overlaps, review pages cut). */
  issues?: string[];
  cached?: boolean;
}

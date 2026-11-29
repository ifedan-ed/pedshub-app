// Shapes the screens use. The API's own schemas are in openapi.d.ts; most of
// the learner endpoints don't declare their answers, so these are written
// from the real responses (PedsHub, 2026-10-02).
export type Me = { id: number; email: string; name: string; role: string; is_admin: boolean; is_moderator: boolean };

export type Exam = { id: number; name: string; family: string; question_count: number; is_active: number };
export type ExamList = { active_exam_id: number | null; active_exam_name: string | null; exams: Exam[] };

export type Dashboard = {
  total_attempts: number; average_score: number; questions_seen: number; questions_correct: number; bank_total: number;
};

/** GET /questions/builder/prepared: the session this learner would be given
 * now (the website's "Ready for you"), and why, topic by topic. */
export type PreparedPlan = {
  count: number; basis: "personalized" | "cold_start" | string; new_count: number; review_count: number; available: number;
  exam_name: string | null; summary: string; length_reason: string;
  topics: { category_id: number | null; name: string; count: number; new_count: number; review_count: number; reason: string }[];
};

/** One way of counting answers in GET /study-tools/answer-split. */
export type AnswerCounts = {
  correct: number; correct_with_hints: number; incorrect: number; unanswered: number; answered: number; total: number; percent_correct: number | null;
};
/** "Where you stand": the latest answer to each question, and every answer. */
export type AnswerSplit = { all: AnswerCounts; latest: AnswerCounts; attempts: number; unique_questions: number };

/** One topic of GET /study-tools/recommendations (by article, system or discipline). */
export type FocusArea = {
  key: string | number; name: string; parent_name: string | null; category_id: number | null; system_id: number | null;
  article_id: number | null; article_title: string | null;
  answered: number; correct: number; correct_with_hints: number; seen_questions: number; available: number; coverage: number;
  accuracy: number | null; readiness: number | null; relevance: number; relevance_source: "blueprint" | "bank" | string;
  status: "focus" | "proficient" | "no_data" | string; is_focus_area?: boolean;
};
export type Recommendations = {
  group: string; exam_id: number | null; exam_name: string | null; unlocked: boolean; answers_needed: number; total_answered: number;
  unique_questions_seen: number; bank_total: number; grouped_total: number; overall_accuracy: number | null;
  last_attempt_id: number | null; focus_areas: FocusArea[];
};
/** GET /study-tools/readiness: your score, and against everyone else on the same questions. */
export type Readiness = {
  answered: number; score: number | null; unlocked: boolean; answers_needed: number;
  peer: { unlocked: boolean; shared_questions: number; shared_needed: number; cohort: number; cohort_needed: number; expected: number | null; yours: number | null; delta: number | null };
};
/** GET /study-tools/performance-over-time: the running score, session by session. */
export type OverTime = {
  points: { attempt_id: number; date: string | null; title: string; answered: number; percent: number; running: number }[];
  total_answered: number; unlocked: boolean; answers_needed: number; sessions_needed: number;
};
/** GET /study-tools/completion over a window of days (or all time). */
export type Completion = { days: number | null; answered: number; bank_total: number; percent_correct: number | null; seconds_per_question: number | null; seconds_total: number };
/** GET /study-tools/performance-by-category. */
export type CategoryScores = {
  total_answered: number; basis: string;
  categories: { category_id: number; name: string; parent_id: number | null; answered: number; correct: number; accuracy: number }[];
};

/** GET /study-plans/: the published plans, with how far this learner has got. */
export type StudyPlanRow = {
  id: number; slug: string; name: string; description: string | null; kind: string; exam_name: string | null; is_published: boolean;
  block_count: number; question_count: number; blocks_completed: number;
};
/** One article a plan's block asks to be read. */
export type PlanReading = { link_id: number; article_id: number; slug: string; title: string; summary: string | null; status: string; read: boolean };
export type PlanBlock = { id: number; position: number; title: string; question_count: number; quiz_id: number | null; completed: boolean; articles: PlanReading[] };
/** GET /study-plans/{id}. */
export type StudyPlan = { id: number; slug: string; name: string; description: string | null; kind: string; is_published: boolean; blocks: PlanBlock[] };

/** GET /collections/: one of the learner's own collections of saved articles and images. */
export type CollectionRow = { id: number; title: string; article_count: number; image_count: number; created_at: string | null; last_used_at: string | null; private: boolean };
export type CollectionArticle = { id: number; title: string; slug: string; status: string };
export type CollectionImage = { id: number; path: string; title: string | null; caption: string | null; width: number | null; height: number | null };

/** GET /attempts/{id}/analysis: one session, as the website's session analysis reads it. */
export type SessionAnalysis = {
  attempt_id: number; quiz_id: number; title: string | null; mode: string | null; attempt_mode: string; completed_at: string | null;
  total: number; answered: number; score: number; percent: number | null; graded: boolean;
  seconds_total: number | null; seconds_per_question: number | null; not_started?: boolean;
  plan: { plan_id: number; plan_name: string; block_id: number; block_title: string; block_position: number; block_count: number;
    prev_block_id: number | null; next_block_id: number | null; completed: boolean } | null;
  questions: { position: number; question_id: number; excerpt: string; status: string; difficulty: string | null; category: string | null;
    seconds_spent: number | null; peer_percent: number | null }[];
};
/** GET /attempts/{id}/recommendations: that session's topics, weakest first. */
export type SessionRecs = { group: string; rows: { name: string; article_id: number | null; category_id: number | null; system_id: number | null; correct: number; total: number; percent: number }[] };

export type SessionRow = {
  quiz_id: number; title: string; mode: "learning" | "timed" | string; origin: string; questions_count: number;
  time_limit_minutes: number | null; created_at: string; state: "in_progress" | "completed" | "not_started" | string;
  active_attempt_id: number | null; answered: number; total: number; attempts_count: number; last_attempt_id: number | null;
  last_percentage: number | null; best_percentage: number | null; last_activity?: string | null;
};

export type Breadcrumb = { id: number; name: string };

export type Question = {
  id: number; question_text: string; question_type: string; options: string[]; image_path: string | null;
  difficulty?: string | null; category_breadcrumbs?: Breadcrumb[]; figures?: { path?: string; caption?: string }[];
  correct_answer?: string | null; explanation?: string | null; explanation_image_path?: string | null;
  option_explanations?: Record<string, string> | null; key_points?: { text: string }[] | null; page_reference?: number | null;
  attending_tip?: string | null;
};

export type QuizDetail = {
  id: number; title: string; questions_count: number; mode: string; time_limit_minutes: number | null;
  attempt_mode?: "study" | "exam" | string; questions: Question[];
};

export type Progress = {
  quiz_id: number; attempt_id: number; answers: Record<string, string>; current_idx: number; mode: string;
  time_left?: number | null; started_at?: string | null; total_time?: number | null; revealed?: number[]; hints?: number[]; finished?: boolean;
} | null;

export type AnswerResult = { saved: boolean; is_correct: boolean | null; answered: number; total: number; finished: boolean };

export type AttemptAnswer = Question & {
  question_id: number; user_answer: string | null; is_correct: boolean | null; withdrawn?: boolean;
  image_width?: number | null; image_height?: number | null;
  explanation_image_width?: number | null; explanation_image_height?: number | null;
};

export type AttemptDetail = {
  id: number; quiz_id: number; score: number; total_questions: number; percentage: number; started_at: string;
  completed_at: string | null; mode: string; answers: AttemptAnswer[];
};

export type Category = { id: number; name: string; parent_id: number | null; question_count: number; breadcrumbs?: Breadcrumb[] };

export type OcclusionMask = { x: number; y: number; w: number; h: number; shape?: "rect" | "ellipse" | "polygon"; points?: [number, number][]; label?: string; group?: string | null };

export type Card = {
  id: number; deck: { id: number | null; title: string | null }; card_type: string; front: string; back: string; note?: string; extra?: string;
  question_image: string | null; answer_image: string | null; image_side?: string; state: string; image_path?: string | null;
  question_image_width?: number | null; question_image_height?: number | null; answer_image_width?: number | null; answer_image_height?: number | null;
  /** What each button says ("10m", "3d") and costs in days, by rating. */
  labels?: Record<string, string>; intervals?: Record<string, number>;
  source?: { article_id?: number | null; section_id?: string | null } | null;
  due_at?: string | null; lapses?: number; is_leech?: boolean; note_id?: number | null;
  // The card types the website draws (services/card_types.study_json).
  cloze_answer?: string;
  occlusion?: { masks: OcclusionMask[]; index: number; asked?: number[]; mode: "hide_one" | "hide_all" };
  table?: { columns: string[]; rows: string[][]; cells: [number, number][] };
  ordering?: { items: string[]; shuffled: number[] };
  matching?: { pairs: { left: string; right: string }[]; shuffled: number[] };
  list?: { items: string[]; ordered: boolean };
  diagram?: { front_svg: string; back_svg: string; credit?: string; hidden?: number };
};

export type Queue = {
  learning: Card[]; review: Card[]; new: Card[];
  counts: { learning: number; review: number; new: number; done_today: number; new_today: number; reviews_today: number; suspended?: number; leeches?: number };
  next_learning_due?: string | null;
  deck?: { id: number | null; title: string; exam?: boolean; card_count?: number; sub_decks?: number };
};

export type Deck = {
  id: number; title: string; description?: string; parent_id: number | null; card_count: number; added?: boolean; mine?: boolean;
  // On the learner's own list (/flashcards/shared): what is due and new, and
  // the parent's title when the parent is not on the list.
  due?: number; unseen?: number; parent_title?: string | null; in_today?: boolean;
  avg_rating?: number; rating_count?: number; my_rating?: number | null; preset_id?: number | null;
};

export type ArticleRow = { id: number; slug: string; title: string; summary?: string | null; category_id?: number | null; section_count?: number; viewed_at?: string };

export type Section = { id: string; slug: string; title: string; content: string; parent_id: string | null; variant: string };

export type Article = {
  id: number; slug: string; title: string; summary?: string | null; content?: string | null; sections: Section[];
  variants?: string[]; all_variants?: string[]; read?: boolean; category_breadcrumbs?: Breadcrumb[];
  /** Each filed figure's size, by the path it is stored under ("media/x.png"). */
  figure_dims?: Record<string, { width?: number | null; height?: number | null } | null>;
};

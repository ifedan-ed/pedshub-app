// App Store screenshots: sample data for the few screens that would otherwise
// show the question bank or the test account's own numbers. Only in builds
// made with EXPO_PUBLIC_E2E=1 (never in a build people install); opened by
// pedshub://store-demo?screen=home|question|session. The questions are
// written for this and are not from the bank.
import type { QueryClient } from "@tanstack/react-query";

import type { ArticleRow, Dashboard, ExamList, Me, PreparedPlan, QuizDetail, SessionAnalysis, SessionRecs, SessionRow } from "./types";

export const STORE_DEMO = process.env.EXPO_PUBLIC_E2E === "1";

let active = false;
/** While sample data is on screen the app does not refresh from the server. */
export const storeDemoActive = () => active;

const now = new Date();
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000).toISOString();

export const DEMO_QUIZ: QuizDetail = {
  id: 0, title: "Gastroenterology review", questions_count: 3, mode: "learning", time_limit_minutes: null, attempt_mode: "study",
  questions: [
    {
      id: 900001, question_type: "single", image_path: null, difficulty: "medium",
      category_breadcrumbs: [{ id: 1, name: "Gastroenterology" }, { id: 2, name: "Pyloric stenosis" }],
      question_text: "A 5-week-old boy has had increasingly forceful, non-bilious vomiting after every feed for 4 days. He feeds hungrily again straight after vomiting and has fewer wet nappies. Which set of serum findings is most likely?",
      options: [
        "Hyperchloremic metabolic acidosis",
        "Hypochloremic, hypokalemic metabolic alkalosis",
        "Hyperkalemic metabolic acidosis",
        "Normal electrolytes with respiratory alkalosis",
        "Hypercalcemia with metabolic alkalosis",
      ],
      correct_answer: "Hypochloremic, hypokalemic metabolic alkalosis",
      explanation: "Repeated vomiting of gastric contents loses hydrochloric acid, so chloride falls and bicarbonate rises. The volume loss switches on aldosterone: the kidney keeps sodium and lets potassium and hydrogen ions go, which deepens the hypokalemia and gives a paradoxically acid urine. Correct fluids and electrolytes before pyloromyotomy.",
      option_explanations: {
        "Hyperchloremic metabolic acidosis": "Seen with bicarbonate loss from the gut (diarrhea), not with loss of gastric acid.",
        "Hypochloremic, hypokalemic metabolic alkalosis": "Loss of gastric hydrochloric acid plus aldosterone-driven potassium loss.",
        "Hyperkalemic metabolic acidosis": "Suggests adrenal insufficiency, such as salt-wasting congenital adrenal hyperplasia.",
        "Normal electrolytes with respiratory alkalosis": "Early on electrolytes may be normal, but days of vomiting change them.",
        "Hypercalcemia with metabolic alkalosis": "Calcium is not part of the pattern of gastric outlet obstruction.",
      },
      key_points: [
        { text: "Gastric outlet obstruction loses H+ and Cl-: hypochloremic metabolic alkalosis." },
        { text: "Volume depletion and aldosterone add hypokalemia and paradoxical aciduria." },
        { text: "Rehydrate and correct electrolytes before surgery." },
      ],
      attending_tip: "Ask about the timing: projectile vomiting starting between 2 and 8 weeks, with a baby still keen to feed, points to the pylorus.",
    },
    {
      id: 900002, question_type: "single", image_path: null, difficulty: "easy",
      category_breadcrumbs: [{ id: 1, name: "Gastroenterology" }, { id: 3, name: "Intussusception" }],
      question_text: "A 9-month-old has episodes of inconsolable crying with drawing up of the legs, separated by quiet spells, and has passed a stool with blood and mucus. What is the first imaging test?",
      options: ["Abdominal ultrasound", "Plain abdominal X-ray", "CT of the abdomen", "Barium meal", "MRI of the abdomen"],
      correct_answer: "Abdominal ultrasound",
      explanation: "Ultrasound finds intussusception reliably (the target sign) without radiation, and a reducing enema can follow.",
      option_explanations: {}, key_points: [{ text: "Ultrasound first; enema reduction if there is no peritonitis." }], attending_tip: null,
    },
    {
      id: 900003, question_type: "single", image_path: null, difficulty: "medium",
      category_breadcrumbs: [{ id: 1, name: "Gastroenterology" }, { id: 4, name: "Biliary atresia" }],
      question_text: "A 6-week-old breastfed baby is still jaundiced, with pale stools and dark urine. Which result needs the most urgent follow-up?",
      options: ["Raised conjugated bilirubin", "Raised unconjugated bilirubin", "Low hemoglobin", "Raised reticulocyte count", "Low glucose"],
      correct_answer: "Raised conjugated bilirubin",
      explanation: "Conjugated hyperbilirubinemia with pale stools suggests biliary atresia, where outcome depends on a Kasai operation before about 60 days.",
      option_explanations: {}, key_points: [{ text: "Any conjugated jaundice in an infant needs prompt work-up." }], attending_tip: null,
    },
  ],
};

/** The player opened on the first question, answered, with its explanation. */
export const demoSnapshot = () => ({
  quiz: DEMO_QUIZ, attemptId: 0, mode: "study" as const,
  answers: { "900001": DEMO_QUIZ.questions[0].correct_answer as string }, revealed: [900001],
  idx: 0, closed: false, timeLeft: null, totalTime: null, startedAt: null, favorites: [], hints: [],
});

export const DEMO_ANALYSIS: SessionAnalysis = {
  attempt_id: 0, quiz_id: 0, title: "Gastroenterology review", mode: "learning", attempt_mode: "exam", completed_at: daysAgo(0),
  total: 20, answered: 20, score: 16, percent: 80, graded: true, seconds_total: 1560, seconds_per_question: 78, plan: null,
  questions: Array.from({ length: 20 }, (_, i) => ({
    position: i + 1, question_id: 910000 + i, excerpt: "", status: i % 5 === 3 ? "incorrect" : "correct",
    difficulty: null, category: null, seconds_spent: 70 + (i % 4) * 6, peer_percent: null,
  })),
};

export const demoRecs = (group: string): SessionRecs => ({
  group,
  rows: group === "systems"
    ? [{ name: "Hepatobiliary", article_id: null, category_id: null, system_id: 1, correct: 3, total: 5, percent: 60 },
       { name: "Gastrointestinal", article_id: null, category_id: null, system_id: 2, correct: 13, total: 15, percent: 87 }]
    : [{ name: "Biliary atresia", article_id: null, category_id: 4, system_id: null, correct: 2, total: 4, percent: 50 },
       { name: "Intussusception", article_id: null, category_id: 3, system_id: null, correct: 4, total: 5, percent: 80 },
       { name: "Pyloric stenosis", article_id: null, category_id: 2, system_id: null, correct: 5, total: 5, percent: 100 },
       { name: "Celiac disease", article_id: null, category_id: 5, system_id: null, correct: 5, total: 6, percent: 83 }],
});

const SESSIONS: SessionRow[] = [
  { quiz_id: 1, title: "Cardiology · exam mode", mode: "timed", origin: "builder", questions_count: 40, time_limit_minutes: 60, created_at: daysAgo(0),
    state: "in_progress", active_attempt_id: 11, answered: 26, total: 40, attempts_count: 1, last_attempt_id: 11, last_percentage: null, best_percentage: null },
  { quiz_id: 2, title: "Gastroenterology review", mode: "learning", origin: "builder", questions_count: 20, time_limit_minutes: null, created_at: daysAgo(1),
    state: "completed", active_attempt_id: null, answered: 20, total: 20, attempts_count: 1, last_attempt_id: 12, last_percentage: 80, best_percentage: 80 },
  { quiz_id: 3, title: "Prepared session", mode: "learning", origin: "prepared", questions_count: 25, time_limit_minutes: null, created_at: daysAgo(2),
    state: "completed", active_attempt_id: null, answered: 25, total: 25, attempts_count: 1, last_attempt_id: 13, last_percentage: 76, best_percentage: 76 },
  { quiz_id: 4, title: "Neonatology: jaundice and feeding", mode: "learning", origin: "builder", questions_count: 15, time_limit_minutes: null, created_at: daysAgo(4),
    state: "completed", active_attempt_id: null, answered: 15, total: 15, attempts_count: 2, last_attempt_id: 14, last_percentage: 87, best_percentage: 87 },
];

/** Home's and Study's data, kept on screen until the app is closed. */
export function seedStoreDemo(qc: QueryClient) {
  active = true;
  const keep = <T,>(key: unknown[], data: T) => {
    qc.setQueryDefaults(key, { staleTime: Infinity });
    qc.setQueryData(key, data);
  };
  keep<Me>(["me"], { id: 0, email: "sam@example.com", name: "Sam Rivera", role: "user", is_admin: false, is_moderator: false });
  keep<Dashboard>(["dashboard"], { total_attempts: 18, average_score: 78, questions_seen: 1420, questions_correct: 1104, bank_total: 3179 });
  keep<SessionRow[]>(["sessions"], SESSIONS);
  keep<ExamList>(["exams"], { active_exam_id: 1, active_exam_name: "Pediatrics Boards", exams: [] });
  keep(["queue-summary"], { learning: [], review: [], new: [], counts: { learning: 6, review: 38, new: 20, done_today: 0, new_today: 0, reviews_today: 0 } });
  keep<ArticleRow[]>(["articles-recent"], [
    { id: 1, slug: "pyloric-stenosis", title: "Pyloric Stenosis" },
    { id: 2, slug: "long-qt-syndrome", title: "Long QT Syndrome" },
    { id: 3, slug: "otitis-media", title: "Otitis Media" },
  ]);
  keep<PreparedPlan>(["prepared", null], {
    count: 25, basis: "personalized", new_count: 15, review_count: 10, available: 1759, exam_name: "Pediatrics Boards",
    summary: "Built from your last sessions: the topics you missed most, with new questions from areas you have not seen yet.",
    length_reason: "25 questions fit about 30 minutes.",
    topics: [
      { category_id: 4, name: "Biliary atresia", count: 6, new_count: 2, review_count: 4, reason: "Missed 2 of 4 last time" },
      { category_id: 6, name: "Kawasaki disease", count: 5, new_count: 5, review_count: 0, reason: "Not seen yet" },
      { category_id: 7, name: "Bronchiolitis", count: 4, new_count: 1, review_count: 3, reason: "Due for review" },
    ],
  });
}

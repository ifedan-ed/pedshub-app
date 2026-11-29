// The End Block dialog's line when every question is answered
// (app/(app)/session/[quizId].tsx). It said "All 1 questions are
// answered." for a one-question exam; the count now agrees with its noun.

/** "All 12 questions are answered." / "The question is answered." */
export function allAnswered(count: number): string {
  return count === 1 ? "The question is answered." : `All ${count} questions are answered.`;
}

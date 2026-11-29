// Study plans (frontend/src/pages/StudyPlan*.jsx): a block's reading is
// ticked as read on the plan itself, as the website ticks it.
import type { QueryClient } from "@tanstack/react-query";

import { api } from "./api";
import type { PlanBlock, PlanReading, StudyPlan } from "./types";

/** Where a block stands, in the website's words. */
export const blockState = (b: PlanBlock) =>
  b.question_count === 0 ? "No questions yet" : b.completed ? "Completed" : b.quiz_id ? "In progress" : "Not started";

/** Tick or untick a plan's reading, showing it at once and putting it back if the server says no. */
export async function markReading(qc: QueryClient, planId: number, link: PlanReading, read: boolean) {
  const key = ["plan", planId];
  const flip = (plan?: StudyPlan) => plan && {
    ...plan,
    blocks: plan.blocks.map((b) => ({ ...b, articles: b.articles.map((a) => (a.link_id === link.link_id ? { ...a, read } : a)) })),
  };
  qc.setQueryData<StudyPlan>(key, (plan) => flip(plan));
  try {
    await api.post(`/study-plans/reading/${link.link_id}/read?read=${read}`, {});
  } catch (e) {
    qc.invalidateQueries({ queryKey: key });
    throw e;
  }
  qc.invalidateQueries({ queryKey: ["plans"] });
  // The same mark as the article's own "I've read this".
  qc.invalidateQueries({ queryKey: ["articles-recent"] });
}

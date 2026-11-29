// Study settings presets, summarised as the website does
// (frontend/src/components/study/PresetsPanel.jsx).
export type StudyConfig = {
  desired_retention: number; new_per_day: number; reviews_per_day: number;
  learning_steps: number[]; relearning_steps: number[]; maximum_interval: number; bury_siblings?: boolean;
};
export type Preset = { id: number; key?: string | null; name: string; description?: string | null; config: StudyConfig; site: boolean; mine: boolean; position?: number };

const pct = (v: number) => `${Math.round(Number(v) * 100)}%`;
const steps = (list?: number[]) => (list || []).map((s) => (s >= 1440 ? `${s / 1440}d` : s >= 60 ? `${s / 60}h` : `${s}m`)).join(" ");

/** "20 new · 200 reviews · 90% · steps 1m 10m", and the longest interval when it is capped. */
export function summary(config: Partial<StudyConfig> = {}): string {
  return `${config.new_per_day} new · ${config.reviews_per_day} reviews · ${pct(config.desired_retention as number)} · steps ${steps(config.learning_steps)}`
    + ((config.maximum_interval as number) < 36500 ? ` · at most ${config.maximum_interval} days` : "");
}

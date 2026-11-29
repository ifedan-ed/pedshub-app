// The value axis of a bar chart of counts (Statistics' reviews per day and
// reviews coming up, app/(app)/card-stats.tsx).
//
// Counts are whole numbers, so every label on the axis must be one, and must
// sit on the line it names. The charts used to draw lines at 0, half and all
// of the largest count and label them Math.round(max * f): with a largest
// count of 1 the middle line (at 0.5) read "1" like the top one, so the axis
// said 1, 1, 0; with 3 the line at 1.5 read "2". Here the top of the axis is
// the largest count made even, so its middle is a whole number too; a
// largest count of 0 or 1 gets no middle line at all (there is no whole
// number between 0 and 1).

export type CountAxis = {
  /** The value the top of the chart stands for (bars are scaled to it). */
  top: number;
  /** The values that get a line and a label, from 0 up, each a whole number. */
  ticks: number[];
};

/** The axis for counts whose largest is `max` (0 or more; an empty chart is 0). */
export function countAxis(max: number): CountAxis {
  const most = Math.max(0, Math.ceil(max));
  if (most <= 1) return { top: 1, ticks: [0, 1] };
  // Odd tops go up by one: a chart of 3 is drawn to 4, with lines at 0, 2, 4.
  const top = most % 2 === 0 ? most : most + 1;
  return { top, ticks: [0, top / 2, top] };
}

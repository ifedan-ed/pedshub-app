// Where RangeSlider's thumb sits on its track, and what a press or a drag at
// a point of the track sets the value to — on the phone and in a browser
// alike. Kept apart from RangeSlider.tsx (which imports react-native, not
// loadable under plain Node) so tests/widgets-slider-geometry.test.cjs can
// run it.
//
// Two things a slider must not do, which this one once did on iOS and
// Android (the website's copy was fixed first):
// - At either end of its range the 20-pt thumb hung half its width past the
//   control, over the 8-pt gap between controls and onto the next one. So
//   the thumb's centre travels a stretch inset by its radius at each end
//   (THUMB_INSET), and the thumb never leaves its own control.
// - A press slightly off the thumb's centre moved the centre to the finger,
//   changing the value before anything moved. So a press on the thumb keeps
//   how far from the centre it took hold (grabOffset), the value stays, and
//   a drag moves the thumb by as much as the finger moves. A press on the
//   bare track still jumps there.
import { snapToPhoneStep, snapToStep } from "./sliderKeys";

/** The thumb's radius, in points (px in a browser). */
export const THUMB_RADIUS = 10;
/** How far inside the control each end of the track (the thumb centre's travel) sits. */
export const THUMB_INSET = THUMB_RADIUS;

/** Where along its travel the thumb is, 0 to 1. */
export function thumbFraction(value: number, min: number, max: number): number {
  return max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
}

/** The stretch the thumb's centre travels, for the track's measured width. */
export function travelFor(trackWidth: number): number {
  return Math.max(0, trackWidth - 2 * THUMB_INSET);
}

/** The thumb's centre, in points from the track's left edge. */
export function thumbCentre(value: number, min: number, max: number, trackWidth: number): number {
  return THUMB_INSET + thumbFraction(value, min, max) * travelFor(trackWidth);
}

/**
 * How far right of the thumb's centre a press at `x` took hold of it: that
 * distance when the press is on the thumb, 0 when it is on the bare track
 * (which then jumps there).
 */
export function grabOffset(x: number, value: number, min: number, max: number, trackWidth: number): number {
  const fromCentre = x - thumbCentre(value, min, max, trackWidth);
  return Math.abs(fromCentre) <= THUMB_RADIUS ? fromCentre : 0;
}

/**
 * The value a press or drag at `x` sets, the grab offset taken off first; on
 * the slider's grid and inside its ends. null while the track has no width
 * yet (not measured). `web`: the browser's grid, steps counted from `min`, as
 * the website's own sliders had it (snapToStep); otherwise the phone's, steps
 * counted from 0, as the app has always had it (snapToPhoneStep). The two
 * differ only on a range that does not start on a step.
 */
export function valueAtX(x: number, grab: number, min: number, max: number, step: number, trackWidth: number, web = false): number | null {
  const travel = travelFor(trackWidth);
  if (travel <= 0) return null;
  const ratio = Math.min(1, Math.max(0, (x - grab - THUMB_INSET) / travel));
  const snap = web ? snapToStep : snapToPhoneStep;
  return snap(min + ratio * (max - min), min, max, step);
}

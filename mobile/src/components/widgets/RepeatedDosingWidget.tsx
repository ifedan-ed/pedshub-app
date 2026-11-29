// The native twin of the website's `repeated-dosing` registry entry
// (frontend/src/components/widgets/index.js): ExponentialDecayWidget,
// opened on a 12-hour half-life dosed every 8 hours, left dosing with the
// steady-state band already on, so this figure needs no settings of its
// own in the article's markdown.
import { ExponentialDecayWidget } from "./ExponentialDecayWidget";

export function RepeatedDosingWidget({ caption }: { caption?: string }) {
  return (
    <ExponentialDecayWidget caption={caption} initialMode="bolus" initialHalfLife={12} initialTau={8}
      initialKeepDosing initialBand />
  );
}

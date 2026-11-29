// The native twin of the website's `semi-log-decay` registry entry
// (frontend/src/components/widgets/index.js): ExponentialDecayWidget,
// opened on one bolus on a log scale with the two-level k calculator on —
// a gentamicin-like drug, t½ 3 h, whose two example levels sit close to the
// drawn curve — so this figure needs no settings of its own in the
// article's markdown.
import { ExponentialDecayWidget } from "./ExponentialDecayWidget";

export function SemiLogDecayWidget({ caption }: { caption?: string }) {
  return (
    <ExponentialDecayWidget caption={caption} initialMode="bolus" initialCount={1} initialHalfLife={3}
      initialLog initialTwoLevels />
  );
}

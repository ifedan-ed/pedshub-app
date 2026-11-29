// The native twin of the website's `oral-absorption` registry entry
// (frontend/src/components/widgets/index.js): ExponentialDecayWidget,
// opened on one oral dose with t_max marked, so this figure needs no
// settings of its own in the article's markdown.
import { ExponentialDecayWidget } from "./ExponentialDecayWidget";

export function OralAbsorptionWidget({ caption }: { caption?: string }) {
  return <ExponentialDecayWidget caption={caption} initialMode="oral" initialCount={1} />;
}

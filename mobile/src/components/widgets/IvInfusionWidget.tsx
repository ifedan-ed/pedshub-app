// The native twin of the website's `iv-infusion` registry entry
// (frontend/src/components/widgets/index.js): ExponentialDecayWidget,
// opened on the IV infusion mode, so this figure needs no settings of its
// own in the article's markdown.
import { ExponentialDecayWidget } from "./ExponentialDecayWidget";

export function IvInfusionWidget({ caption }: { caption?: string }) {
  return <ExponentialDecayWidget caption={caption} initialMode="infusion" />;
}

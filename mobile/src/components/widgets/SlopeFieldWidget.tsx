// The native twin of the website's `slope-field` registry entry
// (frontend/src/components/widgets/index.js): EulerWidget, opened on the
// logistic equation, so this figure needs no settings of its own in the
// article's markdown.
import { EulerWidget } from "./EulerWidget";

export function SlopeFieldWidget({ caption }: { caption?: string }) {
  return <EulerWidget caption={caption} initialPreset="logistic" />;
}

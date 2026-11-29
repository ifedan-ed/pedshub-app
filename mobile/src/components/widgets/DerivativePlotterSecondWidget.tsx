// The native twin of the website's `derivative-plotter-second` registry
// entry (frontend/src/components/widgets/index.js): DerivativePlotterWidget,
// opened on x³ − 3x with f″ already showing, so Calculus 1's second-pass
// figure needs no settings of its own in the article's markdown.
import { DerivativePlotterWidget } from "./DerivativePlotterWidget";

export function DerivativePlotterSecondWidget({ caption }: { caption?: string }) {
  return <DerivativePlotterWidget caption={caption} initialExpr="x^3 - 3x" initialPoint={1} initialShowSecond />;
}

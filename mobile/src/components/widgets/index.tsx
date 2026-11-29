/**
 * Interactive figures an article can carry, as on the website
 * (frontend/src/components/widgets/index.js): an author places one with a
 * figure line — `![caption](/widgets/area-function)` — and the article
 * renderer (Markdown.tsx) draws the widget where a picture would be,
 * caption underneath.
 *
 * A name not on WIDGETS — every widget not yet built natively — shows its
 * caption alone: never a grey box, never a request for
 * /uploads/widgets/<name>, which does not exist. See widgetFor below and
 * Markdown.tsx's image rule, which checks it before ever reaching the
 * picture path.
 */
import type { ComponentType } from "react";

import { AreaFunctionWidget } from "./AreaFunctionWidget";
import { BufferCapacityWidget } from "./BufferCapacityWidget";
import { CurveReaderWidget } from "./CurveReaderWidget";
import { DerivativePlotterWidget } from "./DerivativePlotterWidget";
import { DerivativePlotterSecondWidget } from "./DerivativePlotterSecondWidget";
import { EulerWidget } from "./EulerWidget";
import { ExponentialDecayWidget } from "./ExponentialDecayWidget";
import { FindEWidget } from "./FindEWidget";
import { InfusionRateWidget } from "./InfusionRateWidget";
import { IvInfusionWidget } from "./IvInfusionWidget";
import { LaplaceAlveoliWidget } from "./LaplaceAlveoliWidget";
import { OralAbsorptionWidget } from "./OralAbsorptionWidget";
import { RepeatedDosingWidget } from "./RepeatedDosingWidget";
import { RiemannSumsWidget } from "./RiemannSumsWidget";
import { SecantTangentWidget } from "./SecantTangentWidget";
import { SemiLogDecayWidget } from "./SemiLogDecayWidget";
import { SlopeFieldWidget } from "./SlopeFieldWidget";
import { StarlingCurveWidget } from "./StarlingCurveWidget";
import { TaylorWidget } from "./TaylorWidget";
import { TimeConstantsWidget } from "./TimeConstantsWidget";
import { widgetNameFor } from "./widgetPath";

export { widgetNameFor };

export const WIDGETS: Record<string, ComponentType<{ caption?: string }>> = {
  "area-function": AreaFunctionWidget,
  "buffer-capacity": BufferCapacityWidget,
  "derivative-plotter": DerivativePlotterWidget,
  "derivative-plotter-second": DerivativePlotterSecondWidget,
  "euler-method": EulerWidget,
  "exponential-decay": ExponentialDecayWidget,
  "find-e": FindEWidget,
  "infusion-rate": InfusionRateWidget,
  "iv-infusion": IvInfusionWidget,
  "laplace-alveoli": LaplaceAlveoliWidget,
  "oral-absorption": OralAbsorptionWidget,
  "repeated-dosing": RepeatedDosingWidget,
  "riemann-sums": RiemannSumsWidget,
  "secant-tangent": SecantTangentWidget,
  "semi-log-decay": SemiLogDecayWidget,
  "slope-field": SlopeFieldWidget,
  "starling-curve": StarlingCurveWidget,
  "taylor-polynomial": TaylorWidget,
  "time-constant-curve": CurveReaderWidget,
  "time-constants": TimeConstantsWidget,
};

/** The widget component for that name, or null when it is not built yet. */
export function widgetFor(src?: string | null): ComponentType<{ caption?: string }> | null {
  const name = widgetNameFor(src);
  return (name && WIDGETS[name]) || null;
}

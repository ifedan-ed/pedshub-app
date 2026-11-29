// Whether the phone asks for reduced motion: Listen's following then jumps
// rather than scrolls smoothly, and the preparing dot does not pulse.
import { AccessibilityInfo } from "react-native";

let reduced = false;
let asked = false;

export function reduceMotion(): boolean {
  if (!asked) {
    asked = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => { reduced = !!on; }).catch(() => {});
    AccessibilityInfo.addEventListener("reduceMotionChanged", (on) => { reduced = !!on; });
  }
  return reduced;
}

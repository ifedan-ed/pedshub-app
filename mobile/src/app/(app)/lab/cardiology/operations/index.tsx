// The lab's operations, as the website's /lab/cardiology/operations: the
// stage paths, then every operation by kind (surgery, catheter, hybrid) in
// the data's order. Titles only; each opens its own screen.
import { KIND_TITLES, type Operation } from "@lab/cardiology/operations";

import { LabFrame } from "@/components/lab/LabFrame";
import { LabHeading, LinkList } from "@/components/lab/LabParts";
import { useKit } from "@/lib/lab/hooks";
import { operationHref, pathHref } from "@/lib/lab/links";

const KINDS: Operation["kind"][] = ["surgery", "catheter", "hybrid"];

export default function Operations() {
  const { value: kit, failed } = useKit();
  return (
    <LabFrame title="Cardiology lab" loading={!kit} failed={failed}>
      {kit ? (
        <>
          <LabHeading>Stage paths</LabHeading>
          <LinkList label="Stage paths" items={kit.operations.paths.map((p) => ({ key: p.id, label: p.title, href: pathHref(p.id), note: `${p.lesions.length} stages` }))} />
          {KINDS.map((kind) => {
            const ops = kit.operations.operations.filter((o) => o.kind === kind);
            return ops.length ? [
              <LabHeading key={`${kind}-h`}>{KIND_TITLES[kind]}</LabHeading>,
              <LinkList key={kind} label={KIND_TITLES[kind]} items={ops.map((o) => ({ key: o.id, label: o.title, href: operationHref(o.id), note: `${o.steps.length} steps` }))} />,
            ] : null;
          })}
        </>
      ) : null}
    </LabFrame>
  );
}

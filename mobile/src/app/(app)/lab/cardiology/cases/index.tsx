// The bedside cases, as the website's /lab/cardiology/cases, in the data's
// order, each with its number of steps.
import { LabFrame } from "@/components/lab/LabFrame";
import { LabHeading, LinkList } from "@/components/lab/LabParts";
import { useCases } from "@/lib/lab/hooks";
import { caseHref } from "@/lib/lab/links";

export default function Cases() {
  const { value: cases, failed } = useCases();
  return (
    <LabFrame title="Cardiology lab" loading={!cases} failed={failed}>
      {cases ? (
        <>
          <LabHeading>Cases</LabHeading>
          <LinkList label="Cases" items={cases.cases.map((c) => ({ key: c.id, label: c.title, href: caseHref(c.id), note: `${c.steps.length} steps` }))} />
        </>
      ) : null}
    </LabFrame>
  );
}

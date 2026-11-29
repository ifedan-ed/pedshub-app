// The lab's slider models, as the website's /lab/cardiology/models.
import { LabFrame } from "@/components/lab/LabFrame";
import { LabHeading, LinkList } from "@/components/lab/LabParts";
import { useKit } from "@/lib/lab/hooks";

export default function Models() {
  const { value: kit, failed } = useKit();
  return (
    <LabFrame title="Cardiology lab" loading={!kit} failed={failed}>
      {kit ? (
        <>
          <LabHeading>Models</LabHeading>
          <LinkList label="Models" items={kit.models.models.map((m) => ({ key: m.id, label: m.title, href: `/lab/cardiology/models/${m.id}` }))} />
        </>
      ) : null}
    </LabFrame>
  );
}

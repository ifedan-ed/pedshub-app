// The ECG half of the cardiology lab, as the website's EcgLabPage:
// /lab/ecg/<section>/<entry>/<ecg>, the section normal, lesions, rhythms or
// practice; the entry an age band, lesion, rhythm or exercise; the ECG one of
// the entry's traces where it has several. A part left out means the first;
// a part that names nothing says so rather than showing something else.
//
// Three layers kept apart, as on the website: the data (@lab/ecglab/data,
// each file loaded when its section opens), the drawer (@lab/ecg) and this
// screen, which picks and shows. Which entry an address names, the facts and
// the normal-values table are @lab/ecglab/browse.
import { useMemo } from "react";
import { Text, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { twelveLead, type Ecg } from "@lab/ecg";
import { SECTIONS, bandRows, entriesOf, facts, isSection, lesionLinks, pick, type SectionId } from "@lab/ecglab/browse";
import type { Band, Exercise, Lesion, NormalData, RhythmEntry } from "@lab/ecglab/data";

import { EcgPaper } from "@/components/lab/EcgPaper";
import { EcgPractice } from "@/components/lab/EcgPractice";
import { LabFrame } from "@/components/lab/LabFrame";
import { ChipRow, Closed, Facts, LabChip, LabError, LabHeading, LinkList, useLabStyles } from "@/components/lab/LabParts";
import { LabPicker } from "@/components/lab/LabPicker";
import { useEcgSection, useKit, useLabThemes } from "@/lib/lab/hooks";
import { articleHref, ecgHref, explorerHref } from "@/lib/lab/links";

const PICKER: Record<SectionId, string> = { normal: "Age", lesions: "Lesion", rhythms: "Rhythm", practice: "Exercise" };

/** The trace of a non-practice ECG: the 12-lead page with its rhythm strip, laid out once per ECG. */
function Trace({ ecg }: { ecg: Ecg }) {
  const { ecg: theme } = useLabThemes();
  const drawing = useMemo(() => twelveLead(ecg), [ecg]);
  return <EcgPaper drawing={drawing} theme={theme} label={ecg.title} />;
}

function Sources({ items, note, chosen }: { items: readonly string[]; note?: string; chosen?: string }) {
  const lab = useLabStyles();
  if (!items.length && !note && !chosen) return null;
  return (
    <Closed title="Sources">
      {items.map((s) => <Text key={s} style={lab.small}>{s}</Text>)}
      {chosen ? <Text style={lab.small}>{chosen}</Text> : null}
      {note ? <Text style={lab.small}>{note}</Text> : null}
    </Closed>
  );
}

function NormalBody({ band, general }: { band: Band; general: NormalData["general"] }) {
  const lab = useLabStyles();
  const notes = [band.qrs_axis_deg.note, band.pr_ms.note, band.qtc_ms.note].filter(Boolean).join(" ");
  return (
    <>
      <LabHeading>Normal for {band.age}</LabHeading>
      <Facts rows={bandRows(band)} testID="ecg-normal-values" />
      <Sources items={[band.source, band.v1.t_wave.source]} note={notes} chosen={band.typical_ecg.chosen} />
      <Closed title="At every age">
        {Object.entries(general).map(([k, g]) => <Text key={k} style={lab.body}>• {g.text}</Text>)}
        {Object.entries(general).map(([k, g]) => <Text key={`${k}-s`} style={lab.small}>{g.source}</Text>)}
      </Closed>
    </>
  );
}

function Findings({ items }: { items: readonly { text: string; why?: string }[] }) {
  const lab = useLabStyles();
  return (
    <View style={lab.card}>
      {items.map((f) => (
        <View key={f.text} style={{ gap: 2 }}>
          <Text style={lab.body}>• {f.text}</Text>
          {f.why ? <Text style={lab.small}>{f.why}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function LesionBody({ entry, ecg, groups, titles }: { entry: Lesion; ecg: Ecg; groups: readonly { entries: { lesion: string; title: string }[] }[]; titles: Record<string, string> }) {
  const lab = useLabStyles();
  const links = lesionLinks(entry, { index: { groups: [...groups] }, articles: { titles } });
  const items = [
    ...links.hearts.map((h) => ({ key: h.name, label: h.title, href: explorerHref(h.name) })),
    ...(links.article ? [{ key: "article", label: links.article.title || "Article", href: articleHref(links.article.id) }] : []),
  ];
  return (
    <>
      <LinkList label="Linked" items={items} />
      <Findings items={entry.findings.map((f) => ({ text: f.finding, why: f.why }))} />
      {entry.note ? <Text style={lab.small}>{entry.note}</Text> : null}
      <Sources items={[...new Set(entry.findings.map((f) => f.source))]} chosen={ecg.chosen} />
    </>
  );
}

function RhythmBody({ entry, ecg }: { entry: RhythmEntry; ecg: Ecg }) {
  const lab = useLabStyles();
  return (
    <>
      <Findings items={entry.recognition.map((r) => ({ text: r }))} />
      <LabHeading>Why</LabHeading>
      <Text style={lab.body}>{entry.why}</Text>
      <LabHeading>Management</LabHeading>
      <Text style={lab.body}>{entry.management}</Text>
      {/* A note is teaching text (the data keeps provenance in sources.md). */}
      {entry.note ? <Text style={lab.small}>{entry.note}</Text> : null}
      <Sources items={entry.sources} chosen={ecg.chosen} />
    </>
  );
}

export default function EcgLab() {
  const lab = useLabStyles();
  const { path } = useLocalSearchParams<{ path?: string[] | string }>();
  const parts = Array.isArray(path) ? path : path ? [path] : [];
  const [rawSection, entryId, ecgId] = parts;
  const section = rawSection === undefined ? "normal" : rawSection;
  const known = isSection(section);
  const { value: data, failed } = useEcgSection(known ? section : null);
  // The lesions link to the explorer's hearts and the articles: the kit has both.
  const { value: kit, failed: kitFailed } = useKit(known && section === "lesions");
  const { ecg: theme } = useLabThemes();
  const entries = useMemo(() => (known ? entriesOf(section, data) : []), [known, section, data]);
  const { entry, ecg, missing } = pick(entries, entryId, (e) => e.ecgs, ecgId);
  const loading = known && (!data || (section === "lesions" && !kit)) && !failed && !kitFailed;
  const open = (href: string) => router.replace(href as Href);

  return (
    <LabFrame title="ECG lab" loading={loading} failed={failed || kitFailed}>
      <ChipRow label="Sections">
        {SECTIONS.map((s) => <LabChip key={s.id} label={s.title} on={s.id === section} onPress={() => open(ecgHref(s.id))} />)}
      </ChipRow>
      {!known ? <LabError message={`No section called “${section}”.`} /> : null}
      {missing ? <LabError message={`Nothing called “${missing}” here.`} /> : null}
      {known && entry ? (
        <>
          <LabPicker title={PICKER[section]} current={entry.id} rows={entries.map((x) => ({ key: x.id, label: x.title }))}
            onPick={(k) => open(ecgHref(section, k))} testID="ecg-picker" />
          {entry.ecgs.length > 1 ? (
            <ChipRow label="ECG">
              {entry.ecgs.map((x) => <LabChip key={x.id} label={x.title} on={x.id === ecg?.id} onPress={() => open(ecgHref(section, entry.id, x.id))} />)}
            </ChipRow>
          ) : null}
        </>
      ) : null}
      {entry && ecg && section === "practice" ? <EcgPractice key={entry.id} exercise={entry as unknown as Exercise} theme={theme} /> : null}
      {entry && ecg && known && section !== "practice" ? (
        <>
          <Text style={lab.title}>{ecg.title}</Text>
          <Trace ecg={ecg} />
          <LabHeading>This trace</LabHeading>
          <Facts rows={facts(ecg)} testID="ecg-facts" />
          {section === "normal" ? <NormalBody band={entry as unknown as Band} general={(data as NormalData).general} /> : null}
          {section === "lesions" && kit ? <LesionBody entry={entry as unknown as Lesion} ecg={ecg} groups={kit.groups} titles={kit.articleTitles} /> : null}
          {section === "rhythms" ? <RhythmBody entry={entry as unknown as RhythmEntry} ecg={ecg} /> : null}
        </>
      ) : null}
    </LabFrame>
  );
}

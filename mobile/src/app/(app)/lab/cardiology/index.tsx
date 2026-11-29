// The cardiology lab's circulation explorer, as the website's
// (/lab/cardiology, CardiologyLabPage): pick a heart, switch arrows,
// saturations, pressures and names, tap a part for what the data says about
// it, step through its stages, open its operations, the slider models that
// drive it and its article. The library's Labs list (frontend/src/lab/
// labs.js) opens it. The drawer and the explorer's logic are the website's
// own (@lab, metro.config.js); this screen only holds the choices.
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { ALL_LAYERS, type Layers } from "@lab/heart";
import { findEntry, pickRows, pressureText, selectionIds, stagesOf } from "@lab/cardiology/explorer";

import { Icon } from "@/components/Icon";
import { HeartDrawing } from "@/components/lab/HeartDrawing";
import { LabFrame } from "@/components/lab/LabFrame";
import { ChipRow, Closed, LabChip, LabError, LabHeading, LinkList, useLabStyles } from "@/components/lab/LabParts";
import { LabPicker } from "@/components/lab/LabPicker";
import { tap } from "@/components/ui";
import { builtHeart } from "@/lib/lab/built";
import { useKit, useLabThemes } from "@/lib/lab/hooks";
import { BLOOD_NAMES, LAYER_SWITCHES, bloodColour } from "@/lib/lab/labels";
import { articleHref, modelHref, operationHref } from "@/lib/lab/links";
import { makeStyles, useColors } from "@/lib/theme";

const DEFAULT_HEART = "normal";

export default function CardiologyLab() {
  const colors = useColors();
  const lab = useLabStyles();
  const st = useStyles();
  const { heart } = useLocalSearchParams<{ heart?: string }>();
  const name = heart || DEFAULT_HEART;
  const { value: kit, failed } = useKit();
  const { heart: theme } = useLabThemes();
  const [layers, setLayers] = useState<Layers>(ALL_LAYERS);
  // The selection belongs to the heart it was made on: a new heart starts
  // without one, since the old part may not be in it.
  const [selection, setSelection] = useState<{ heart: string; id: string } | null>(null);
  const selected = selection?.heart === name ? selection.id : null;

  const found = useMemo(() => (kit ? findEntry(kit.groups, name) : null), [kit, name]);
  // An error in the data is shown, never drawn round (as on the website).
  const built = useMemo(() => {
    if (!kit || !found) return { drawing: null, error: null as Error | null };
    try {
      return { drawing: builtHeart(kit, name), error: null };
    } catch (error) {
      return { drawing: null, error: error as Error };
    }
  }, [kit, found, name]);
  const drawing = built.drawing;

  const part = drawing && selected ? drawing.parts.find((p) => p.id === selected) || null : null;
  const keep = useMemo(() => selectionIds(part), [part]);
  const features = drawing ? drawing.parts.filter((p) => p.type === "feature") : [];
  const stages = kit && found ? stagesOf(found.group, kit.lesions, name) : [];
  const entry = found?.entry;
  const ops = kit && entry ? entry.operations.map((id) => kit.operations.operations.find((o) => o.id === id)!) : [];
  const models = kit && entry ? entry.models.map((id) => kit.models.models.find((m) => m.id === id)!) : [];
  const rows = useMemo(() => (kit ? kit.groups.flatMap((g) => pickRows(g, kit.lesions, kit.articleTitles)
    .map((r) => ({ key: r.name, label: r.label, depth: r.depth, group: g.title }))) : []), [kit]);
  // Stable between taps, so the drawing (memo) is not redrawn for nothing.
  const pick = useCallback((id: string) => setSelection(selected === id ? null : { heart: name, id }), [selected, name]);
  const open = (lesion: string) => router.setParams({ heart: lesion });

  return (
    <LabFrame title="Cardiology lab" loading={!kit} failed={failed}>
      {kit ? (
        <>
          <LabPicker title="Heart" current={found ? name : null} rows={rows} onPick={open} testID="lab-heart-picker" />

          {!found ? <LabError message={`No heart called “${name}”.`} /> : built.error ? (
            <LabError message={`This heart could not be drawn: ${built.error.message}`} />
          ) : drawing ? (
            <>
              <ChipRow label="Show">
                {LAYER_SWITCHES.map(([key, label]) => (
                  <LabChip key={key} label={label} on={layers[key]} onPress={() => setLayers((l) => ({ ...l, [key]: !l[key] }))} />
                ))}
              </ChipRow>

              <View style={lab.figure}>
                <HeartDrawing drawing={drawing} theme={theme} layers={layers} keep={keep} onPick={pick} />
              </View>

              <Text style={lab.title}>{drawing.title}</Text>

              {part ? (
                <View style={lab.card} accessibilityLiveRegion="polite" testID="lab-part">
                  <View style={st.partHead}>
                    <Text style={st.partTitle}>{part.title}</Text>
                    {part.type !== "feature" && part.label !== part.title ? <Text style={st.tag}>{part.label}</Text> : null}
                    <Pressable onPress={() => setSelection(null)} style={st.clear} accessibilityRole="button" accessibilityLabel="Clear selection">
                      <Icon name="x" size={18} color={colors.muted} />
                    </Pressable>
                  </View>
                  {part.blood.length ? (
                    <View style={st.blood}>
                      {part.blood.map((k) => (
                        <View key={k} style={st.bloodItem}>
                          <View style={[st.swatch, { backgroundColor: bloodColour(theme, k) }]} />
                          <Text style={lab.body}>{BLOOD_NAMES[k]}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  {part.sat ? <Text style={lab.body}><Text style={st.dt}>Saturation </Text>{part.sat}</Text> : null}
                  {part.p ? <Text style={lab.body}><Text style={st.dt}>Pressure </Text>{pressureText(part.p)}</Text> : null}
                  {part.note ? <Text style={lab.body}>{part.note}</Text> : null}
                </View>
              ) : null}

              {features.length ? (
                <ChipRow label="Features">
                  {features.map((f) => <LabChip key={f.id} label={f.title} on={selected === f.id} onPress={() => pick(f.id)} />)}
                </ChipRow>
              ) : null}

              {stages.length ? (
                <View style={lab.card} accessibilityLabel="Stages">
                  {stages.map((s, i) => (
                    <Pressable key={s.name} disabled={s.name === name} onPress={() => { tap(); open(s.name); }}
                      style={[st.stage, i > 0 && st.stageLine]} accessibilityRole="button" accessibilityState={{ selected: s.name === name }}>
                      <Text style={st.stageNo}>{i + 1}</Text>
                      <Text style={[st.stageText, s.name === name && st.stageHere]}>{s.title}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {ops.length ? (
                <>
                  <LabHeading>Operations</LabHeading>
                  <LinkList label="Operations" items={ops.map((o) => ({ key: o.id, label: o.title, href: operationHref(o.id) }))} />
                </>
              ) : null}
              {models.length ? (
                <>
                  <LabHeading>Models</LabHeading>
                  <LinkList label="Models" items={models.map((m) => ({ key: m.id, label: m.title, href: modelHref(m, name) }))} />
                </>
              ) : null}

              {entry?.article !== undefined && kit.articleTitles[String(entry.article)] ? (
                <Pressable onPress={() => router.push(articleHref(entry.article!) as Href)} style={st.row} accessibilityRole="link">
                  <Icon name="book" size={22} color={colors.primary} />
                  <Text style={st.rowText}>{kit.articleTitles[String(entry.article)]}</Text>
                  <Icon name="right" size={18} color={colors.subtle} />
                </Pressable>
              ) : null}

              {drawing.sources.length ? (
                // Keyed on the heart: a new heart starts with its sources closed.
                <Closed key={name} title="Sources">
                  {drawing.sources.map((s) => <Text key={s} style={lab.small}>{s}</Text>)}
                </Closed>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
    </LabFrame>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  partHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  partTitle: { flex: 1, color: colors.text, fontSize: 17, fontWeight: "800" },
  tag: { color: colors.muted, fontSize: 13, fontWeight: "700", borderWidth: 1, borderColor: colors.border, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  clear: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  blood: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  bloodItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  dt: { color: colors.muted, fontSize: 14, fontWeight: "700" },
  stage: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  stageLine: { borderTopWidth: 1, borderTopColor: colors.line },
  stageNo: { width: 22, color: colors.subtle, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  stageText: { flex: 1, color: colors.primary, fontSize: 15, fontWeight: "600" },
  stageHere: { color: colors.text, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingVertical: 13, paddingHorizontal: 14, minHeight: 48 },
  rowText: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "700" },
}));

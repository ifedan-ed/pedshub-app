// The rest of the cardiology lab in the app: every operation step, every
// model at its start on every heart it drives, every ECG and every case step
// drawn through the app's own mappings (src/lib/lab: drawing.ts for hearts,
// ecgDrawing.ts for ECGs, figure.ts for the static figures, read by
// react-native-svg's own parser), so a tag or attribute the app does not
// draw fails here rather than drawing nothing on a phone. And the answer
// hiding of the bedside cases on every case's first step, the addresses
// and the screens each address needs. The data and logic are the website's
// own files (../frontend/src/lab).
require('./ts-hook.cjs');
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const LAB = path.join(__dirname, '..', '..', 'frontend', 'src', 'lab');
const KIT = path.join(LAB, 'cardiology', 'kit');
const json = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const folder = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => `./${f}`);

const { ALL_LAYERS, LIGHT, DARK } = require('@lab/heart');
const { applyBinding, evaluate, startInputs, boundLesions, bindingFor, curvePanels, curvePoints, usedInputs, controls, controlKind } = require('@lab/cardiology/models');
const { panelLayout, markerX } = require('@lab/cardiology/curve');
const { NEUTRAL, ecgIndex, modelStart, revealed, stateKind } = require('@lab/cardiology/cases');
const { twelveLead, ECG_LIGHT, ECG_DARK } = require('@lab/ecg');
const { markShapes, caliperTap, NO_CALIPERS } = require('@lab/ecglab/view');
const { entriesOf, SECTIONS } = require('@lab/ecglab/browse');
const { svgNodes, TAGS } = require('../src/lib/lab/drawing.ts');
const { ecgNodes, markNodes, caliperNodes, ECG_TAGS, ECG_PROPS, ptPerMm, MIN_PT_PER_MM, MAX_PT_PER_MM } = require('../src/lib/lab/ecgDrawing.ts');
const { figureXml, figureAspect } = require('../src/lib/lab/figure.ts');
const { byStem, joinNames } = require('../src/lib/lab/kitFiles.ts');
const { builtHeart, resolvedLesion, stepHeart, stepLesions } = require('../src/lib/lab/built.ts');
const { caseNames, shownDrawing, shownEcg, shownFigure } = require('../src/lib/lab/casePicture.ts');
const links = require('../src/lib/lab/links.ts');
const { parseXml } = require('./rn-svg.cjs');

// The kit as lib/lab/kit.ts builds it in Metro, read from the same files.
const load = (dir) => byStem(folder(dir), (k) => json(dir, k));
const lesions = joinNames(load(path.join(KIT, 'lesions')), load(path.join(KIT, 'steps')), 'steps/');
const kit = {
  lesions,
  figures: load(path.join(KIT, 'figures')),
  geometry: json(KIT, 'geometry.json'),
  groups: json(KIT, 'index.json').groups,
  operations: json(KIT, 'operations.json'),
  models: json(KIT, 'models.json'),
  articleTitles: json(KIT, 'articles.json').titles,
  lesionSource: (n) => lesions[n],
};
const cases = json(KIT, 'cases.json');
const ecgFiles = {
  normal: json(LAB, 'ecglab', 'data', 'normal-by-age.json'),
  lesions: json(LAB, 'ecglab', 'data', 'lesions.json'),
  rhythms: json(LAB, 'ecglab', 'data', 'rhythms.json'),
  practice: json(LAB, 'ecglab', 'data', 'practice.json'),
};
const ecgs = ecgIndex(ecgFiles);

/** A heart through the app's mapping: every element mapped, every colour a colour, every tap a part. */
function checkHeart(drawing, label, theme = LIGHT, keep = []) {
  const nodes = svgNodes(drawing, theme, ALL_LAYERS, keep);
  assert.equal(nodes.length, drawing.elements.length, label);
  const parts = new Set(drawing.parts.map((p) => p.id));
  for (const n of nodes) {
    assert.ok(TAGS.includes(n.tag), `${label}: <${n.tag}>`);
    for (const k of ['fill', 'stroke']) {
      if (k in n.props) assert.match(String(n.props[k]), /^(#[0-9a-f]{3,8}|none|white|black)$/i, `${label}: ${k}=${n.props[k]}`);
    }
    if (n.part) assert.ok(parts.has(n.part), `${label}: ${n.part} is not a part`);
  }
  return nodes;
}

/** An ECG through the app's mapping, at the narrowest and widest scale. */
function checkEcg(drawing, label, theme = ECG_LIGHT) {
  for (const pt of [MIN_PT_PER_MM, MAX_PT_PER_MM]) {
    const nodes = ecgNodes(drawing, theme, pt, 'system-ui');
    assert.equal(nodes.filter((n) => n.key.startsWith('run')).length, drawing.runs.length, label);
    assert.equal(nodes.filter((n) => n.tag === 'text').length, drawing.labels.length, label);
    for (const n of nodes) {
      assert.ok(ECG_TAGS.includes(n.tag), `${label}: <${n.tag}>`);
      for (const [k, v] of Object.entries(n.props)) {
        assert.ok(ECG_PROPS.has(k), `${label}: ${k}`);
        if (typeof v === 'number') assert.ok(Number.isFinite(v), `${label}: ${k}=${v}`);
      }
    }
  }
}

// react-native-svg's drawn tags (xmlTags.ts); <title> and <desc> it leaves
// out, which the figures carry for a screen reader only.
const RN_SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polygon', 'polyline', 'text', 'tspan']);
const RN_SVG_PROPS = new Set(['xmlns', 'viewBox', 'role', 'ariaLabel', 'style', 'fontFamily', 'd', 'fill', 'stroke', 'strokeWidth', 'strokeDasharray',
  'strokeLinecap', 'strokeLinejoin', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'points', 'fontSize', 'fontWeight', 'textAnchor']);
function checkFigure(fig, theme, web, label) {
  const ast = parseXml(figureXml(fig, theme, web));
  assert.ok(ast && ast.tag === 'svg', `${label}: nothing parsed`);
  const walk = (node) => {
    if (typeof node !== 'object') return;
    if (node.tag === 'title' || node.tag === 'desc') return;
    assert.ok(RN_SVG_TAGS.has(node.tag), `${label}: <${node.tag}>`);
    for (const k of Object.keys(node.props)) assert.ok(RN_SVG_PROPS.has(k), `${label}: ${k}`);
    if (!web) assert.ok(!('fontFamily' in node.props), `${label}: a CSS font stack on a phone`);
    node.children.forEach(walk);
  };
  walk(ast);
  assert.ok(figureAspect(fig) > 0);
}

describe('every operation step draws in the app', () => {
  for (const op of kit.operations.operations) {
    test(op.id, () => {
      const printed = stepLesions(kit, op);
      assert.equal(printed.length, op.steps.length);
      op.steps.forEach((step, i) => {
        const label = `${op.id} step ${i + 1}`;
        const view = stepHeart(kit, step);
        if (view.drawing) {
          checkHeart(view.drawing, label, LIGHT, view.keep);
          checkHeart(view.drawing, label, DARK, view.keep);
          // The same objects on every visit, so the drawing's memo holds.
          assert.equal(stepHeart(kit, step), view);
        }
        if (step.figure) for (const [t, web] of [[LIGHT, false], [DARK, true]]) checkFigure(kit.figures[step.figure], t, web, label);
        assert.ok(view.drawing || step.figure || step.lesion === null, `${label}: nothing to draw`);
      });
    });
  }
  test('every stage path draws each stage and its choices', () => {
    for (const p of kit.operations.paths) {
      for (const name of new Set([...p.lesions, ...Object.values(p.branches || {}).flat()])) {
        if (kit.lesions[name]) checkHeart(builtHeart(kit, name), `${p.id}: ${name}`);
      }
    }
  });
});

describe('every model draws at its start on every heart it drives', () => {
  for (const model of kit.models.models) {
    for (const lesion of boundLesions(model)) {
      test(`${model.id} on ${lesion}`, () => {
        const binding = bindingFor(model, lesion);
        const start = startInputs(model, binding);
        const values = evaluate(model, start);
        const bound = applyBinding(model, binding, values, (n) => resolvedLesion(kit, n));
        const { buildHeart } = require('@lab/heart');
        checkHeart(buildHeart(bound.lesion, kit.geometry), `${model.id}/${lesion}`);
        // Every control the screen shows is one it can draw: a slider has a step.
        for (const input of controls(model).filter((i) => usedInputs(model, binding).has(i.name))) {
          if (controlKind(input) === 'slider') assert.ok(input.step > 0, `${model.id}: ${input.name} has no step`);
        }
      });
    }
  }
  test('the mixing curve lays out inside its box, its band shaded, its marker at the slider', () => {
    const mixing = kit.models.models.find((m) => m.curve);
    const c = mixing.curve;
    const start = startInputs(mixing, bindingFor(mixing, boundLesions(mixing)[0]));
    const points = curvePoints(mixing, start);
    const layouts = curvePanels(mixing).map((p) => panelLayout(points, p.lines, p.bands, c.from, c.to));
    assert.ok(layouts.some((l) => l.bands.length && l.bands[0].height > 0));
    for (const l of layouts) {
      const at = markerX(l, start[c.x]);
      assert.ok(at >= l.left && at <= l.right);
      for (const line of l.lines) for (const xy of line.points.split(' ')) assert.ok(xy.split(',').map(Number).every(Number.isFinite));
    }
  });
});

describe('every ECG draws in the app', () => {
  test('there are ECGs in all four files', () => assert.ok(ecgs.size > 40, `only ${ecgs.size}`));
  for (const [id, ecg] of ecgs) {
    test(id, () => {
      const page = twelveLead(ecg);
      checkEcg(page, id);
      checkEcg(page, id, ECG_DARK);
    });
  }
  test('every section lists its entries, each with an ECG', () => {
    for (const s of SECTIONS) {
      const entries = entriesOf(s.id, ecgFiles[s.id === 'normal' ? 'normal' : s.id]);
      assert.ok(entries.length > 0, s.id);
      for (const e of entries) assert.ok(e.ecgs.length > 0, `${s.id}/${e.id}`);
    }
  });
  test('the practice overlay: the worked marks and the calipers map, at both scales', () => {
    for (const x of ecgFiles.practice.exercises) {
      const page = twelveLead(x.ecg);
      const marks = x.questions.flatMap((q) => q.measure || []);
      const c = caliperTap(caliperTap(NO_CALIPERS, 400), 1000);
      for (const pt of [MIN_PT_PER_MM, MAX_PT_PER_MM]) {
        for (const n of [...markNodes(markShapes(page, marks), '#1d8a4e', pt), ...caliperNodes(page, c, '#1f6fb2', pt)]) {
          assert.ok(ECG_TAGS.includes(n.tag), n.tag);
          for (const [k, v] of Object.entries(n.props)) {
            assert.ok(ECG_PROPS.has(k), `${x.id}: ${k}`);
            if (typeof v === 'number') assert.ok(Number.isFinite(v), `${x.id}: ${k}`);
          }
        }
      }
    }
  });
  test('the scale stays between 4 and 6 points a millimetre', () => {
    const page = twelveLead(ecgs.values().next().value);
    assert.equal(ptPerMm(page, 300), MIN_PT_PER_MM);
    assert.equal(ptPerMm(page, 5000), MAX_PT_PER_MM);
    assert.equal(ptPerMm(page, 0), MIN_PT_PER_MM);
  });
});

/** Every string a learner could read of a step's picture: the names shown and the drawing's own title, description and words. */
function readable(c, i, isRevealed) {
  const state = c.steps[i].state;
  const out = [];
  const heart = (d) => {
    const shown = shownDrawing(d, isRevealed);
    out.push(shown.title, shown.alt);
    for (const n of svgNodes(shown, LIGHT, ALL_LAYERS)) if (n.text) out.push(n.text);
  };
  let title = null;
  let ecg = null;
  switch (stateKind(state)) {
    case 'lesion': { const d = builtHeart(kit, state.lesion); title = d.title; heart(d); break; }
    case 'model': {
      const model = kit.models.models.find((m) => m.id === state.model);
      const { binding, inputs } = modelStart(model, state);
      const bound = applyBinding(model, binding, evaluate(model, inputs), (n) => resolvedLesion(kit, n));
      const d = require('@lab/heart').buildHeart(bound.lesion, kit.geometry);
      title = d.title;
      heart(d);
      if (isRevealed) out.push(model.title);
      break;
    }
    case 'ecg': {
      ecg = ecgs.get(state.ecg);
      const shown = shownEcg(ecg, isRevealed);
      const page = twelveLead(shown);
      out.push(page.title);
      for (const n of ecgNodes(page, ECG_LIGHT, 4)) if (n.text) out.push(n.text);
      break;
    }
    case 'operation': {
      const op = kit.operations.operations.find((o) => o.id === state.operation);
      const step = op.steps[state.step];
      if (step.lesion) heart(builtHeart(kit, step.lesion));
      if (step.figure) {
        const fig = shownFigure(kit.figures[step.figure], isRevealed);
        out.push(JSON.stringify(parseXml(figureXml(fig, LIGHT, false)), (k, v) => (k === 'parent' || k === 'Tag' ? undefined : v)));
      }
      break;
    }
  }
  out.push(JSON.stringify(caseNames(kit, state, isRevealed, title, ecg)));
  return out.join('\n');
}

/** The names a step's picture would give away (the website's page test's namesOf). */
function namesOf(state) {
  switch (stateKind(state)) {
    case 'lesion': return [lesions[state.lesion].title];
    case 'model': {
      const model = kit.models.models.find((m) => m.id === state.model);
      const binding = model.bindings.find((b) => b.lesion === state.lesion);
      return [model.title, binding.title || lesions[state.lesion].title];
    }
    case 'ecg': return [ecgs.get(state.ecg).title];
    case 'operation': return [kit.operations.operations.find((o) => o.id === state.operation).title];
  }
}

describe('the bedside cases', () => {
  test('there are cases', () => assert.ok(cases.cases.length >= 8));
  for (const c of cases.cases) {
    test(`${c.id}: the first step names nothing of its picture until answered`, () => {
      const answers = {};
      assert.equal(revealed(c, 0, answers), false);
      const before = readable(c, 0, false);
      for (const n of namesOf(c.steps[0].state)) assert.ok(!before.includes(n), `${c.id}: "${n}" before answering`);
      const all = { 0: Object.fromEntries(c.steps[0].questions.map((_, j) => [j, 0])) };
      assert.equal(revealed(c, 0, all), true);
      const after = readable(c, 0, true);
      for (const n of namesOf(c.steps[0].state)) assert.ok(after.includes(n), `${c.id}: "${n}" after answering`);
    });
    test(`${c.id}: every step draws through the app's mappings`, () => {
      c.steps.forEach((s, i) => {
        const label = `${c.id} step ${i + 1}`;
        const state = s.state;
        switch (stateKind(state)) {
          case 'lesion': checkHeart(shownDrawing(builtHeart(kit, state.lesion), false), label); break;
          case 'model': {
            const model = kit.models.models.find((m) => m.id === state.model);
            const { binding, inputs } = modelStart(model, state);
            const bound = applyBinding(model, binding, evaluate(model, inputs), (n) => resolvedLesion(kit, n));
            checkHeart(require('@lab/heart').buildHeart(bound.lesion, kit.geometry), label);
            break;
          }
          case 'ecg': assert.ok(ecgs.has(state.ecg), `${label}: no ECG ${state.ecg}`); checkEcg(twelveLead(shownEcg(ecgs.get(state.ecg), false)), label); break;
          case 'operation': {
            const op = kit.operations.operations.find((o) => o.id === state.operation);
            const view = stepHeart(kit, op.steps[state.step]);
            if (view.drawing) checkHeart(view.drawing, label, LIGHT, view.keep);
            if (op.steps[state.step].figure) checkFigure(shownFigure(kit.figures[op.steps[state.step].figure], false), LIGHT, false, label);
            break;
          }
        }
        for (const q of s.questions) assert.ok(q.answer >= 0 && q.answer < q.choices.length, `${label}: answer out of range`);
      });
    });
  }
});

describe('the addresses', () => {
  const app = path.join(__dirname, '..', 'src', 'app', '(app)');
  const screen = (...p) => fs.existsSync(path.join(app, ...p));
  test('each section and screen the lab links to exists', () => {
    for (const s of links.SECTIONS) {
      const base = s.href.replace(/^\//, '');
      assert.ok(screen(`${base}.tsx`) || screen(base, 'index.tsx'), s.href);
    }
    for (const p of [['lab', 'cardiology', 'operations', '[id].tsx'], ['lab', 'cardiology', 'paths', '[id].tsx'], ['lab', 'cardiology', 'models', '[id].tsx'],
      ['lab', 'cardiology', 'cases', '[id].tsx'], ['lab', 'ecg', '[...path].tsx'], ['article', '[ref].tsx']]) assert.ok(screen(...p), p.join('/'));
  });
  test('a section owns its own addresses', () => {
    assert.equal(links.sectionOf('/lab/cardiology'), '/lab/cardiology');
    assert.equal(links.sectionOf('/lab/cardiology/paths/fontan'), '/lab/cardiology/operations');
    assert.equal(links.sectionOf('/lab/cardiology/models/mixing'), '/lab/cardiology/models');
    assert.equal(links.sectionOf('/lab/cardiology/cases/tet-spell'), '/lab/cardiology/cases');
    assert.equal(links.sectionOf('/lab/ecg/practice/practice-01'), '/lab/ecg');
  });
  test('a model opens on the heart in view only where it drives it', () => {
    const mixing = kit.models.models.find((m) => m.id === 'mixing');
    const driven = boundLesions(mixing)[0];
    assert.equal(links.modelHref(mixing, driven), `/lab/cardiology/models/mixing?heart=${encodeURIComponent(driven)}`);
    assert.equal(links.modelHref(mixing, 'normal'), '/lab/cardiology/models/mixing');
    assert.equal(links.ecgHref('rhythms', 'long-qt', 'lqt2-14y'), '/lab/ecg/rhythms/long-qt/lqt2-14y');
    assert.equal(links.operationHref('norwood', 3), '/lab/cardiology/operations/norwood?step=3');
  });
  test('the neutral names stand in until a step is answered', () => {
    const d = builtHeart(kit, 'normal');
    assert.deepEqual([shownDrawing(d, false).title, shownDrawing(d, false).alt], [NEUTRAL.heart.title, NEUTRAL.heart.alt]);
    assert.equal(shownDrawing(d, true), d);
  });
});

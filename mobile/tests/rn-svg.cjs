// react-native-svg's own XML parser (src/xml.tsx `parse`), and SvgCss's
// (`parse` with css.tsx's `inlineStyles`), run in Node: what SvgXml and
// SvgCss do with a drawing's text before anything is drawn. A drawing they
// can't parse draws nothing on the phone. Only the parser is taken from the
// library's source (the components need a phone); nothing of it is changed.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const lib = path.join(__dirname, '..', 'node_modules', 'react-native-svg');
const src = fs.readFileSync(path.join(lib, 'src', 'xml.tsx'), 'utf8');

// From the helpers above `parse` to the end of the file, without the
// components and their tags (the parser only names them).
const from = src.indexOf('const upperCase');
if (from < 0 || !src.includes('export function parse(')) throw new Error('react-native-svg: parse not where it was');
const body = src.slice(from)
  .replace(/export function getStyle[\s\S]*?\nfunction repeat/, 'function getStyle() { return {}; }\nfunction repeat')
  .replace(/export \{ tags \};/, '')
  .replace(/export /g, '');
const js = ts.transpileModule(`const tags = {}; const missingTag = null; const astToReact = (x) => x;\n${body}`,
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, fileName: 'xml.ts' }).outputText;
const holder = { exports: {} };
new Function('module', 'exports', 'require', `${js}\nmodule.exports = { parse, camelCase };`)(holder, holder.exports, require);
const { parse, camelCase } = holder.exports;

// css.js needs react-native-svg itself only for `parse` and the component
// classes it extends; it is given the parser above.
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'react-native-svg' && parent && parent.filename.includes(`${path.sep}css${path.sep}`)) {
    return { parse, camelCase, SvgXml: () => null, SvgUri: () => null, SvgAst: () => null, fetchText: async () => '' };
  }
  return load.call(this, request, parent, isMain);
};
let inlineStyles;
try {
  ({ inlineStyles } = require(path.join(lib, 'lib', 'commonjs', 'css', 'css.js')));
} finally {
  Module._load = load;
}

/** The tree SvgXml draws from (null: nothing drawn). */
const parseXml = (xml) => parse(xml);
/** The tree SvgCss draws from, its <style> rules put on the elements. */
const parseCss = (xml) => parse(xml, inlineStyles);

module.exports = { parseXml, parseCss };

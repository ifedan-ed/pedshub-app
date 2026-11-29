// Lets the tests require the app's TypeScript (src/lib) directly: each .ts
// file is compiled to CommonJS by the TypeScript compiler as it is loaded,
// and an import without an extension finds the .ts file.
const fs = require('fs');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const out = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  module._compile(out.outputText, filename);
};

// The app's import aliases (tsconfig.json "paths": `@/…` for src, `@lab/…`
// for the website's labs), read from tsconfig.json so the tests resolve
// exactly what Metro and the type-checker do.
const path = require('path');
const Module = require('module');
const { paths } = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tsconfig.json'), 'utf8')).compilerOptions;
const aliases = Object.entries(paths).map(([from, [to]]) => [from.replace(/\*$/, ''), path.join(__dirname, '..', to.replace(/\*$/, ''))]);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  const hit = aliases.find(([from]) => request.startsWith(from));
  return resolve.call(this, hit ? hit[1] + request.slice(hit[0].length) : request, ...rest);
};

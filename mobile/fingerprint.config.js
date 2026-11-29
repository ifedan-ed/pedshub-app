// What calls for a new native build (the runtime version over-the-air updates
// are matched on): everything Expo counts by default, less three inputs that
// never touch native code:
// - package.json's scripts (test and tooling commands);
// - .gitignore (SourceSkips.GitIgnore);
// - eas.json (ignorePaths), which says how EAS builds, not what is built.
// Until Listen's build (feat/app-listen; mobile/RELEASING.md section 1, "The
// lasting fix") eas.json and .gitignore still counted, so a change to either
// alone stranded installed phones on their last update, and
// `npm run update:safe` had to put the build's copies back while it
// published. Leaving them out changes the runtime itself, which is why it
// went in only together with a new native build (the Listen module and
// UIBackgroundModes needed one anyway).
/** @type {import('expo/fingerprint').Config} */
const { SourceSkips } = require('expo/fingerprint');

module.exports = {
  sourceSkips: SourceSkips.PackageJsonScriptsAll | SourceSkips.GitIgnore,
  ignorePaths: ['eas.json'],
};

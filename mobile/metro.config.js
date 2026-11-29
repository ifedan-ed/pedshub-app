// Metro's settings: Expo's own, plus one folder outside the app.
//
// The labs are the website's code (../frontend/src/lab): the heart drawer
// and the explorer's logic are TypeScript with no DOM or React, written to
// be drawn here too, and the lesion data beside them is what the website's
// lab shows. The app bundles those very files rather than a copy, so a heart
// is one heart in the article, on the website and in the app.
//
// Not part of the native fingerprint (checked with `npx fingerprint
// fingerprint:generate`: the hash is the same with and without this file),
// so it ships over the air.
//
// getSentryExpoConfig is Expo's own default config plus one step: it writes
// a debug id into each bundle and its source map, by which the crash
// collector matches a report's minified stack to the map uploaded for that
// very bundle (README.md, "Crash reports").
const path = require("path");
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

const config = getSentryExpoConfig(__dirname);
const LAB = path.join(__dirname, "..", "frontend", "src", "lab");

config.watchFolders = [...(config.watchFolders || []), LAB];
// Packages only from the app's own node_modules. The lab files import none,
// but Babel may add its helpers to them, and a lookup from ../frontend would
// otherwise try the website's node_modules first when that is installed.
config.resolver.nodeModulesPaths = [path.join(__dirname, "node_modules")];

module.exports = config;

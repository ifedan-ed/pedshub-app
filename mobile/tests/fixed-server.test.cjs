// The app is built for pedshub.com (the owner, 2026-11-06): one explicit address,
// and the sign-in screen asks for nothing but the sign-in itself.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

test("one address, set in one place", () => {
  assert.match(read("src/lib/server.ts"), /export const SERVER = "https:\/\/pedshub\.com";/);
  const elsewhere = ["src/lib/session.tsx", "src/app/signin.tsx", "src/app/join.tsx", "src/lib/join.ts", "src/components/SignInParts.tsx"]
    .filter((p) => /https:\/\/pedshub\.com/.test(read(p)));
  assert.deepStrictEqual(elsewhere, [], "the address is written only in src/lib/server.ts");
});

test("the sign-in screen has no address field", () => {
  // Its fields are the sign-in's own (email, password, codes); the server is
  // SERVER and nothing typed.
  const screen = read("src/app/signin.tsx");
  assert.doesNotMatch(screen, /different address|server address|setServer/i);
  const labels = [...screen.matchAll(/accessibilityLabel: "([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual([...new Set(labels)].sort(),
    ["Code from the email", "Email", "Password", "Second step code"]);
  assert.match(screen, /post<Answer>\(SERVER, "\/auth\/signin\/start"/);
});

test("tokens from another address are dropped once", () => {
  assert.match(read("src/lib/session.tsx"), /if \(s && s !== SERVER\)/);
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { devDependencies } = require("../package.json");
const roam = "@earendil-works/pi-roam";
const biome = "@biomejs/biome";

function pin(name, version) {
	if (devDependencies[name] === version) return;
	execFileSync("npm", ["install", "--save-dev", "--save-exact", "--ignore-scripts", `${name}@${version}`], {
		stdio: "inherit",
	});
}

const latest = execFileSync("npm", ["view", `${roam}@latest`, "version"], { encoding: "utf8" }).trim();
assert.match(latest, /^\d+\.\d+\.\d+$/);
pin(roam, latest);
const { $schema } = require("@earendil-works/pi-roam/biome.plugin.json");
const match = /^https:\/\/biomejs\.dev\/schemas\/(\d+\.\d+\.\d+)\/schema\.json$/.exec($schema);
assert.ok(match, `Review the new Biome schema: ${$schema}`);
pin(biome, match[1]);
console.log(`Pi Roam ${latest}, Biome ${match[1]}`);

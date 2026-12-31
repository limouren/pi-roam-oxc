import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";

function plugin(t) {
	const cwd = mkdtempSync("plugin-");
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	mkdirSync(join(cwd, "node_modules/@limouren"), { recursive: true });
	symlinkSync(resolve("."), join(cwd, "node_modules/@limouren/pi-roam-oxc"), "dir");
	function write(path, content) {
		writeFileSync(join(cwd, path), content);
	}
	write("biome.json", '{"root":true,"extends":["@earendil-works/pi-roam/biome.plugin.json"]}');
	write(".oxlintrc.json", '{"extends":["./node_modules/@limouren/pi-roam-oxc/oxlint.json"]}');
	write("oxfmt.config.mts", 'export { default } from "@limouren/pi-roam-oxc/oxfmt.json" with { type: "json" };');
	write("tsconfig.json", '{"compilerOptions":{"strict":true,"jsx":"react-jsx"}}');
	function run(bin, args, status = 0) {
		const result = spawnSync(bin, args, { cwd, encoding: "utf8" });
		if (result.error) throw result.error;
		assert.equal(result.status, status, `${bin}: ${result.stderr}\n${result.stdout}`);
		return result.stdout;
	}
	return { cwd, write, run };
}

test("a plugin gets the same output for imports, JSX, JSON and CSS", (t) => {
	const { cwd, write, run } = plugin(t);
	const inputs = {
		"plugin.ts": "import {a,z} from './local';import {readFile} from 'node:fs';export {readFile,z,a};",
		"web.tsx": "export function Panel({name}:{name:string}){ return <section title='plugin'>{name}</section> }",
		"plugin.json": '{"name":"example","entry":"./plugin.ts"}',
		"panel.css": ".panel{display:flex;gap:8px}",
	};
	for (const [path, source] of Object.entries(inputs)) write(path, source);
	const paths = Object.keys(inputs);
	run("biome", ["check", "--write", "--linter-enabled=false", ...paths]);
	const expected = paths.map((path) => readFileSync(join(cwd, path), "utf8"));
	for (const [path, source] of Object.entries(inputs)) write(path, source);
	run("oxfmt", ["--write", ...paths]);
	for (const [i, path] of paths.entries()) {
		assert.equal(readFileSync(join(cwd, path), "utf8"), expected[i], path);
	}
});

test("a plugin inherits React and type-aware diagnostics, severities and the non-null exception", (t) => {
	const { write, run } = plugin(t);
	write(
		"panel.tsx",
		`
    import { useEffect } from "react";
    export function Panel({name}: {name: string}) {
      useEffect(() => { document.title = name; }, []);
      return <div>{name}</div>;
    }
    export const get = (a?: { foo: string }) => a && a.foo;
    export const first = (values: string[]) => values[0]!;
  `,
	);
	const biome = JSON.parse(run("biome", ["lint", "--reporter=json", "panel.tsx"], 1));
	const oxlint = JSON.parse(run("oxlint", ["--format=json", "panel.tsx"], 1));
	assert.deepEqual(biome.diagnostics.map((d) => `${d.severity} ${d.category}`).sort(), [
		"error lint/correctness/useExhaustiveDependencies",
		"warning lint/complexity/useOptionalChain",
	]);
	assert.deepEqual(oxlint.diagnostics.map((d) => `${d.severity} ${d.code}`).sort(), [
		"error react-hooks(exhaustive-deps)",
		"warning typescript(prefer-optional-chain)",
	]);
});

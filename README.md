# pi-roam-oxc

Shared Oxlint and Oxfmt presets for Pi Roam plugins. The source is
`@earendil-works/pi-roam/biome.plugin.json`. Consumer projects do not need Biome.

These presets approximate Biome. See [the rule audit](RULES.md) for every
recommended rule, the React domain, explicit overrides and known gaps.

## Use the presets

From a plugin project next to this checkout, install the package and the
versions of Oxc used for the audit:

```sh
npm install -D ../pi-roam-oxc oxlint@1.100.0 oxlint-tsgolint@7.1.2000 oxfmt@0.85.0
```

Create `.oxlintrc.json`:

```json
{
  "extends": ["./node_modules/@limouren/pi-roam-oxc/oxlint.json"]
}
```

Create `oxfmt.config.mts`:

```ts
export { default } from "@limouren/pi-roam-oxc/oxfmt.json" with { type: "json" };
```

Run `npx oxlint src` and `npx oxfmt --check src`. Use `npx oxfmt --write src`
to apply formatting. Keep the TypeScript and Pi Roam plugin checks.

## Differences that affect plugins

- Oxfmt uses the upstream indentation and line width. It sorts import declarations
  within blank-line groups but does not sort names inside braces. Line breaks
  and supported file types can also differ.
- Oxlint uses an explicit rule list instead of its default correctness group.
  It needs `oxlint-tsgolint` for type-aware checks. It does not replace
  Biome's CSS, GraphQL or JSON linting.
- Oxlint treats Biome's informational diagnostics as warnings. With
  `--deny-warnings`, those diagnostics can fail a check that passes in Biome.
- The preset loads a bundled JavaScript rule, `pi-roam/use-make-state-deps`.
  For `useMakeState(onState, () => state, [state])`, it checks the inline
  callback against the third argument. The first argument is not a dependency
  unless the callback reads it. Oxlint still checks standard React hooks.
- Biome suppression comments do not suppress Oxlint. Review them before switching.

If you need identical results, run the upstream Biome preset.

## Maintain the mirror

Use Node.js 26.15.1 or later and npm. Run these commands in this checkout:

```sh
npm ci --ignore-scripts
npm run check
```

The generator reads the installed Biome schema and runs `biome explain` for
each rule. It combines the recommended rules with React recommendations and
Pi Roam's overrides. It then writes `oxlint.json`, `oxfmt.json` and `RULES.md`.
The checks exercise both toolchains in temporary plugin projects.

Run `npm run sync` to update Pi Roam to the latest npm release and Biome to
the version in its preset. Review the diff. If a rule is new or removed,
update [the mappings](scripts/mappings.mjs) and run `npm run check` again.
Record unsupported rules explicitly. Review new preset options in
[the generator](scripts/generate.mjs) before accepting them.

The **Track Pi Roam** workflow runs daily at 05:27 UTC, on request, and when
the sync script or workflow changes on `main`.
Enable **Allow GitHub Actions to create and approve pull requests** in
**Settings → Actions → General**. The workflow proposes changes on
`sync/pi-roam`. It does not merge changes or publish packages.

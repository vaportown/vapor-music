<!-- hraness-vapor:start -->
## Working on Vapor

Before changing Vapor, read the original project requests, full conversations, notes, and reviews you have permission to use. Keep private material local. Treat history as evidence. Give the most recent direction the most weight. State what the person wants to accomplish in their words and name any gaps in the evidence.

Question the model behind the problem. Compare different approaches with the same example, including what you can remove or reuse. Check primary sources where the choice depends on them. Coordinate with active work. Keep each fact in one place.

Prove the smallest useful change from start to finish before extending it. Try an interruption and a bad input. For a screen, use it from a fresh start at narrow and wide sizes. Check what people can see and do while data changes. Measure before and after. Lead with the result, show the evidence, and say what remains untested.
<!-- hraness-vapor:end -->

# Vapor Music (`vapor-music`): agent and engineering guidelines

**This repository is frozen at version 2.17.0.** Build new instruments, styles, and tools in tune.build. Accept fixes here only for security, broken score links, or playback failures in the released package. Keep every published `v19.*` link and the v1 through v18 archive playing as it does in 2.17.0.

`vapor-music` (`vaportown/vapor-music`) is the zero-dependency JavaScript score language, synthesizer, mixer, DJ transition planner, and generative composer behind `vapor.town/music`.

## Verification & architecture

- **`track/` (`parse.mjs`, `perform.mjs`, `catalog.mjs`, `idioms.mjs`, `theory.mjs`, `language.mjs`, `dj.mjs`)**: Pure text-to-notes and editor/DJ layer. Parses URL-safe `v19.*` score strings, voices chords, resolves drum and part idioms, provides UTF-16 source-range tokenization, diagnostics, and completions (`vapor-music/language`), and plans beat-aligned DJ handoffs (`vapor-music/dj`) without touching audio APIs.
- **`audio/` (`mixer.mjs`, `patches.mjs`, `fx.mjs`, `edits.mjs`, `play.mjs`, `dj-play.mjs`, `worker.mjs`, `engines/*`)** renders 145 instrument patches with 10 engines, including an instrumental guide for older Emma scores. It handles fixed-order inserts, room, echo, and granular cloud sends, automatic level balancing, mix edits, master processing, and dual-deck Web Audio worker playback.
- **`voice/` (`build.py`, `words.json`)** builds pitch-marked syllables with Kokoro `bf_emma`. Python and model weights are optional build inputs. Recordings and bank decoding stay out of the browser. Only the Node.js entry points expose `createVoiceBank`.
- **`compose/` (`styles.mjs`, `dna.mjs`, `prompt.mjs`, `generate.mjs`, `evolve.mjs`)** writes scores in 52 styles and their blends, interprets requests, and extends tracks one scene at a time.
- **`check.mjs`**: Deterministic score linter returning structured warnings and playback diagnostics for writers and language models.
- **`score.mjs`, `sound.mjs`, `runtime/`**: Archived binary score and sound engines (editions v1 through v18), preserved so historical signed URLs replay identically.

Run the verification suite before committing:

```bash
node tools/reference.mjs --check
npm run typecheck
VAPOR_MUSIC_TRACE_DIR=/tmp/vm-traces npm test
python3 specs/dj-deck/check.py --traces /tmp/vm-traces
npm run budgets
```

Replay the Studio editor with `npm run studio:build` followed by `npm run smoke --prefix desktop` on a graphical macOS or Linux runner with the desktop dependencies installed. It opens a muted window with a temporary profile. Use CI on a shared Mac. The journey selects four bars, rejects a wider reply, keeps and undoes a take while playing, previews a nearby cut, edits a drum lane, and tests an interrupted edit with a local Vapor fixture. The Windows job runs the packaged editor with a pasted reply and verifies the saved project, MIDI, and WAV.

Run the Cumulus checks from CI before committing.

<!-- watch[review.commands] -->
```bash
cumulus check --require-reviews --summary
cumulus test
```

When TypeScript `tsc` is installed in the environment, also run `npm run typecheck`. When changing synthesis patches, effects, or mix balance, inspect acoustic metrics with:

```bash
node tools/listen.mjs "<score-url>" --png mix.png --stems
node tools/audit.mjs pad
```

## Generated reference and documentation gates

Use [Cumulus](https://github.com/vaportown/cumulus) 0.13.0 or later to find instructions that depend on a product change. Install it with `brew install vaportown/tap/cumulus`.

1. Run `cumulus affected --since origin/main --selectors` and `cumulus candidates --uncovered`. Read the sources with `cumulus explain ID --json` and the full passages with `cumulus chunks ID --jsonl`.
2. Follow the review procedure in `cumulus.json`. Compare the implementation and tests with the README, guides, and skill. Correct every affected passage.
3. For a new limit or default, add a claim with a narrow source selector and a unique quote. Use `"context":"line"` only for self-contained rows and bullets. Keep the generated palette and reference under `tools/reference.mjs`.
4. Test both the source and the passage in `cumulus.tests.json`. Use `"kind":"document"` to change a qualifier beside the quote while leaving the quote intact. List every affected claim in `expect` and use `[]` for an unrelated edit nearby. Use `expectBroken` for a required export or runtime limit that an edit would invalidate. Run `cumulus test` and investigate any missed or unexpected claim.
5. After verifying the claim, run `cumulus record ID supported --evidence 'Revision, command, and observed result' > review.next.json` with your observations. Inspect the proposed map before replacing `cumulus.reviews.json`. Keep unresolved claims pending.
6. Run `cumulus check --require-reviews --summary`. A passing check means the selected inputs match their reviews. Test the behavior separately.

<!-- watch[score.quickstart] -->
Try changing the note count in the First Light report. Expect only `score.quickstart` in `document`. The score can parse without warnings even when the printed measurements have drifted.

<!-- watch[score.quickstart] -->
```sh
cumulus probe README.md --before '146 notes' --after '164 notes' --json
node --test --test-name-pattern 'First Light' test/open-docs.test.mjs
```

- **Never hand-edit `docs/reference.md`**: `docs/reference.md` and the palette section of `skill/SKILL.md` (`<!-- palette:start -->` through `<!-- palette:end -->`) are generated from `track/`, `audio/`, and `compose/` tables by `node tools/reference.mjs`. After modifying any instrument, effect, idiom, scale, room, or style table, run:
  ```bash
  node tools/reference.mjs
  ```
- **Documentation tests (`test/open-docs.test.mjs`)**:
  - Every `v19.*` score URL in `README.md`, `docs/language.md`, `docs/composing.md`, and `skill/SKILL.md` is parsed and validated by `npm test` and must produce zero warnings.
  - Every `` `~idiom` `` token named in those documents must exist in `kitIdioms` or `clipIdioms`.
  - Every release tarball URL in documentation must match the exact `version` in `package.json` (`releases/download/v<version>/vapor-music-<version>.tgz`). Never write unpinned `npx vapor-music ` in docs.

## Public repository hygiene

- Keep all code, examples, and docs free of personal `/Users/` paths, private hostnames, and secrets.
- Every GitHub Actions workflow in `.github/workflows/` must declare top-level `permissions:` and pin external actions to 40-character commit SHAs.

## Writing and documentation standards (`WRITING.md` & `STYLE.md`)

Use the [Vapor README guide](https://github.com/vaportown/.github/blob/main/README_GUIDELINES.md#keep-readmes-and-vaportown-aligned) for the opening and first example. Keep a copyable [Ask your agent](https://github.com/vaportown/.github/blob/main/DOCUMENTATION_GUIDELINES.md#offer-a-copyable-agent-prompt) request beside the manual setup steps. After a shared section changes, [update the website from the merged README](https://github.com/vaportown/vaportown/blob/main/docs/engineering/content-review.md#update-a-developer-guide).

All coding and writing agents must read and obey synced [`WRITING.md`](WRITING.md) and [`STYLE.md`](STYLE.md) (canonical source in `vaportown/.github`) before touching any copy, `README.md`, `docs/*.md` (excluding machine-generated `docs/reference.md`), `skill/SKILL.md`, or CLI help and error text:

- **Builder-to-builder register:** Lead with what a writer or listener can do in concrete developer English, state the mechanism in one sentence, and show a playable score URL or runnable command immediately.
- **Punctuation and casing:** Zero em dashes (`U+2014`) in authored prose, Oxford comma everywhere, sentence case for headings and table headers, and zero exclamation marks or all-caps emphasis.
- **Banned lexicon:** Never use AI-slop vocabulary (*delve, seamless, robust, powerful, unlock, empower, elevate, landscape, harness* as a verb, *battle-tested, first-class*), filler intensifiers (*simply, just, easily, effortlessly, cleanly, genuinely, really*), self-grading adjectives (*calm, honest, plain, clear, real, checked, lightweight, thoughtful*), or PR-diff markers (*now, no longer, still, existing, formerly, v0.2*) outside changelogs.
- **Canonical names and URLs:** Write `Vapor` and `Vapor Music` in prose (`vapor-music` for the CLI and package). Point every repository URL to `vaportown/*` (never `hraness/*`).

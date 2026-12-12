# Test a composer plan offline

Write a plan by hand while model work is paused. Vapor Music turns the plan into a score without loading a model.

Run this from the repository root to print eight bars of techno in F minor.

```sh
node --input-type=module -e '
import {composeFromPlan} from "./compose/index.mjs"
const {text} = composeFromPlan({
  title: "Latch", tempo: 156, tonic: "F", mode: "minor",
  styles: [{style: "techno", weight: 1}],
  sections: [{role: "chorus", bars: 8, energy: 0.9}]
}, {seed: 11})
console.log(text)
'
```

## Where the experiment paused

The local model writes a [plan](../compose/plan-schema.mjs). The [composer](../compose/compose.mjs) writes the notes. The browser and [training examples](06-assemble.mjs) share the [message format](../compose/student.mjs) for new pieces, edits, and continuations.

The Qwen3-1.7B fine-tune finished on December 9, 2026. Its adapter holds the changes learned during training. The Mission is paused, and no training is running. Evaluation on the held-out prompts has yet to begin. Resume at that step when the project reopens.

## Verify a restored copy

Keep the private archive outside the repository and the release package. Use a working copy for any future evaluation.

1. Verify the archive against its SHA-256 checksums. The final adapter and the last checkpoint from the resumed run must match byte for byte.
2. Pair the adapter and its configuration with the original `Qwen/Qwen3-1.7B` revision and tokenizer. Verify the base weights separately before loading the adapter.
3. Confirm that the splits contain 4,509 training examples, 187 validation examples, and 200 distinct held-out prompts. Check that no held-out prompt appears in the training or validation data.

## Compare the same musical decisions

On December 8, 2026, both baselines produced scores for all 200 held-out prompts. The [evaluator](07-eval.mjs) averages each prompt’s fraction of passed checks.

| Baseline | Checks across 200 prompts | Mean per prompt |
| --- | ---: | ---: |
| Word list | 532 | 0.849 |
| Teacher plans | 647 | 0.997 |

The word list skipped checks for texture, key changes, and compositional devices. That affected 85 of 200 prompts, so the means cannot establish a winner.

Compare the base model, the tuned model, and both baselines on the same prompts and engine revision. Run one model at a time. Score [shared checks](03-render.mjs) on the resulting music and report plan-only checks separately. Count failures and listen to level-matched renders with the system names hidden.

The evaluator’s `--compare` option sends prompts and score summaries to an [external judge](lib/claude.mjs). Keep private material local. Publishing weights or enabling the tuned model in the browser requires a separate decision.

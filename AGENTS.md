<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Singles of Sofia Match — project rules

Internal matchmaking tool for Singles of Sofia events (real client). Phase 1 = deterministic, explainable pre-event matching engine in pure TypeScript. No UI, DB, auth, network or AI in the domain modules.

## Structure

- `src/lib/questionnaire/` — raw real questionnaire (`real-v1`, 21 fields) → `normalizeRealQuestionnaire()` → canonical tokens + diagnostics
- `src/lib/matching/` — `runPreEventMatching()` engine: constraints → directional scoring → harmonic mutual score → Top N
- `docs/matching-engine.md` — engine contract, pipeline, deferred features
- `docs/questionnaire-mapping.md` — field-by-field mapping, open organizer decisions (section 9), what is safe to implement (section 10)

Read both docs before changing either module.

## Hard rules

1. **Synthetic data only.** No real names, emails, social handles or answers in code, fixtures, logs, docs or commit messages.
2. **PII never enters matching input.** Q1–Q3, Q7, Q9 raw text stay in operational/profile data, outside scoring, hashes and explanations.
3. **Age = event eligibility only.** Never a score, coverage, ranking or tie-break input.
4. **Profession weight stays 0.**
5. **Do not invent compatibility matrices, subweights or scoring formulas.** Anything listed in `docs/questionnaire-mapping.md` section 9 is an organizer decision. If a task needs one, stop and ask.
6. **Missing soft matching answers lower coverage; they are never scored as 0 and never guessed. Missing required structural or hard-constraint inputs may invalidate or exclude a participant according to the matching-engine contract.**
7. **Determinism.** No `Date.now()`, `Math.random()`, locale-dependent sorting or unordered iteration in engine logic. Use code-unit string comparison.
8. Scores and coverage are integer basis points (0–10,000).
9. **Production questionnaire input is Bulgarian.** Internal canonical tokens may use English snake_case identifiers, but never assume participants submit English labels or English free text.
10. Structured Bulgarian questionnaire labels must be mapped explicitly and deterministically to canonical tokens. Do not invent translations, synonyms, aliases or semantic equivalences.
11. Q9 Bulgarian hobbies/interests free text remains unscored until an explicitly approved deterministic Bulgarian taxonomy exists. Do not search raw answers for English words such as `travel`, and do not use translation, fuzzy matching, AI, LLMs or embeddings to infer interests.

## Workflow

- One branch per task (`feat/...`, `fix/...`, `chore/...`), PR into `main`.
- Do not modify existing tests to make them pass unless the task explicitly changes the contract. Add new tests for new behavior.
- Keep changes scoped to the task. No drive-by refactors.
- Docs: concise. Update the relevant doc section only when the contract changes.

## Verification

Run all before finishing:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

If `npm run typecheck` fails because generated Next.js types such as `LayoutProps` are missing, run:

```bash
npx next typegen
npm run typecheck
```

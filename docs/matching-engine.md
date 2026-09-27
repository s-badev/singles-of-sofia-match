# Deterministic pre-event matching engine

Phase 1 evaluates questionnaire compatibility for one Singles of Sofia event. It is a pure TypeScript domain module: it has no UI, database, authentication, network, environment-variable, or AI dependency.

## Public contract

Import the engine from `src/lib/matching`:

```ts
import {
  DEFAULT_MATCHING_CONFIG,
  DEFAULT_NORMALIZATION_CONFIG,
  runPreEventMatching,
} from "@/lib/matching";

const result = runPreEventMatching({
  runId: "synthetic-run-1",
  eventId: "event-1",
  eventDate: "2026-09-13",
  eventAgeEligibility: {
    woman: { minAge: 25, maxAge: 38 },
    man: { minAge: 26, maxAge: 39 },
  },
  participants: syntheticParticipants,
  normalizationConfig: DEFAULT_NORMALIZATION_CONFIG,
  matchingConfig: DEFAULT_MATCHING_CONFIG,
  topN: 5,
});
```

The example uses the historical synthetic/default configuration. The separate opt-in `real-v1-scoring` adapter/configuration path scores approved canonical real-questionnaire signals after Bulgarian label normalization. The engine still does not parse Google Sheets headers or Tally payloads.

For an in-memory event cohort of full `real-v1` normalization results, [`runRealV1EventMatching()`](event-matching-orchestration.md) coordinates the scoring-mode adapter, fixed config pair, privacy-safe intake diagnostics, and this runner. It leaves the direct engine API unchanged.

The result contains:

- every constraint-eligible pair, including directional scores, harmonic mutual score, separate directional coverage, dimension breakdowns, weighted contributions, warnings, and version metadata
- every constraint-excluded pair with stable exclusion reasons and null scores
- independently ranked Top N candidates for every participant
- participant-level normalization diagnostics
- run, configuration, input-hash, and version metadata

Scores and coverage use integer basis points from 0 through 10,000. A value of 8,750 means 87.50. Scores are product-defined compatibility scores, not probabilities.

## Deterministic pipeline

1. Validate the run and immutable configuration.
2. Normalize and validate participants without guessing unknown answers.
3. Generate the complete woman–man cross-product.
4. Apply participant status, event-level age eligibility, mutual gender preference, and explicit deal-breaker constraints.
5. Score relationship intentions, values, family plans, desired qualities, lifestyle, interests, and communication in both directions.
6. Calculate the harmonic mutual score.
7. Rank each participant's scoreable candidates independently.

The initial weights are 20% relationship intention, 20% values, 20% family plans, 15% desired qualities, 10% lifestyle, 10% interests, and 5% communication. Profession is fixed at zero.

Each run supplies inclusive event age bands independently for women and men. Participant age is the participant's age at the event and is used only as a pair-scoped hard eligibility constraint. The engine applies no global age limits, creates no participant partner-age preferences, gives no compatibility points for age or age gap, and never uses age as a ranking tie-break. Event age eligibility is part of the canonical input hash and run metadata, not the matching configuration or configuration hash.

Missing soft answers lower coverage but do not automatically exclude a pair. Missing hard-constraint data excludes the pair. A constraint-eligible pair with no scoreable dimensions is returned for inspection but omitted from rankings.

In the legacy synthetic/default path, Lifestyle and Communication use numeric desired ranges; a missing range has zero coverage and is never inferred from a self-rating. Candidate `not_applicable` categorical answers are removed from legacy scoring even when the subject selected `no_preference`. An `answered` values, interests, or desired-qualities response with an empty item list is deterministically normalized to `missing` and emits `EMPTY_ANSWERED_PRIORITY_LIST_NORMALIZED_TO_MISSING`; it is never treated as no preference. In the opt-in real-v1 path, Values uses symmetric Dice; Lifestyle and Family/Future use approved categorical subdimensions with available-only proportional coverage; Q9 Interests and Q16 Communication remain unscored. Both paths retain the same top-level weights and deterministic aggregate/harmonic/ranking pipeline.

Deal-breaker facts declare a `scalar`, `array`, or `number` kind. Scalar facts accept `equals` and `not_equals`, array facts accept `includes` and `not_includes`, and numeric facts additionally accept `greater_than` and `less_than`. Incompatible participant rules are normalization errors and their affected generated pairs are excluded rather than evaluated as clear.

Ranking order is mutual score, subject-to-candidate score, minimum directional coverage, then candidate ID. Pair IDs are canonical JSON arrays of the two code-unit-sorted participant IDs, which makes them reversible and collision-free even when IDs contain delimiters. All engine-critical string ordering uses ECMAScript code-unit order rather than host-locale collation, so arithmetic, contribution allocation, pair IDs, output arrays, and hashes are deterministic across locales.

## Synthetic data and verification

The test suite includes:

- a hand-authored four-woman/four-man fixture with exact scores, exclusions, explanations, and rankings
- a deterministic 50-woman/50-man fixture that produces exactly 2,500 unique pair evaluations
- validation, normalization, constraints, every dimension, missing data, coverage, harmonic scoring, contribution reconciliation, ranking ties, metadata, bounds, and repeatability tests

Run:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

Only synthetic values are permitted in source control, fixtures, logs, and documentation.

## Deferred requirements

The following decisions are preserved for later phases and have no Phase 1 runtime implementation:

- optional ranked Top 3 live choices are a separate behavioral signal
- mutual live-choice detection remains separate from questionnaire compatibility
- M1–M4 recommendation categories are organizer-only
- low questionnaire coverage does not invalidate a mutual live choice
- algorithm-led M3/M4 categories require at least 70% coverage in both directions
- mutual live choice may override questionnaire preference constraints with an organizer warning, but never withdrawal, administrative ineligibility, or missing consent
- organizers review recommendations and select final matches
- finalization permits at most one exclusive pair per participant
- participants receive only the organizer-approved final result, never internal scores or categories
- Google Sheets, Supabase, authentication, dashboard UI, AI/embeddings, email, and notifications remain out of scope

The real questionnaire adapter and approved scoring configuration are available as separate opt-in domain boundaries. Google Sheets ingestion, organizer workflows, and any new deal-breaker contract remain deferred.

# Real-v1 event matching orchestration

`runRealV1EventMatching()` is a pure, in-memory application boundary. It accepts complete `RealQuestionnaireNormalizationResult` records, adapts usable participants in explicit `real-v1-scoring` mode, and calls the existing Phase 1 runner once. It does not parse Tally, Google Sheets, CSV, or database records. Upstream ingestion owns those formats and Bulgarian label normalization.

```ts
import { runRealV1EventMatching } from "@/lib/event-matching";

const result = runRealV1EventMatching({
  runId: "synthetic-run",
  eventId: "synthetic-event",
  eventDate: "2026-09-13",
  eventAgeEligibility: {
    woman: { minAge: 25, maxAge: 38 },
    man: { minAge: 25, maxAge: 38 },
  },
  eventPolicy: "woman-man",
  participants: syntheticNormalizedRecords,
  topN: 5,
});
```

Each record supplies an opaque `participantId`, its `eventId`, an administrative `status`, and the full `real-v1` normalization result. The full result preserves schema identity and normalization diagnostics; its `valid: false` flag alone does not reject a participant. A usable canonical Q4 gender supplies the opposite woman/man pool as a technical event-policy `acceptedGenders` bridge, never as a questionnaire-derived preference. The adapter maps Q5 age for event eligibility only. The caller cannot select a matching config: this operation always pairs the scoring-mode adapter with `REAL_V1_SCORING_NORMALIZATION_CONFIG` and `REAL_V1_SCORING_MATCHING_CONFIG` (`phase1-real-v1-scoring-v1`). The existing `runPreEventMatching()` remains available for already-adapted callers.

The result contains `intakeStatus`, the named `eventPolicy`, submitted/adapted counts, sorted `rejectedParticipantIds`, sorted `intakeDiagnostics`, `scoredPairCount`, and the unmodified `PreEventMatchingResult` as `matching`. `partial` means at least one record was not adapted; it is not an event-allocation outcome. `scoredPairCount` counts engine eligible pairs with `scoringStatus: "SCORED"`. Engine `rankings[participantId].candidates` is the per-participant Top N; there is no global Top N or final allocation. The engine defaults to five, permits 1–20, and breaks ties by mutual score, subject-direction score, minimum directional coverage, then candidate ID.

For an ID-only, JSON-safe organizer view of this completed result, use [`projectOrganizerResult()`](organizer-result-projection.md). It copies canonical scores, rankings, exclusions, diagnostics, and audit metadata without changing matching behavior.

## Validation and failure

Invalid batch envelopes or event policies, empty/non-string run or event IDs, invalid participant IDs, duplicate IDs after trimming across *all* submitted records, and cross-event records throw privacy-safe `MatchingInputError` with no partial result. The engine validates date, age bands, Top N, config, and its own matching input. No IDs, dates, statuses, or answers are invented.

An unusable questionnaire schema/shape or adapter structural failure rejects only that record. Missing Q4 prevents creation of the policy bridge; missing Q5 or invalid administrative status likewise prevents adaptation. Valid `ineligible` or `withdrawn` statuses are **not** intake rejections: the engine records their pair exclusions. Engine normalization errors stay in `matching.participantDiagnostics` and pair exclusions. The operation does not duplicate the engine's age eligibility, status constraints, deal breakers, pair generation, scoring, harmonic mean, or ranking.

Zero records return a complete empty engine result. One participant or one structural pool produces no pairs and empty candidate rankings for adapted participants. All-excluded pairs remain visible in `excludedPairs`; all-rejected intake produces a partial result with an empty engine cohort. Duplicate IDs or a wrong event ID remain batch-fatal even when the same record has a malformed questionnaire.

## Determinism, privacy, and audit

Accepted records and rejected IDs use code-unit ID ordering. Intake diagnostics are projected to participant ID, stage, severity, recognized code, and stable path, then ordered by ID, fixed stage order, path, code, and severity. Diagnostic details are omitted; malformed diagnostics reject the record rather than echoing content. Reordering identical records does not change the serialized result. No IDs, timestamps, random values, or locale-sensitive order are generated.

The adapter-controlled path excludes Q1–Q3 identity, Q7/Q9 raw text, raw red-flag text, and Q8 profession value from organizer output. Profession can remain in the engine's normalized input and therefore affect its `inputHash`, but its scoring weight stays zero. The existing `configHash` identifies the scoring config; `inputHash` identifies the adapted, normalized cohort, event date, and age bands—not rejected submissions. Metadata also records run ID and Top N. Source-ingestion audit or a rejected-submission fingerprint belongs to a later layer; no extra event hash is created here.

The engine still owns deterministic woman–man pair evaluation (`O(W×M)`), with participant-centric ranking scanning eligible pairs and sorting candidates. The tested 50×50 event scale needs no queue, cache, worker, or database in this module. This operation adds no UI, notification, participant-facing result, Phase 2 allocation, new matrix/constraint/weight/version, taxonomy, AI, LLM, or embedding behavior.

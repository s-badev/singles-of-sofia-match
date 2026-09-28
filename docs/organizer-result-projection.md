# Organizer result projection (`organizer-v1`)

`projectOrganizerResult(result)` is a pure, read-only projection of a completed `RealV1EventMatchingResult`. It does not run matching, rescore pairs, rerank candidates, apply thresholds, or allocate participants. Its independent `ORGANIZER_RESULT_SCHEMA_VERSION` is `organizer-v1`; algorithm, questionnaire, normalization, and configuration versions remain those recorded by the engine.

```ts
import { runRealV1EventMatching } from "@/lib/event-matching";
import { projectOrganizerResult } from "@/lib/organizer-results";

const matching = runRealV1EventMatching(syntheticEventInput);
const organizerResult = projectOrganizerResult(matching);
```

The projection contains plain JSON-safe objects and arrays:

- `summary`: run/event identity, event age bands, intake status, submitted/adapted/rejected counts, structural/eligible/scored/excluded pair counts, participants with zero scored candidates, and the engine's Top N.
- `audit`: the engine's questionnaire, normalization, and algorithm versions, config ID, config/input hashes, and hash algorithm. Hashes are copied, never recalculated. The input hash covers the adapted normalized cohort, not rejected submissions.
- `participants`: code-unit-sorted opaque participant IDs with `totalScoredCandidates` and the engine's ranked Top N candidates in original order. Candidate scores and directional coverages are copied as integer basis points. `totalScoredCandidates` is the engine ranking's `totalEligibleCandidates` count, which counts scored candidates before Top N truncation.
- `pairs`: the canonical eligible-pair order, each pair once, with scoring status, nullable mutual score, both directional scores/coverages, the seven scored dimension summaries, and existing reason/warning codes. Dimension evidence and the zero-weight Profession dimension are not exposed.
- `rejectedParticipants` and `intakeDiagnostics`: intake rejection IDs and safe stage/severity/code/path information. A diagnostic alone does not imply rejection.
- `matchingDiagnostics` and `excludedPairs`: engine diagnostic code/path and constraint-exclusion code/direction, separately from intake rejection. Diagnostic details and constraint evidence are omitted.

Missing scoreable evidence stays `null` with zero coverage; a known score of zero remains numeric zero. A participant counted in `zeroScoredCandidateParticipantCount` entered the engine but has no scored candidates. This is not a final “unmatched” or allocation state. There is no global Top N or pair-wide coverage value. The projector does not create qualitative labels, percentages, or new reason semantics.

Opaque IDs, including `__proto__`, `constructor`, and `toString`, remain string values in arrays rather than arbitrary object keys. The projector creates fresh output objects without mutating the orchestration result. It preserves engine candidate and pair ordering; only participant rows are code-unit sorted. Repeated equivalent event results produce byte-equivalent JSON.

The public boundary checks the consumed runtime shape and count consistency. It validates intake diagnostics, matching diagnostics and safe paths, dimension reasons, exclusions, and pair warnings against their producer-owned runtime contracts—not identifier syntax or a second organizer taxonomy. Every ranked candidate must reference a canonical scored pair containing the ranking subject and the stated opposite candidate; missing, excluded, and unscored pair references are rejected. Malformed input throws `OrganizerProjectionInputError` with a fixed `INVALID_ORGANIZER_RESULT` code and message; it does not echo submitted values. This is not a replacement for full engine validation or an authentication/import boundary.

The output is ID-only. It excludes names, email, social handles, Q7/Q9/Q18 text, profession values, diagnostic details, and scoring/constraint evidence. A future organizer-only UI may join opaque IDs to a separately authorized contact directory outside this core projection. The arrays can later support dashboard/API/CSV views, but no UI, route, CSV/PDF exporter, persistence, or Phase 2 allocation is implemented here.

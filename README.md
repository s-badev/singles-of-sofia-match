# Singles of Sofia Match

A deterministic, explainable matchmaking engine for **Singles of Sofia** events.

The project transforms structured questionnaire responses into transparent compatibility scores and ranked match suggestions while keeping scoring rules explicit, testable, and independent of AI-generated judgments.

> **Current status:** Phase 1 matching engine, Bulgarian questionnaire normalization, questionnaire-to-matching adapter, and the approved real-questionnaire scoring contract are implemented or specified. Google Sheets ingestion and the organizer dashboard are planned next.

---

## Overview

Singles of Sofia Match is designed as the internal matching system behind real Singles of Sofia events.

The long-term flow is:

```text
Tally Questionnaire
        ↓
Google Sheets
        ↓
Questionnaire Ingestion
        ↓
Bulgarian Questionnaire Normalization
        ↓
Questionnaire → Matching Adapter
        ↓
Deterministic Matching Engine
        ↓
Ranked Match Suggestions
        ↓
Organizer Dashboard
```

The system is intentionally designed so that organizers can understand **why** two participants were matched instead of receiving an opaque AI-generated score.

---

## Core Principles

- **Deterministic** — identical inputs produce identical results.
- **Explainable** — compatibility is broken down into explicit dimensions and reason codes.
- **Privacy-conscious** — identity data is separated from matching evidence.
- **No AI matchmaking** — no LLM, embeddings, or semantic guessing is used to decide compatibility.
- **Coverage-aware** — missing information reduces confidence/coverage instead of being treated as incompatibility.
- **Configurable** — scoring rules and matrices are explicit rather than hidden in model behavior.
- **Test-driven** — normalization, adapter behavior, scoring, constraints, and edge cases are covered with synthetic tests.

---

## Matching Model

The Phase 1 model uses the following top-level dimensions:

| Dimension | Weight |
| --- | ---: |
| Relationship intentions | 20% |
| Values | 20% |
| Family / Future | 20% |
| Desired qualities | 15% |
| Lifestyle | 10% |
| Interests | 10% |
| Communication / Affection | 5% |
| Profession | 0% |

Profession may be retained as profile information but does not influence compatibility.

Age is used only for **event eligibility** and is not a compatibility score.

---

## Matching Architecture

The engine evaluates compatibility in both directions:

```text
Participant A → Participant B
Participant B → Participant A
```

Directional scores are combined into a mutual compatibility score using the existing harmonic scoring model.

The system also tracks **coverage separately from compatibility**.

This distinction is important:

```text
Missing answer ≠ bad match
```

Missing soft evidence reduces coverage.

A known disagreement can legitimately produce a low or zero compatibility score.

---

## Real Questionnaire Support

The production questionnaire is completed in Bulgarian.

Structured Bulgarian-led Tally labels are normalized into stable internal canonical tokens.

Example:

```text
Мъж | Men
→ man
```

```text
Сериозна връзка | Serious relationship 💕
→ serious
```

Canonical tokens are internal implementation identifiers only. Participants are never expected to provide English-only matching values.

Free-text fields remain Bulgarian and are not semantically interpreted.

---

## Questionnaire Boundary

The real questionnaire contains 21 fields.

The system separates them into:

- identity / operational data;
- structural matching data;
- profile-only information;
- currently scoreable compatibility signals;
- intentionally unavailable signals awaiting an approved business contract.

Personally identifiable information such as:

- name;
- email;
- social handle;

does **not** enter compatibility scoring.

---

## Questionnaire → Matching Adapter

The adapter converts the normalized real questionnaire into the existing Phase 1 matching input.

```text
NormalizedRealQuestionnaire
        ↓
Questionnaire Matching Adapter
        ↓
RawParticipantInput
```

The adapter:

- maps participant gender and age;
- receives event-policy accepted genders from the caller;
- keeps profession at 0% scoring weight;
- preserves missing soft evidence correctly;
- excludes PII;
- does not run matching itself;
- does not infer unsupported preferences.

A dedicated safe configuration is available for the real questionnaire:

```text
phase1-real-v1-safe-v1
```

---

## Desired Qualities Safety

Q13 asks which qualities a participant wants in a partner.

Q17 asks which qualities describe the participant.

The currently shared deterministic vocabulary is:

- `ambitious`
- `calm`
- `caring`
- `confident`
- `good_looking`
- `good_person`
- `intelligent`
- `mysterious`

Two concepts intentionally remain distinct:

```text
Q13: sense_of_humor
Q17: fun
```

They are **not treated as equivalent**.

If Q13 includes an unsupported desired quality such as `sense_of_humor`, the entire Desired Qualities direction becomes unavailable instead of silently shrinking the denominator and inflating compatibility.

---

## Approved Real-Questionnaire Scoring Contract

The approved v1 scoring contract defines how the remaining real questionnaire signals will be implemented.

### Relationship Intentions — Q10

Symmetric compatibility matrix:

| | Serious | Casual / Flirt | Not sure |
| --- | ---: | ---: | ---: |
| **Serious** | 100 | 0 | 50 |
| **Casual / Flirt** | 0 | 100 | 50 |
| **Not sure** | 50 | 50 | 60 |

A score of `0` is a severe **soft disagreement**, not an automatic exclusion.

---

### Relationship Values — Q12

Values use symmetric **Sørensen–Dice exact-token overlap**:

```text
score = 2 × shared values / total selected values
```

Examples:

| Situation | Score |
| --- | ---: |
| Same 3 values | 100% |
| Both choose 3, share 2 | 66.67% |
| Both choose 3, share 1 | 33.33% |
| No overlap | 0% |
| 1 vs 3, shared value | 50% |
| 2 vs 3, both smaller-set values shared | 80% |

No synonym or semantic similarity is inferred.

---

## Lifestyle

Lifestyle remains **10%** of the overall model.

Internal structure:

| Signal | Lifestyle share |
| --- | ---: |
| Q14 Social style | 40% |
| Q19 Perfect date | 30% |
| Q20 Holiday preference | 30% |

### Social Style — Q14

| | Extrovert | Middle | Introvert |
| --- | ---: | ---: | ---: |
| **Extrovert** | 100 | 80 | 65 |
| **Middle** | 80 | 100 | 80 |
| **Introvert** | 65 | 80 | 100 |

### Perfect Date — Q19

- Same answer: **100**
- Different valid answer: **65**

### Holiday Preference — Q20

- Same answer: **100**
- Different valid answer: **65**

Missing Lifestyle subquestions reduce Lifestyle coverage proportionally instead of being scored as incompatibility.

---

## Family / Future

Family / Future remains **20%** of the overall model.

Internal structure:

| Signal | Family / Future share |
| --- | ---: |
| Q15 Children plan | 70% |
| Q21 Marriage view | 30% |

### Children Plan — Q15

| | Within 3 years | Someday | Not sure | Do not want |
| --- | ---: | ---: | ---: | ---: |
| **Within 3 years** | 100 | 45 | 35 | 0 |
| **Someday** | 45 | 100 | 65 | 10 |
| **Not sure** | 35 | 65 | 70 | 40 |
| **Do not want** | 0 | 10 | 40 | 100 |

These are soft compatibility scores.

Even major disagreement does not automatically exclude a pair.

### Marriage View — Q21

| | Want marriage | Open to marriage | Marriage not necessary |
| --- | ---: | ---: | ---: |
| **Want marriage** | 100 | 90 | 60 |
| **Open to marriage** | 90 | 100 | 80 |
| **Marriage not necessary** | 60 | 80 | 100 |

`Marriage not necessary` is not interpreted as refusal to marry.

---

## Communication / Affection

Q16 asks how a participant **expresses affection**.

It does not ask how they prefer to **receive affection**.

For this reason, Communication / Affection remains intentionally unscored in v1.

```text
Q16 → score: null
Q16 → coverage: 0
```

The existing 5% weight is not redistributed.

---

## Current Maximum Coverage

Two dimensions remain intentionally unavailable:

- Interests — 10%
- Communication / Affection — 5%

Therefore the current questionnaire can provide a maximum of:

```text
85% aggregate scoring coverage
```

This is expected behavior, not an error.

The missing 15% is not redistributed to other dimensions.

---

## Hard Constraints

The v1 scoring contract introduces **no new hard constraints**.

Examples:

```text
Serious relationship ↔ Casual / Flirt
→ compatibility score 0
→ NOT automatic exclusion
```

```text
Wants children soon ↔ Does not want children
→ compatibility score 0
→ NOT automatic exclusion
```

Future hard constraints require a separate explicit business and implementation decision.

---

## Explainability

Organizer-facing reason categories include:

### Relationship

- `RELATIONSHIP_INTENT_SAME`
- `RELATIONSHIP_INTENT_UNCERTAIN`
- `RELATIONSHIP_INTENT_CONFLICT`

### Values

- `VALUES_ALL_SHARED`
- `VALUES_PARTIALLY_SHARED`
- `VALUES_NONE_SHARED`

### Lifestyle

- `SOCIAL_STYLE_SAME`
- `SOCIAL_STYLE_MIDDLE_DIFFERENCE`
- `SOCIAL_STYLE_DIFFERENT`
- `DATE_STYLE_SAME`
- `DATE_STYLE_DIFFERENT`
- `HOLIDAY_STYLE_SAME`
- `HOLIDAY_STYLE_DIFFERENT`

### Family / Future

- `CHILDREN_PLAN_ALIGNED`
- `CHILDREN_PLAN_TIMING_DIFFERENCE`
- `CHILDREN_PLAN_UNCERTAIN`
- `CHILDREN_PLAN_MAJOR_DIFFERENCE`
- `MARRIAGE_VIEW_SAME`
- `MARRIAGE_VIEW_DIFFERENT`

These explanations are intended for organizers and are not psychological judgments about participants.

---

## Privacy

The repository must contain:

- no real participant data;
- no production credentials;
- no private questionnaire exports;
- no Google API secrets;
- no personally identifiable test fixtures.

Tests use synthetic participant data only.

PII is intentionally separated from compatibility scoring.

---

## Project Structure

```text
src/lib/
├── questionnaire/
│   ├── normalization.ts
│   ├── tokens.ts
│   └── types.ts
│
├── questionnaire-matching-adapter/
│   ├── adapter.ts
│   ├── config.ts
│   └── index.ts
│
└── matching/
    └── Phase 1 deterministic matching engine

docs/
├── questionnaire-mapping.md
└── real-questionnaire-scoring-contract.md
```

---

## Verification

Run the full verification suite:

```bash
npm install
npm test
npm run typecheck
npm run lint
npm run build
```

Additional repository check:

```bash
git diff --check
```

---

## Current Test Coverage

The project currently includes dedicated test suites for:

- questionnaire normalization;
- Bulgarian production labels;
- questionnaire → matching adapter;
- structural validation;
- matching normalization;
- scoring;
- coverage;
- deterministic behavior;
- edge cases.

The latest verified development baseline contains **351 passing tests** before implementation of the newly approved scoring contract.

---

## Current Status

### Completed

- Deterministic Phase 1 matching engine
- Woman × Man structural candidate generation
- Event-age eligibility
- Directional compatibility scoring
- Mutual harmonic score
- Coverage tracking
- Deterministic ranking and tie-breaking
- Synthetic test suite
- Real questionnaire normalization
- Bulgarian production-label boundary
- Questionnaire → matching adapter
- Safe `real-v1` matching configuration
- Approved real-questionnaire scoring contract

### In Progress / Next

- Implementation of the approved Q10/Q12/Lifestyle/Family scoring contract
- Google Sheets ingestion boundary
- Organizer-facing matching workflow

### Later

- Google Sheets API/client integration
- Organizer dashboard
- Structured Interests contract
- Communication receiving-preference contract
- Production event workflow
- Further scoring calibration based on organizer feedback

---

## Documentation

Detailed project contracts are available in:

- [`docs/questionnaire-mapping.md`](docs/questionnaire-mapping.md)
- [`docs/real-questionnaire-scoring-contract.md`](docs/real-questionnaire-scoring-contract.md)

These documents are the authoritative source for the production questionnaire mapping and approved real-questionnaire scoring semantics.

---

## Technology

- TypeScript
- Deterministic rule-based matching
- Integer basis-point scoring
- Explicit configuration and compatibility matrices
- Synthetic automated tests
- Privacy-aware questionnaire boundaries

No AI model is used to decide participant compatibility.

---

## Roadmap

```text
Questionnaire Normalization        ✅
        ↓
Bulgarian Production Boundary      ✅
        ↓
Questionnaire → Matching Adapter    ✅
        ↓
Real Scoring Contract              ✅
        ↓
Scoring Contract Implementation    ⏳
        ↓
Google Sheets Ingestion            ⏳
        ↓
Organizer Workflow / Dashboard     ⏳
        ↓
Production Event Use               ⏳
```

---

## About

**Singles of Sofia Match** is an internal matchmaking system being developed for real Singles of Sofia events.

The goal is not to automate human relationships, but to give organizers a consistent, transparent, and auditable tool for identifying potentially compatible participants from structured questionnaire data.

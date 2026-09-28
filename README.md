# 💘 Singles of Sofia Match — Explainable Matchmaking Engine

<p>
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Next.js-App-000000?logo=next.js&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/Matching-Deterministic-6C63FF" alt="Deterministic Matching" />
  <img src="https://img.shields.io/badge/Scoring-Explainable-2E8B57" alt="Explainable Scoring" />
  <img src="https://img.shields.io/badge/Tests-424%20Passing-brightgreen" alt="424 Passing Tests" />
  <img src="https://img.shields.io/badge/AI%20Matching-None-orange" alt="No AI Matching" />
  <img src="https://img.shields.io/badge/Status-Active%20Development-blue" alt="Active Development" />
</p>

**Singles of Sofia Match** is a deterministic and explainable matchmaking system designed for real **Singles of Sofia** events.

The project transforms questionnaire responses into structured compatibility signals, evaluates potential matches across multiple relationship dimensions, tracks scoring coverage separately from compatibility, and produces ranked match suggestions for organizers.

Unlike black-box recommendation systems, the matching logic is based on **explicit rules, matrices, deterministic scoring, and auditable reason codes**.

---

## 📋 Project Description

Singles of Sofia Match is being developed as the internal matching engine behind Singles of Sofia events.

Participants complete a Bulgarian questionnaire covering relationship intentions, values, future plans, lifestyle, desired partner qualities, interests and communication preferences.

The system processes those responses through several independent layers:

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
Compatibility Scores & Coverage
        ↓
Ranked Match Suggestions
        ↓
Organizer Dashboard
```

The architecture intentionally separates **data ingestion**, **questionnaire normalization**, **matching logic**, and the future **organizer interface**.

---

## ✨ Key Features

- **Deterministic Matching** — identical inputs always produce identical results.
- **Explainable Compatibility** — every score is derived from explicit business rules rather than hidden model behavior.
- **Directional Scoring** — compatibility is evaluated in both A→B and B→A directions.
- **Mutual Compatibility** — directional scores are combined through a harmonic mutual score.
- **Coverage Tracking** — missing information reduces scoring coverage instead of being treated as incompatibility.
- **Hard Constraints** — structural eligibility is evaluated before compatibility scoring.
- **Event Age Eligibility** — age is used for event eligibility only, never as a compatibility preference.
- **Bulgarian Questionnaire Support** — exact production Tally labels normalize into stable internal tokens.
- **Questionnaire Adapter** — real questionnaire data is converted safely into the matching-engine contract.
- **Privacy-Aware Design** — names, emails and social handles are separated from matching evidence.
- **Synthetic Test Data Only** — real participant information is never stored in repository fixtures.
- **No AI Match Decisions** — no LLMs, embeddings or semantic guessing decide compatibility.

---

## 🧠 Matching Model

The matching engine uses eight explicit compatibility dimensions:

| Dimension | Weight |
|---|---:|
| **Relationship Intentions** | 20% |
| **Values** | 20% |
| **Family / Future** | 20% |
| **Desired Qualities** | 15% |
| **Lifestyle** | 10% |
| **Interests** | 10% |
| **Communication / Affection** | 5% |
| **Profession** | 0% |

### Important Rules

- **Age** is used only for event eligibility.
- **Profession** is retained as profile information but contributes **0%** to compatibility.
- Missing soft answers reduce **coverage**, not compatibility.
- Known disagreement may legitimately produce a low or zero score.
- Missing information is never silently interpreted as a bad match.
- The scoring model introduces no hidden demographic preferences.

---

## 🔄 Directional & Mutual Compatibility

Compatibility is evaluated separately in both directions:

```text
Participant A → Participant B
Participant B → Participant A
```

This is especially important for signals such as desired partner qualities.

The two directional results are then combined into a mutual compatibility score using the existing harmonic scoring model.

This prevents one strongly positive direction from completely hiding a weak opposite direction.

---

## 🇧🇬 Bulgarian Questionnaire Support

The production questionnaire is completed in Bulgarian.

Structured Tally choices are normalized into stable internal tokens.

Example:

```text
Мъж | Men
→ man
```

```text
Сериозна връзка | Serious relationship 💕
→ serious
```

Participants are never expected to enter internal English identifiers.

Bulgarian free-text fields remain free text and are not automatically translated, classified or semantically interpreted.

---

## 🔌 Questionnaire → Matching Adapter

The adapter provides the boundary between the real questionnaire and the Phase 1 matching engine.

```text
NormalizedRealQuestionnaire
        ↓
Questionnaire Matching Adapter
        ↓
RawParticipantInput
```

The adapter currently handles:

- participant gender;
- event-eligibility age;
- caller-provided event policy;
- profession as a zero-weight signal;
- missing soft evidence;
- safe Desired Qualities mapping;
- privacy-safe diagnostics.

It intentionally excludes participant identity information from matching evidence.

The real-questionnaire adapter uses its own deterministic safe configuration:

```text
phase1-real-v1-safe-v1
```

Approved Q10/Q12/Family/Lifestyle scoring is an explicit opt-in adapter mode paired with the separate `phase1-real-v1-scoring-v1` configuration. Existing two-argument adapter calls and safe/default configurations retain their historical behavior.

For a complete in-memory event cohort, [`runRealV1EventMatching()`](docs/event-matching-orchestration.md) coordinates that scoring-mode adapter and the existing runner. It reports partial participant intake separately from engine exclusions, without parsing Sheets or Tally data.

[`projectOrganizerResult()`](docs/organizer-result-projection.md) turns a completed event result into a deterministic, JSON-safe, ID-only organizer view without rerunning matching or adding contact data.

---

## 🎯 Desired Qualities

Q13 describes what a participant wants in a partner.

Q17 describes qualities the participant associates with themselves.

The currently shared deterministic vocabulary is:

```text
ambitious
calm
caring
confident
good_looking
good_person
intelligent
mysterious
```

The system intentionally keeps these concepts separate:

```text
Q13: sense_of_humor
Q17: fun
```

They are **not assumed to mean the same thing**.

If a desired quality cannot be represented safely on the candidate side, the engine does not silently remove it and inflate the compatibility score.

---

## 📐 Approved Real Questionnaire Scoring Contract

A dedicated business contract defines the opt-in real-questionnaire scoring path.

The approved v1 contract includes:

- Q10 Relationship Intentions compatibility matrix
- Q12 symmetric Sørensen–Dice Values overlap
- Q14 Social Style compatibility
- Q19 Perfect Date compatibility
- Q20 Holiday Preference compatibility
- Q15 Children Plan compatibility
- Q21 Marriage View compatibility
- proportional Lifestyle coverage
- proportional Family / Future coverage

Detailed matrices and business rules are documented in:

**[`docs/real-questionnaire-scoring-contract.md`](docs/real-questionnaire-scoring-contract.md)**

The scoring contract is documented separately so business rules remain auditable and versionable instead of being hidden inside implementation code.

---

## 🏗️ Architecture

The project follows a layered architecture with clear boundaries between external data, normalization and scoring.

### Questionnaire Layer

Responsible for:

- validating raw questionnaire data;
- Bulgarian production-label normalization;
- canonical token generation;
- deterministic diagnostics;
- keeping identity/profile/matching signals separate.

### Questionnaire Matching Adapter

Responsible for:

- converting normalized questionnaire data into the matching-engine input contract;
- enforcing safe missing-state behavior;
- separating PII from compatibility data;
- mapping only approved matching signals.

### Matching Engine

Responsible for:

- participant validation;
- structural candidate generation;
- event eligibility;
- hard constraints;
- directional compatibility scoring;
- scoring coverage;
- harmonic mutual compatibility;
- deterministic ranking;
- reason codes and metadata.

### Future Integration Layer

Will handle:

- Google Sheets row parsing;
- event imports;
- organizer workflow;
- production event execution.

---

## 🧰 Technology Stack

```text
Application:
├── TypeScript
├── Next.js
└── Node.js / npm

Matching:
├── Deterministic rule-based scoring
├── Integer basis points
├── Directional compatibility
├── Harmonic mutual scoring
├── Coverage tracking
└── Explicit configuration & matrices

Questionnaire:
├── Bulgarian production normalization
├── Canonical token mapping
├── Questionnaire → Matching adapter
└── Privacy-safe diagnostics

Quality:
├── Synthetic automated tests
├── TypeScript type checking
├── ESLint
├── Production build verification
└── Git diff validation
```

---

## 📁 Project Structure

```text
singles-of-sofia-match/
├── src/
│   └── lib/
│       ├── questionnaire/
│       │   ├── normalization.ts
│       │   ├── tokens.ts
│       │   ├── types.ts
│       │   └── __tests__/
│       │
│       ├── questionnaire-matching-adapter/
│       │   ├── adapter.ts
│       │   ├── config.ts
│       │   ├── index.ts
│       │   └── __tests__/
│       │
│       └── matching/
│           ├── scoring
│           ├── normalization
│           ├── constraints
│           ├── configuration
│           └── tests
│
├── docs/
│   ├── questionnaire-mapping.md
│   └── real-questionnaire-scoring-contract.md
│
├── package.json
├── AGENTS.md
└── README.md
```

---

## 🧪 Testing & Verification

The project currently has dedicated test coverage for:

- questionnaire normalization;
- Bulgarian production labels;
- malformed questionnaire inputs;
- matching adapter behavior;
- PII exclusion;
- missing evidence;
- structural validation;
- event eligibility;
- compatibility scoring;
- coverage calculations;
- deterministic ordering;
- matching edge cases;
- integration between questionnaire normalization, adapter and scoring.

Latest verified baseline:

```text
Questionnaire tests: 264
Adapter tests:       28
Matching tests:      78
Event matching:      29
Organizer results:   25
--------------------------------
Total:              424 passing
```

Run the full verification suite:

```bash
npm install
npm test
npm run typecheck
npm run lint
npm run build
git diff --check
```

---

## 🚀 Local Development

### Prerequisites

- **Node.js**
- **npm**
- **Git**

### Clone the Repository

```bash
git clone https://github.com/s-badev/singles-of-sofia-match.git
cd singles-of-sofia-match
```

### Install Dependencies

```bash
npm install
```

### Run Development Environment

```bash
npm run dev
```

### Run Tests

```bash
npm test
```

### Production Verification

```bash
npm run typecheck
npm run lint
npm run build
```

---

## 🔐 Privacy & Data Safety

This repository must not contain real participant data.

Development uses synthetic fixtures only.

The following participant information is explicitly separated from compatibility scoring:

```text
Name
Email
Instagram / Facebook
```

The project must also contain no:

- Google credentials;
- API secrets;
- private Sheets exports;
- production participant datasets;
- screenshots containing participant PII.

---

## 📚 Documentation

### Questionnaire Mapping

[`docs/questionnaire-mapping.md`](docs/questionnaire-mapping.md)

Defines:

- the 21-field real questionnaire;
- Bulgarian production labels;
- canonical internal tokens;
- normalization behavior;
- adapter readiness;
- unresolved questionnaire boundaries.

### Real Questionnaire Scoring Contract

[`docs/real-questionnaire-scoring-contract.md`](docs/real-questionnaire-scoring-contract.md)

Defines:

- approved v1 compatibility matrices;
- Values scoring;
- Lifestyle subweights;
- Family / Future subweights;
- coverage behavior;
- explainability rules;
- deferred scoring decisions.

### Event Matching Orchestration

[`docs/event-matching-orchestration.md`](docs/event-matching-orchestration.md)

Defines the in-memory event input/output contract, partial intake failures, fixed scoring config, privacy boundary, and reuse of the Phase 1 runner.

### Organizer Result Projection

[`docs/organizer-result-projection.md`](docs/organizer-result-projection.md)

Defines the read-only `organizer-v1` ID-only result, ranking and pair views, intake/exclusion separation, and audit metadata.

---

## 🗺️ Roadmap

### ✅ Completed

- Deterministic Phase 1 matching engine
- Structural Woman × Man candidate generation
- Event age eligibility
- Directional compatibility scoring
- Harmonic mutual score
- Coverage tracking
- Deterministic ranking and tie-breaking
- Bulgarian questionnaire normalization
- Exact production Tally label support
- Questionnaire → Matching adapter
- Safe `real-v1` configuration
- Approved real-questionnaire scoring contract
- Opt-in real-questionnaire scoring implementation
- Event matching orchestration
- Organizer result projection
- 424-test verified baseline

### 🔄 In Progress

- Google Sheets ingestion contract

### 📌 Planned

- Google Sheets API/client integration
- Organizer dashboard
- Event import workflow
- Match review interface
- Exportable organizer results
- Structured Interests contract
- Communication receiving-preference contract
- Production deployment

---

## 🎯 Project Goal

The goal of Singles of Sofia Match is not to automate human relationships.

It is to provide event organizers with a **consistent, explainable and auditable decision-support tool** for identifying potentially compatible participants from structured questionnaire data.

The system deliberately favors transparent rules over opaque recommendations.

---

## 👤 Author

**Stefan Badev**

- GitHub: [s-badev](https://github.com/s-badev)
- Project: **Singles of Sofia Match**

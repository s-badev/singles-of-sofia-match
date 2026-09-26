# Real questionnaire Phase 1 scoring contract

**Status:** APPROVED V1 SCORING CONTRACT

**Scope:** Real Singles of Sofia questionnaire, Phase 1 business scoring semantics.

This document is the authoritative v1 business contract for the signals below. It does not itself change runtime behavior. The current `real-v1` adapter and matching engine remain unchanged until a later implementation branch applies this contract. In particular, the adapter currently leaves Q10, Q12, Q14, Q15, Q19, Q20, and Q21 unavailable to scoring; the approved rules below are an implementation target, not a description of scoring already running.

For these listed signals, this approval resolves the scoring decisions previously left open in `docs/questionnaire-mapping.md`; that document's other questionnaire, ingestion, and product gaps remain separate. Its text is not changed in this task.

## 1. Existing model boundaries

| Dimension | Fixed top-level weight |
| --- | ---: |
| Relationship intentions | 20% |
| Values | 20% |
| Family / Future | 20% |
| Desired qualities | 15% |
| Lifestyle | 10% |
| Interests | 10% |
| Communication / Affection | 5% |
| Profession | 0% |

These weights do not change. Age remains solely event eligibility, with no score, coverage, ranking, tie-break, or age-gap influence. Woman × Man structural pairing, the existing Q13 desired-qualities → Q17 candidate self-qualities safety contract, directional evaluation, harmonic mutual scoring, and ranking/tie-breaking remain unchanged. Profession contributes zero effective scoring weight and cannot change a compatibility score or pair outcome.

Business percentages map to integer basis points: 100% = `10,000`, 90% = `9,000`, and 65% = `6,500`. Calculated basis-point results use deterministic half-up rounding. This contract does not require floating-point runtime scoring.

**Missing soft evidence is not incompatibility.** A known disagreement can score low or zero with coverage. An unavailable component has a `null` score and zero coverage for that component; it must not be converted to a zero-compatibility answer. If some approved subdimensions are available, only their approved subweights contribute coverage, and missing subdimensions do not enter the score numerator as zero.

## 2. Q10 — relationship intention

The canonical answers are `serious`, `casual_flirt`, and `not_sure`. The approved matrix is symmetric; cells are business percentages.

| Q10 | `serious` | `casual_flirt` | `not_sure` |
| --- | ---: | ---: | ---: |
| `serious` | 100 | 0 | 50 |
| `casual_flirt` | 0 | 100 | 50 |
| `not_sure` | 50 | 50 | 60 |

Matching confirmed intentions have strongest alignment. `serious` versus `casual_flirt` is a known goal conflict scoring 0, **not** a hard exclusion. `not_sure` is an answered category, neither missing nor `no_preference`; two uncertain answers score 60 because uncertainty is not confirmed alignment. Two valid answers give the Relationship Intentions dimension full coverage. If either answer is unavailable, its score is `null` and coverage is zero. The directional engine may evaluate both A → B and B → A, but this matrix itself is mathematically symmetric.

## 3. Q12 — relationship values

Q12 is an unordered, equal-priority selection of up to three exact canonical tokens: `good_communication`, `trust`, `fun_together`, `shared_values_and_goals`, `attraction`, `support`, and `independence`. It is not inherently directional.

For nonempty canonical sets A and B, approved v1 scoring is symmetric Sørensen–Dice overlap:

`scoreBps = roundHalfUp(10,000 × (2 × |A ∩ B|) / (|A| + |B|))`

| Selection relationship | Score |
| --- | ---: |
| Same 3 of 3 | 100% / 10,000 bps |
| Both select 3, share 2 | 66.67% / 6,667 bps |
| Both select 3, share 1 | 33.33% / 3,333 bps |
| Share none | 0% / 0 bps |
| One selects 1, other 3, shared one | 50% / 5,000 bps |
| One selects 2, other 3, both smaller-set items shared | 80% / 8,000 bps |

Only exact canonical-token equality counts. There are no synonyms, semantic similarity, directional containment, participant-specific weights, or Q11 weighting. If either answer is missing or empty, Values has a `null` score and zero coverage; two valid nonempty sets with no common token instead score zero with full coverage. A later implementation must replace the current Values scorer's subject-denominator, potentially asymmetric behavior with this symmetric contract. The questionnaire itself supplies no asymmetry.

## 4. Lifestyle — Q14, Q19, and Q20

Lifestyle retains its 10% top-level weight. Its approved internal subweights are Q14 Social style 40% (`4,000` subweight bps), Q19 Perfect date 30% (`3,000`), and Q20 Holiday preference 30% (`3,000`).

### Q14 — social style

| Q14 | `extrovert` | `middle` | `introvert` |
| --- | ---: | ---: | ---: |
| `extrovert` | 100 | 80 | 65 |
| `middle` | 80 | 100 | 80 |
| `introvert` | 65 | 80 | 100 |

An exact match scores 100. `middle` is moderately compatible with either endpoint; extrovert/introvert difference is meaningful but not severe. This symmetric matrix neither assumes “opposites attract” nor infers hidden personality traits.

### Q19 — perfect date style

| Q19 | `cozy_dinner_tv_conversation` | `restaurant_dinner` | `club_together` | `cultural_event` |
| --- | ---: | ---: | ---: | ---: |
| `cozy_dinner_tv_conversation` | 100 | 65 | 65 | 65 |
| `restaurant_dinner` | 65 | 100 | 65 | 65 |
| `club_together` | 65 | 65 | 100 | 65 |
| `cultural_event` | 65 | 65 | 65 | 100 |

The exact-similarity contract scores the same answer 100 and any different valid answer 65. V1 does not invent a special relationship between two different date styles.

### Q20 — holiday preference

| Q20 | `relaxing_on_beach` | `mountains_hiking` | `exploring_cities` | `home_with_family_friends` |
| --- | ---: | ---: | ---: | ---: |
| `relaxing_on_beach` | 100 | 65 | 65 | 65 |
| `mountains_hiking` | 65 | 100 | 65 | 65 |
| `exploring_cities` | 65 | 65 | 100 | 65 |
| `home_with_family_friends` | 65 | 65 | 65 | 100 |

The same answer scores 100; any different valid answer scores 65. A single Q20 answer does not establish travel frequency, activity level, introversion/extroversion, or family orientation.

### Lifestyle score and coverage

A subquestion is available only when both participants have valid answers to it. The Lifestyle score is the half-up-rounded, subweight-weighted mean of **available** subquestion scores: `roundHalfUp(Σ(subweightBps × scoreBps) / Σ(available subweightBps))`. Lifestyle coverage is the sum of those available internal subweights; if none are available, score is `null` and coverage is zero.

| Available evidence | Lifestyle coverage |
| --- | ---: |
| Q14 + Q19 + Q20 | 100% |
| Q14 + Q19 | 70% |
| Q14 + Q20 | 70% |
| Q19 + Q20 | 60% |
| Q14 only | 40% |
| Q19 only | 30% |
| Q20 only | 30% |
| None | 0%; score unavailable |

Missing subquestions are excluded from the weighted mean, not scored as zero. Implementing this requires categorical Lifestyle subdimensions and proportional coverage rather than the current scale/range Lifestyle contract.

## 5. Family / Future — Q15 and Q21

Family / Future retains its 20% top-level weight. Its approved internal subweights are Q15 Children plan 70% (`7,000` subweight bps) and Q21 Marriage view 30% (`3,000`).

### Q15 — children plan

These are the authoritative **v1 calibration values**. The matrix is symmetric and every cell is a soft compatibility percentage.

| Q15 | `within_3_years` | `someday_not_soon` | `not_sure` | `do_not_want` |
| --- | ---: | ---: | ---: | ---: |
| `within_3_years` | 100 | 45 | 35 | 0 |
| `someday_not_soon` | 45 | 100 | 65 | 10 |
| `not_sure` | 35 | 65 | 70 | 40 |
| `do_not_want` | 0 | 10 | 40 | 100 |

Near-term children versus not wanting children is a severe known disagreement scoring 0. Someday-but-not-soon versus not wanting children scores 10; near-term versus someday is a meaningful timing difference. `not_sure` is evidence, not missing, and mutual uncertainty scores 70 rather than confirmed-alignment 100. Neither zero nor ten creates a hard exclusion in v1.

### Q21 — marriage view

| Q21 | `want_marriage` | `open_to_marriage` | `marriage_not_necessary` |
| --- | ---: | ---: | ---: |
| `want_marriage` | 100 | 90 | 60 |
| `open_to_marriage` | 90 | 100 | 80 |
| `marriage_not_necessary` | 60 | 80 | 100 |

`marriage_not_necessary` does **not** mean refusal to marry. Being open to marriage is highly compatible with wanting it, but not identical. A score of 60 represents a meaningful difference in stated priority, not a veto. Q21 creates no hard constraint.

### Family / Future score and coverage

Each subquestion is available only when both participants have valid answers. The Family / Future score is the half-up-rounded, subweight-weighted mean of available Q15 and Q21 scores, using the same available-only calculation as Lifestyle. Coverage is the sum of available subweights.

| Available evidence | Family / Future coverage |
| --- | ---: |
| Q15 + Q21 | 100% |
| Q15 only | 70% |
| Q21 only | 30% |
| Neither | 0%; score unavailable |

Missing answers reduce coverage; known low compatibility lowers score. Missing never becomes zero compatibility. Later implementation must extend the current single `familyPlan` engine answer into these two categorical subdimensions with proportional coverage.

## 6. Q16 — Communication / Affection

The canonical answers are `with_words`, `physical_touch`, `with_actions`, and `quality_time`. The approved v1 policy is **UNSCORED**. Q16 asks how a participant **expresses** affection, not how they prefer to **receive** it; expression must not be converted into a receiving preference.

Communication / Affection therefore has a `null` score and zero coverage. Its existing 5% top-level weight is not redistributed, and no symmetric expression-similarity proxy is used. Future scoring needs an explicit receiving-preference signal or another separately approved contract.

With Q9 Interests (10%) still lacking an approved structured Bulgarian taxonomy and Q16 (5%) unscored, the real questionnaire's maximum aggregate scoring coverage **after** Q10, Q12, Lifestyle, and Family / Future are implemented is 85%, assuming all their answers and reciprocal Desired Qualities evidence are available. This is expected, not a bug, and the unavailable 15% is not redistributed. It is not a claim that the current runtime already reaches 85%.

## 7. Directionality and explainability

| Signal | Approved v1 semantics |
| --- | --- |
| Q10 | Symmetric matrix |
| Q12 | Symmetric Dice |
| Q14 | Symmetric matrix |
| Q19 | Symmetric matrix |
| Q20 | Symmetric matrix |
| Q15 | Symmetric matrix |
| Q21 | Symmetric matrix |
| Q16 | Unscored |

The wider pipeline remains directional through evidence such as A's Q13 desired qualities against B's Q17 self qualities, and independently B's Q13 against A's Q17. Its A → B / B → A architecture does not make these approved self-answer comparisons asymmetric.

Approved conceptual reason categories for organizer-facing explanation are:

| Dimension | Reason categories |
| --- | --- |
| Relationship Intentions | `RELATIONSHIP_INTENT_SAME`, `RELATIONSHIP_INTENT_UNCERTAIN`, `RELATIONSHIP_INTENT_CONFLICT` |
| Values | `VALUES_ALL_SHARED`, `VALUES_PARTIALLY_SHARED`, `VALUES_NONE_SHARED` |
| Lifestyle | `SOCIAL_STYLE_SAME`, `SOCIAL_STYLE_MIDDLE_DIFFERENCE`, `SOCIAL_STYLE_DIFFERENT`, `DATE_STYLE_SAME`, `DATE_STYLE_DIFFERENT`, `HOLIDAY_STYLE_SAME`, `HOLIDAY_STYLE_DIFFERENT` |
| Family / Future | `CHILDREN_PLAN_ALIGNED`, `CHILDREN_PLAN_TIMING_DIFFERENCE`, `CHILDREN_PLAN_UNCERTAIN`, `CHILDREN_PLAN_MAJOR_DIFFERENCE`, `MARRIAGE_VIEW_SAME`, `MARRIAGE_VIEW_DIFFERENT` |

These are organizer-facing concepts, not participant-facing psychological conclusions or runtime reason-code changes in this documentation task.

## 8. Worked synthetic examples

**Case A — severe, soft disagreement.** A answers `serious`, `within_3_years`, `want_marriage`; B answers `casual_flirt`, `do_not_want`, `marriage_not_necessary`. Q10 = 0%, Q15 = 0%, Q21 = 60%, and Family / Future = 18% because `0.70 × 0 + 0.30 × 60 = 18`. These known disagreements lower scores but do not automatically exclude the pair.

**Case B — alignment outweighs modest Lifestyle differences.** Both answer `serious`, select three Values with two shared, and have exactly aligned children and marriage answers. One selects `extrovert` and the other `introvert` for Q14; their valid Q20 answers differ; Q19 is missing. Q10 = 100%, Values = 66.67% (`6,667` bps), Family / Future = 100%, Q14 = 65%, Q20 = 65%, Lifestyle score = 65%, and Lifestyle coverage = 70%. Lifestyle's 10% top-level weight means these differences cannot overwhelm the stronger Relationship, Values, and Family alignment by themselves.

**Case C — strong qualities do not erase Family disagreement.** Reciprocal Q13 → Q17 Desired Qualities compatibility is 100%, while Q15 and Q21 have the same disagreement as Case A. Family / Future = 18% at its unchanged 20% top-level weight; Desired Qualities = 100% at its unchanged 15% weight. Neither dimension is a hard veto, and strong qualities do not erase the known Family disagreement.

## 9. No new hard constraints

This v1 contract adds **no new hard constraints**. Q10 `serious` versus `casual_flirt` scores zero rather than excluding a pair. Severe Q15 children-plan conflicts score zero or ten as the matrix specifies rather than excluding a pair. Q21 differences are scoring only. Promoting any of these to a hard constraint requires a separate, explicit business contract and implementation decision.

## 10. Deferred beyond this v1 contract

- **Q9 Interests:** Bulgarian free-text hobbies have no approved deterministic taxonomy or structured-interest input, so they remain unscored. No translation, English-keyword search, stemming, or semantic inference is permitted.
- **Q11 Shared-interest importance:** There is no approved participant-specific weighting rule; Q11 does not dynamically modify Interests or any top-level weight.
- **Q18 Red flag:** The questionnaire supplies no candidate-side factual evidence. Q18 does not create hard constraints, candidate attributes, or penalties.
- **Q13/Q17 form selection limits:** Product/form maximum-selection questions remain separate. The existing safe directional Q13/Q17 contract—including `sense_of_humor` remaining distinct from `fun`—does not change.

## 11. Later implementation and calibration

The later scoring implementation must map Q10 to a categorical self-answer matrix; replace current subject-denominator Q12 Values scoring with symmetric Dice; represent Q14/Q19/Q20 as categorical Lifestyle subanswers with 40/30/30 weights, their matrices, and proportional coverage; and represent Q15/Q21 as separate categorical Family / Future subanswers with 70/30 weights, matrices, and proportional coverage. Q16 stays missing and unscored. Coordinated future changes may be needed in matching types, the adapter, scorer, configuration, validation, reason codes, tests, and version/config metadata as appropriate. None is made by this document.

The matrix numbers are approved **v1 calibration**, not psychological probabilities. Organizer feedback, observed event outcomes, and product evidence may inform later recalibration, but any change must be explicit, reviewed, tested, and versioned/configured appropriately. There is no automatic learning, adaptive scoring, or AI/ML calibration in v1.

## 12. Final contract summary

| Signal | Approved v1 policy | Core rule |
| --- | --- | --- |
| Q10 | Symmetric | 3×3 intention matrix |
| Q12 | Symmetric | Sørensen–Dice exact-token overlap |
| Q14 | Symmetric | 40% of Lifestyle; 100/80/65 matrix |
| Q19 | Symmetric | 30% of Lifestyle; same 100 / different 65 |
| Q20 | Symmetric | 30% of Lifestyle; same 100 / different 65 |
| Q15 | Symmetric | 70% of Family / Future; approved 4×4 v1 matrix |
| Q21 | Symmetric | 30% of Family / Future; approved 3×3 v1 matrix |
| Q16 | Unscored | No expression → receiving inference |

There are no new hard constraints. Top-level weights stay unchanged. Missing soft evidence lowers coverage rather than compatibility. Runtime implementation remains pending after this documentation-only task.

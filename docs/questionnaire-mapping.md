# Real questionnaire to Phase 1 matching mapping

## 1. Purpose and scope

This document specifies how the 21 fields in the current Singles of Sofia questionnaire relate to the deterministic Phase 1 pre-event matching domain. The standalone `src/lib/questionnaire-matching-adapter/` implements only the safe subset described below; this document does not approve the unresolved scoring contracts.

The specification has three goals:

1. Preserve questionnaire answers without inventing participant preferences or semantic meaning.
2. Identify the signals that the current engine can represent deterministically.
3. Make every product decision and engine-contract gap explicit before production mapping begins.

The Bulgarian-led bilingual option texts in the production Tally form are the authoritative structured inputs for `real-v1`. Normalization trims outer whitespace, applies Unicode NFKC, and then performs an exact case-sensitive lookup. Existing English-only labels remain explicit legacy compatibility aliases; they are not values participants are expected to submit. No spelling correction, translation, case folding, fuzzy matching, or inferred alias is permitted.

Google Sheets serialization is a separate future ingestion boundary. A future parser will convert Sheet headers, cells, and multi-select serialization into `RawRealQuestionnaireResponse` before `normalizeRealQuestionnaire()` runs; this document does not define or implement that parser. Its exact headers, values, delimiters, identifiers, whitespace, and emoji handling must first be verified with a sanitized synthetic Sheet row. All examples are synthetic. No real participant data belongs in source control, documentation examples, test fixtures, logs, or participant-facing explanations.

## 2. Current matching architecture assumptions

Phase 1 remains a deterministic, explainable pre-event engine with:

- a structural Woman x Man candidate cross-product;
- A -> B and B -> A evaluation followed by a harmonic mean for mutual compatibility;
- separate directional coverage;
- hard-constraint evaluation before scoring;
- reason codes and evidence for explainability;
- Top N rankings with deterministic tie-breaking; and
- versioned normalization, algorithm, and scoring configuration metadata.

The current dimension weights remain unchanged by this specification:

| Dimension | Weight |
|---|---:|
| Relationship intentions | 20% |
| Values | 20% |
| Family / future plans | 20% |
| Desired partner qualities | 15% |
| Lifestyle | 10% |
| Interests | 10% |
| Communication / affection | 5% |
| Profession | 0% |

Scores and coverage remain separate concepts. When an answer cannot be scored without guessing, it supplies no score and lowers coverage as appropriate; it must not be converted into a zero-compatibility mismatch.

### Age is eligibility data only

Participant age is compared only with the event's inclusive, gender-specific age bands. It has no effect on a compatibility score, either directional score, mutual score, ranking, deterministic tie-break, or any age-gap bonus or penalty. For an eligible participant, age also has zero effect on A -> B coverage, B -> A coverage, aggregate compatibility coverage, or any compatibility-dimension denominator. The questionnaire does not contain, and this specification does not introduce, a preferred partner age range. Age is solely a hard event-eligibility condition.

### Gender and the `acceptedGenders` bridge

Q4 records only the participant's own gender. It does not ask which genders the participant wants to be matched with.

Current Singles of Sofia events use separate Woman and Man pools, and the current engine also expects `acceptedGenders` while generating Woman x Man pairs. For this event format, populating `acceptedGenders` with the opposite pool is only a technical compatibility bridge derived from event policy. It is not a questionnaire answer, an inferred participant preference, or a claim about the participant. Redesigning gender or partner-preference architecture is outside this specification.

### PII and personal-data boundary

Name, email, and Instagram/Facebook are PII and operational data. The three-word self-description and raw hobbies may also contain identifying or sensitive personal text and should receive the same conservative handling even though they are classified as profile or future-signal fields below.

Those PII and free-text profile fields must remain outside:

- compatibility scoring inputs;
- reusable scoring-configuration hashes;
- participant-facing scoring evidence and explanations; and
- fixtures or examples containing real participant data.

The adapter uses a caller-supplied opaque participant ID and excludes Q1-Q3, Q7, and Q9 raw text from matching input, diagnostics, and hashes. Operational/profile records may reference the same participant ID but remain separate from the scoreable questionnaire payload. It copies `questionnaireVersion` from the questionnaire module's `REAL_QUESTIONNAIRE_SCHEMA_VERSION`, not from caller input.

Profession is a separate zero-weight boundary case. It is not classified as PII by this specification. The standalone `real-v1` questionnaire contract stores Q8 as `profile.profession`; the adapter passes a present value unchanged to the raw matching-domain `answers.profession` field, or emits `{ state: "missing" }` when absent. The existing matching normalizer subsequently canonicalizes that string, so exact Bulgarian formatting remains in the questionnaire/profile representation, not necessarily in the engine's normalized representation. Profession may be present in matching-domain input, serialization, and the run input hash. Nevertheless, its configured weight is fixed at zero: it contributes no compatibility points or effective matching weight and must not affect either directional score, the mutual pair outcome, ranking, or scoring.

## 3. Full questionnaire mapping

`Score now?` describes whether the answer can safely participate in deterministic scoring under this proposed mapping. `Pending approval` is not permission to use a provisional matrix.

`RawRealQuestionnaireResponse` intentionally declares every raw field optional at the TypeScript boundary so incomplete or malformed external payloads can be represented safely. That TypeScript optionality does not mean those questions are optional in the real form. The standalone `real-v1` normalization policy treats Q1-Q6 as established required and Q7-Q21 as having unresolved requiredness. A missing Q7-Q21 answer may normalize to `null` without a `REQUIRED_FIELD_MISSING` diagnostic; whether a future live form or product flow requires those answers remains a separate decision.

| # | Real field | Input type | Canonical field | Classification | Matching dimension | Directional? | Hard constraint? | Score now? | Weight / subweight | Notes / unresolved decision |
|---:|---|---|---|---|---|---|---|---|---|---|
| 1 | Name | Required free text | `operational.name` | PII | None | No | No | No | 0% | Identity/display only; exclude from matching input and scoring evidence. |
| 2 | Email | Required free text | `operational.email` | PII | None | No | No | No | 0% | Contact/operations only; exclude from matching input. |
| 3 | Instagram / Facebook | Required free text | `operational.socialHandle` | PII | None | No | No | No | 0% | Contact/reference only; exclude from matching input. |
| 4 | Gender | Required single-select | `participant.gender` | STRUCTURAL | None | No | Yes - structural pool eligibility | No | 0% | Generates Woman x Man candidates. `acceptedGenders` is supplied only as an event-policy bridge, never as a questionnaire-derived preference. |
| 5 | Age | Required number | `participant.age` | EVENT_ELIGIBILITY | None | No | Yes - event age band | No | 0% | Solely event eligibility; no compatibility, directional coverage, aggregate coverage, denominator, ranking, tie-breaking, or age-gap influence. |
| 6 | Height | Required number (cm) | `profile.heightCm` | PROFILE | None | No | No | No | 0% | No desired-height question exists; do not infer one or create a height rule. |
| 7 | Describe yourself in three words | Free text | `profile.threeWordDescriptionRaw` | PROFILE | None | No | No | No | 0% | Preserve trimmed Bulgarian text only. Do not translate, enforce exactly three words, or infer traits. |
| 8 | Profession / What do you do for a living? | Free text; requiredness unresolved for real-v1 normalization | `profile.profession` | PROFILE / ZERO-WEIGHT MATCHING FIELD | Profession | No | No | No | 0% fixed | Preserve trimmed Bulgarian profession text without translation or classification. The adapter maps this to raw matching-domain `answers.profession`; that field may remain in engine input, serialization, and run input hashing, but contributes no compatibility points, effective weight, pair outcome, ranking, or scoring influence. |
| 9 | Hobbies / interests | Free text | `profile.hobbiesRaw` | FUTURE_SIGNAL | Interests | Not with current data | No | No | 10% dimension remains configured; 0% usable coverage | Preserve trimmed Bulgarian text but do not derive tags, translate it, or search it for English keywords. Production treatment requires an approved deterministic Bulgarian taxonomy or continued non-scoring. |
| 10 | Relationship type / intention | Single-select; requiredness unresolved for real-v1 normalization | `answers.relationshipIntent` | MATCHING_SIGNAL | Relationship intentions | Matrix-capable, but no explicit partner preference | No | Pending approval | 20% | Canonicalization is safe. Scoring requires an approved, versioned matrix; do not reuse synthetic percentages. |
| 11 | Importance of shared interests | Integer scale; `real-v1` ingests 0-10 while the reported 0-10 / 1-10 product inconsistency remains unresolved | `answers.sharedInterestsImportance` | FUTURE_SIGNAL | Interests | Potentially, if later used as subject-specific strength | No | No | No modifier approved; base dimension remains 10% | Preserve 0 and emit `Q11_ZERO_RANGE_AMBIGUITY`; assign it no scoring meaning. Store separately from interest content. Dynamic weighting would extend the fixed-weight contract and requires approval. |
| 12 | Most important in a relationship | Unordered multi-select, up to 3 | `answers.relationshipValues` | MATCHING_SIGNAL | Values | No inherent questionnaire direction; current scorer can differ by direction | No | Canonicalize/store only; production scoring blocked | 20% | Equal-priority tokens are safe to map. Current subject-total normalization can create directional asymmetry, so the production scoring contract requires an explicit decision. |
| 13 | Qualities that attract you most | Unordered multi-select; reported choose-2 / up-to-3 inconsistency | `answers.desiredPartnerQualities` | MATCHING_SIGNAL | Desired partner qualities | Yes - desired qualities -> candidate self-qualities | No | Yes, together with Q17 | 15% | Equal priority because no order is captured. Use exact shared tokens only. Final maximum selection count is unresolved. |
| 14 | Social style | Single-select; requiredness unresolved for real-v1 normalization | `answers.socialStyle` | MATCHING_SIGNAL | Lifestyle | Not inherently; matrix may be evaluated both ways | No | No | Lifestyle total 10%; subweight unresolved | Requires a categorical contract and approved matrix. Do not encode as a synthetic 1-5 scale. |
| 15 | Having kids | Single-select; requiredness unresolved for real-v1 normalization | `answers.childrenPlan` | MATCHING_SIGNAL | Family / future plans | Not an explicit partner preference; matrix-capable | No | No | Family/Future total 20%; subweight unresolved | Requires an approved children-plan matrix and a Family/Future subdimension contract alongside Q21. |
| 16 | How do you show affection? | Single-select; requiredness unresolved for real-v1 normalization | `answers.affectionExpression` | FUTURE_SIGNAL | Communication / affection | No; expression is not receiving preference | No | No | Communication/Affection total 5%; no usable subweight approved | Do not infer how the participant wants to receive affection. Similarity-only use or a new question requires approval. |
| 17 | How would your friends describe you? | Multi-select; maximum unknown | `answers.selfDescribedQualities` | MATCHING_SIGNAL | Desired partner qualities | Candidate-side of Q13 -> Q17 direction | No | Yes, together with Q13 | Part of the 15% Desired Qualities dimension | Use exact shared tokens. `fun` is not automatically equivalent to Q13 `sense_of_humor`. |
| 18 | Biggest red flag | Single-select; requiredness unresolved for real-v1 normalization | `answers.redFlagPreference` | FUTURE_SIGNAL | None currently | No evaluable direction | No | No | 0% | No candidate-side negative fact exists. Keep informational; never infer negative traits or create a deal breaker. |
| 19 | Perfect date night | Single-select; requiredness unresolved for real-v1 normalization | `answers.dateStyle` | MATCHING_SIGNAL | Lifestyle | Not inherently; matrix may be evaluated both ways | No | No | Lifestyle total 10%; subweight unresolved | Requires a categorical contract and approved matrix. |
| 20 | Holiday preference | Single-select; requiredness unresolved for real-v1 normalization | `answers.holidayStyle` | MATCHING_SIGNAL | Lifestyle | Not inherently; matrix may be evaluated both ways | No | No | Lifestyle total 10%; subweight unresolved | Requires a categorical contract and approved matrix. |
| 21 | View on marriage | Single-select; requiredness unresolved for real-v1 normalization | `answers.marriageView` | MATCHING_SIGNAL | Family / future plans | Not an explicit partner preference; matrix-capable | No | No | Family/Future total 20%; subweight unresolved | Requires an approved marriage-view matrix and a Family/Future subdimension contract alongside Q15. |

## 4. Canonical token tables

Tokens are stable snake_case identifiers for exact questionnaire options. They do not imply compatibility scores or semantic equivalence beyond the source label. The production labels below reproduce the verified Tally option text after outer trimming, including existing spelling, emojis, punctuation, slash placement, capitalization, and internal spacing. Escaped `\|` characters in these Markdown tables render as literal `|` characters; the TypeScript lookup keys contain no backslash.

English-only entries are retained solely as legacy compatibility aliases. No standalone Bulgarian fragment, corrected spelling, removed emoji, or other variant is accepted unless it is explicitly listed.

### Structural gender

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Мъж \| Men | Man | `man` |
| Жена \| Women | Woman | `woman` |

### Q10 - relationship intention

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Сериозна връзка \| Serious relationship 💕 | Serious relationship | `serious` |
| По-неангажираща връзка \| Casual/ Flirt🙂 | Casual / Flirt | `casual_flirt` |
| Все още не знам \| I am not sure yet | I am not sure yet | `not_sure` |

### Q12 - relationship values

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Добра комуникация \| Good communication | Good communication | `good_communication` |
| Доверие \| Trust | Trust | `trust` |
| Забавление \| Fun together | Fun together | `fun_together` |
| Споделени ценности и цели \| Shared values and goals | Shared values and goals | `shared_values_and_goals` |
| Привличане \| Attraction | Attraction | `attraction` |
| Подкрепа \| Support | Support | `support` |
| Свобода \| Independence | Independence | `independence` |

### Q13 - desired partner qualities

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Визия\|Добър външен вид | Good looking | `good_looking` |
| Увереност\| Confidence | Confidence | `confident` |
| Интелигентност\| Intelligent | Intelligent | `intelligent` |
| Чуство за хумор \| Has a sense of humor | Has a sense of humor | `sense_of_humor` |
| Доброта \| Is a good person | Is a good person | `good_person` |
| Грижа \| Care | Care | `caring` |
| Амбиция \| Ambition | Ambition | `ambitious` |
| Спокойствие \| To be Calm | Calm | `calm` |
| Мистерия/Загадачност \| Mysterious | Mysterious | `mysterious` |

### Q14 - social style

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Екстроверт \| Extrovert | Extrovert | `extrovert` |
| Интроверт \| Introvert | Introvert | `introvert` |
| Нещо средно между интроверт и екстроверт \| Something in the middle | Something in the middle | `middle` |

### Q15 - children plan

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Искам деца в следващите 3 години \| Within the next 3 years | Within next 3 years | `within_3_years` |
| Някой ден, но не скоро \| Someday, but not soon | Someday, but not soon | `someday_not_soon` |
| Не съм сигурен \| Not sure | Not sure | `not_sure` |
| Не искам \| Don’t want kids | Don't want kids; Don’t want kids | `do_not_want` |

### Q16 - affection expression

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| С думи \| With words | With words | `with_words` |
| С докосване \| Physical touch | Physical touch | `physical_touch` |
| С действия \| With actions | With actions | `with_actions` |
| С време \| Quality time | Quality time | `quality_time` |

### Q17 - self-described qualities

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Забавен\| Fun | Fun | `fun` |
| Добър\| Good person | Good person | `good_person` |
| Уверен\| Confident | Confident | `confident` |
| Грижовен \| Caring | Caring | `caring` |
| Хубавица/Хубавец \| Good looking | Good looking | `good_looking` |
| Спокоен \| Calm | Calm | `calm` |
| Загадъчен/Загадъчна\| Mysterious | Mysterious | `mysterious` |
| Амбициозен | Ambitious | `ambitious` |
| Интелигентен\| Intelligent | Intelligent | `intelligent` |

The shared Q13/Q17 tokens are `good_looking`, `confident`, `intelligent`, `good_person`, `caring`, `ambitious`, `calm`, and `mysterious`. Q13 `sense_of_humor` and Q17 `fun` remain distinct unless organizers explicitly approve an equivalence later.

### Q18 - red flags

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Не уважава мнението ми \| Lack of respect | Lack of respect | `lack_of_respect` |
| Липса на отговорност \| Lack of responsibility | Lack of responsibility | `lack_of_responsibility` |
| Липса на амбиция \| Lack of ambition | Lack of ambition | `lack_of_ambition` |
| Ревност/контрол \| Jealousy/controlling | Jealousy / controlling | `jealousy_controlling` |
| Неподреден\| Messy | Messy | `messy` |

### Q19 - date style

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Уютна вечер вкъщи пред телевизора \| Cozy dinner & conversation in front of the TV | Cozy dinner & conversation in front of TV | `cozy_dinner_tv_conversation` |
| Вечеря на ресторант \| Dinner at a restaurant | Dinner at a restaurant | `restaurant_dinner` |
| Излизане на клуб заедно \| Going to a club together | Going to a club together | `club_together` |
| Културно мероприятие \| Cultural event | Cultural event | `cultural_event` |

### Q20 - holiday style

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| На плажа \| Relaxing on the beach | Relaxing on the beach | `relaxing_on_beach` |
| В планината \| In the mountains / hiking | Mountains / hiking | `mountains_hiking` |
| В градска среда \| Exploring cities | Exploring cities | `exploring_cities` |
| У дома, с близки \| Staying home with family/friends | Staying home with family / friends | `home_with_family_friends` |

### Q21 - marriage view

| Authoritative production label | Legacy English alias | Canonical token |
|---|---|---|
| Вярвам в него и го искам \| I believe in it and want it | Believe in it and want it | `want_marriage` |
| Отворен/а съм, ако се случи \| Open to it, if it happens | Open to it if it happens | `open_to_marriage` |
| Не смятам, че е нужно \| Don’t think it’s necessary | Don't think it's necessary; Don’t think it’s necessary | `marriage_not_necessary` |

## 5. Directional scoring mappings

### Desired partner qualities: strongly directional

The questionnaire supplies a real preference-to-attribute relationship:

```text
A -> B:
A.desiredPartnerQualities (Q13)
vs
B.selfDescribedQualities (Q17)

B -> A:
B.desiredPartnerQualities (Q13)
vs
A.selfDescribedQualities (Q17)
```

The implemented adapter uses exact-token overlap with equal Q13 importance `1` because the form records no order. Only the eight directly shared tokens listed above can match. `sense_of_humor` and `fun` do not match. Any Q13 answer containing `sense_of_humor`, alone or mixed with shared tokens, becomes entirely missing for that participant's Desired Qualities direction, with one privacy-safe adapter warning. Silently dropping only that desired token would shrink the scorer's subject denominator and falsely allow full dimension coverage. Q17 `fun` is omitted while other shared self-qualities remain; Q17 containing only `fun` becomes missing with a warning.

If A's Q13 is missing, A -> B has no Desired Qualities score and loses coverage. If B's Q17 is missing, A -> B has the same result because the candidate-side evidence is absent. Neither condition fabricates an answer or automatically removes the pair. The reverse B -> A direction is evaluated independently from B's Q13 and A's Q17.

The adapter emits explicit missing self/preference states for Relationship Intent and Family Plan, `{ state: "missing" }` for Values and Interests, and empty objects for Lifestyle and Communication. Empty or unsupported Q13/Q17 answers become missing, not answered-empty. Q9-Q12, Q14-Q16, and Q18-Q21 may contain valid normalized answers without generating routine participant-level adapter warnings; their unapproved matching semantics remain the organizer and engine-contract decisions below. The adapter does not run matching.

### Values: questionnaire semantics and current scorer behavior

#### Questionnaire semantics

Q12 describes what each participant considers important in a relationship. It does not ask for desired candidate attributes, and its selections are neither ordered nor individually weighted. Canonical mapping therefore produces an equal-priority set of exact tokens. Q12 itself is not inherently directional, and no directional preference or answer weight may be attributed to the participant.

#### Current engine behavior

The existing Phase 1 Values scorer evaluates the signal inside both directional pipelines and normalizes shared importance against the subject participant's total selected importance or selection mass. If participants select different numbers of values, the subject denominator can differ between directions and the current implementation can produce A -> B != B -> A.

That asymmetry is an implementation characteristic of the current containment-style scorer, not an explicit preference expressed by Q12. Equal token importance alone does not make the current scoring result symmetric.

#### Unresolved production scoring contract

Q12 canonicalization and storage are safe, but production scoring requires an explicit engine-contract decision between preserving the current directional containment-style normalization and introducing a genuinely symmetric exact-token set-overlap metric for this real field. This specification selects neither approach and defines no new scoring formula. Future participant-specific weighting or ranking is also outside this specification.

### Matrix-scored self categories

Q10, Q14, Q15, Q19, Q20, and Q21 describe each participant's own category rather than an explicit desired partner category. Approved matrices may be evaluated in both pipeline directions and may technically support asymmetric cells, but this specification does not claim questionnaire-derived directionality or prescribe symmetry. Matrix values require organizer approval.

### Interests and affection

The standalone `real-v1` normalizer accepts Q11 integers from 0 through 10 as an ingestion policy based on the observed UI range. A submitted 0 is preserved and emits the `Q11_ZERO_RANGE_AMBIGUITY` warning. The reported product/form inconsistency between UI values of 0-10 and wording of 1-10 remains unresolved; no scoring meaning is assigned to 0. Q11 does not modify scoring or weights in this phase. It could create subject-specific directional strength only if organizers later approve extending the fixed-weight scoring contract; until then it is stored but unused.

Q16 says how a participant expresses affection, not how they want to receive it. It therefore provides no defensible expression-to-preference direction. The specification does not infer receiving preference from expression style.

## 6. Hard constraints

Hard constraints are conditions with explicit, deterministic facts that determine whether a candidate pair may be scored. Soft questionnaire signals must not be promoted into exclusions.

Current hard or structural eligibility checks are:

- successful participant normalization/validity under existing Phase 1 rules;
- operational participant status, including withdrawal or ineligibility;
- Woman x Man structural candidate generation under the present event format;
- each participant's age falling within the event-level band for their own pool; and
- existing explicit deal-breaker rules only when both a supported rule and candidate-side fact exist.

Status, event membership, and supported deal-breaker facts are operational inputs, not answers supplied by these 21 questionnaire fields. The current `RawParticipantInput` has no dedicated consent field, and consent is not a current Phase 1 hard matching constraint. Any future consent or privacy handling is an operational/compliance requirement outside the present matching-engine contract; this specification does not add such a field.

Q18 is not a hard constraint. It records what the participant dislikes, while the form supplies no candidate-side fact establishing that another participant is disrespectful, irresponsible, unambitious, jealous/controlling, or messy. No negative or sensitive trait may be inferred from other answers.

## 7. Existing Engine <-> Real Questionnaire gaps

| Phase 1 dimension | Supported by real form? | Directional support | Matrix needed? | Additional questionnaire data needed? | Engine-contract change needed? |
|---|---|---|---|---|---|
| Relationship intentions | Yes, directly through Q10 | No explicit desired-partner direction; pipeline/matrix can evaluate both ways | Yes; new approved Q10 matrix | No | No structural change; catalog and matrix configuration must be replaced/versioned |
| Values | Yes, directly through Q12 | Questionnaire is not inherently directional; current subject-total normalization can produce directional differences | No matrix; scoring metric contract is unresolved | No | Yes or explicit acceptance of current behavior; production must choose between the existing containment-style normalization and a symmetric exact-token overlap metric |
| Family / future plans | Yes, through Q15 children plan and Q21 marriage view | Both are self categories, not explicit partner preferences | Yes, one matrix per subdimension | No for proposed self-category matching | Yes; current single `familyPlan` does not represent two categorical subdimensions or their internal weighting |
| Desired partner qualities | Yes, Q13 against Q17 | Yes, explicitly preference-to-candidate in each direction | No for exact-token overlap | No, except clarification of selection limits | No fundamental scorer change; real catalog and equal-priority adapter mapping are needed |
| Lifestyle | Yes, through Q14, Q19, and Q20 | No explicit desired-partner direction | Yes, one matrix per categorical sub-signal | No for proposed self-category matching | Yes; current Lifestyle contract expects numeric self values and desired ranges |
| Interests | Not as deterministic content; Q9 is free text and Q11 is importance only | Q11 could be directional strength, but content is unavailable | Not necessarily; a content policy is required first | Yes for deterministic scoring: structured interest categories | Yes if Q11 dynamically modifies the fixed dimension weight or if a new semantic representation is later added |
| Communication / affection | Partially; Q16 captures expression only | No receiving-preference direction exists | Possibly for approved similarity-only scoring | Yes for directional scoring: preferred receiving style | Yes; current contract is numeric self/range data, while Q16 is categorical expression |
| Profession | Yes, Q8 | No | No | No | No; it may remain in engine input and run hashing but has mandatory 0% weight and no compatibility or ranking influence |

### Family / Future internal structure

The real form requires at least these separate subdimensions:

```text
childrenPlan  <- Q15
marriageView  <- Q21
```

No children/marriage split is approved. The specification therefore does not assign 60/40, 50/50, or any other internal weights. Each subdimension also requires its own approved compatibility matrix.

### Lifestyle internal structure

The real form requires these separate categorical sub-signals:

```text
socialStyle      <- Q14
dateStyle        <- Q19
holidayStyle     <- Q20
```

No internal Lifestyle split is approved. Equal weighting is not assumed. Each sub-signal requires an approved categorical matrix and must not be converted to a fabricated numeric personality scale.

### Interest content versus interest importance

Q9 provides Bulgarian interest content as raw free text. Q11 provides the participant's stated importance of shared interests. These are different data:

- importance without structured content cannot establish what two people share; and
- raw content cannot be compared deterministically without an approved vocabulary or semantic policy.

For the conservative first release, Q9 and Q11 are preserved but do not produce an Interests score. Bulgarian text such as `пътувания` remains profile text; it is not translated, stemmed, matched to an English word such as `travel`, or converted into a canonical interest. The dimension has no scoreable input and therefore zero coverage; this is not a zero score or mismatch. The fixed 10% weight is not silently redistributed or dynamically modified in configuration.

The safest deterministic future path is to add structured interest categories or an explicitly approved Bulgarian canonicalization taxonomy. Neither that taxonomy nor semantic analysis is approved here.

### Communication / affection counterpart gap

Q16 captures `affectionExpression`. Directional matching would additionally need something such as `preferredAffectionReception`, which the questionnaire does not ask.

The available future policies are:

1. similarity-only comparison of expression styles;
2. reduced contribution for the one-sided signal;
3. no contribution until the form adds a receiving-preference question.

The conservative recommendation is option 3. The configured 5% dimension weight is not changed by this document; the missing scoreable input lowers coverage instead.

## 8. Questionnaire inconsistencies and design gaps

1. **Interests importance range:** `real-v1` ingestion accepts 0-10 and preserves 0 with a `Q11_ZERO_RANGE_AMBIGUITY` warning, but Q11 wording reportedly says 1-10 while the UI includes 0. The future product/form range and meaning of zero require organizer confirmation; normalization assigns zero no scoring meaning.
2. **Desired qualities count:** Q13 reportedly says "choose 2" in its heading and "up to 3" in helper/UI text. The production maximum requires confirmation.
3. **Self-described qualities count:** screenshots do not conclusively establish Q17's maximum. No maximum is specified here.
4. **Hobbies/interests representation:** Bulgarian Q9 free text does not map to the structured deterministic Interests dimension. Organizers must choose structured categories, continued non-scoring, or a separately approved deterministic Bulgarian taxonomy.
5. **Affection counterpart:** Q16 records expression but not preferred reception. Organizers must approve non-directional treatment or add the missing question.
6. **Red-flag counterpart:** Q18 has no candidate-side factual answers. Hard exclusion requires redesigned questions that collect explicit, appropriate, and supportable facts; unrelated answers cannot substitute.

## 9. Organizer Decisions Required Before Production Mapping

The following decisions remain open and must not be resolved by an implementer:

1. Approve the relationship-intention compatibility matrix.
2. Approve the children-plan compatibility matrix.
3. Approve the marriage-view compatibility matrix.
4. Approve the social-style compatibility matrix.
5. Approve the date-style compatibility matrix.
6. Approve the holiday-style compatibility matrix.
7. Approve the internal Family/Future subweights for children plan and marriage view.
8. Approve the internal Lifestyle subweights for social style, date style, and holiday style.
9. Decide how free-text hobbies are handled in production: unscored, replaced/supplemented by structured categories, or deferred to a later semantic system.
10. Decide the future product/form semantics for Q11's reported 0-10 versus 1-10 range and whether its value dynamically modifies the Interests dimension; doing so requires a scoring-contract extension. This does not change the current `real-v1` 0-10 ingestion policy.
11. Decide whether and how Q16 can be scored with only an affection-expression answer.
12. Decide whether to add a preferred affection-reception question.
13. Decide whether to add structured hobby/interest categories to the form.
14. Decide whether Q18 remains informational or gains explicit candidate-side counterpart questions suitable for supported constraints.
15. Confirm the final maximum selection count for Q13 desired qualities.
16. Confirm the final maximum selection count for Q17 self-described qualities.

### Separate engine-contract decision required

The original 16 organizer decisions above remain unchanged and unresolved. In addition, implementation requires a technical scoring-contract decision for Q12 Values: either preserve the current directional containment-style normalization or introduce a genuinely symmetric exact-token set-overlap metric for the real field. This document does not select an approach or define a replacement formula.

## 10. Conservative first-production recommendation

### SAFE TO IMPLEMENT NOW

- Normalize the exact verified Bulgarian-led production labels in section 4 to their existing canonical tokens. Retain the English-only labels solely as explicit legacy compatibility aliases.
- Use the standalone questionnaire adapter to separate operational/profile data from canonical matching data. Its dedicated safe `real-v1` config retains existing weights and versions, uses only the eight shared Q13/Q17 qualities, and leaves unapproved dimensions missing with zero coverage. Its distinct config ID does not change existing default configs.
- Canonicalize Q4 gender and apply Q5 age only to event-level eligibility. Populate `acceptedGenders` only as the documented event-policy compatibility bridge.
- Preserve Q1-Q3 and Q6-Q7 plus Q9 as operational/profile data without compatibility influence. Keep Q8 Profession represented as the current engine permits, but fixed at zero effective weight with no score, pair-outcome, or ranking influence.
- Canonicalize Q10 now, but do not score it until its real matrix is approved.
- Canonicalize and store Q12 as an unordered set of equal-priority exact tokens without claiming inherent directionality. Do not enable production Values scoring until its scoring contract is resolved.
- Map Q13 against Q17 using exact shared tokens and equal desired-quality priority. Treat missing answers as lost directional coverage, not fabricated values or automatic exclusion.
- Store Q11, Q14-Q16, and Q18-Q21 canonically where useful, but leave their unresolved dimensions unscored until the listed decisions and required contracts are approved.
- Keep Q9/Q11 Interests and Q16 Communication/Affection unavailable for scoring with zero coverage, not a zero compatibility score.

### REQUIRES DECISION BEFORE PRODUCTION SCORING

- Every matrix and internal subweight listed in the decision register.
- Q12 Values scoring: explicitly preserve the current directional containment-style normalization or approve a symmetric exact-token set-overlap contract. No option is selected here.
- The Q11 scale range and any participant-specific weight behavior.
- Whether current affection data supports any contribution.
- Whether hobbies become structured and whether red flags receive explicit counterpart facts.
- Final selection limits for Q13 and Q17.

Production scoring must not substitute the synthetic Phase 1 matrices or invent temporary percentages for these decisions.

### FUTURE / OPTIONAL

- Add structured hobby/interest categories for deterministic overlap.
- Add a preferred affection-reception question for genuine directional matching.
- Add explicit, carefully designed candidate-side facts if organizers want supported red-flag constraints.
- Consider a deterministic Bulgarian interest taxonomy only in a separately approved future phase with privacy, explainability, evaluation, and versioning requirements.
- Revisit gender and partner-preference architecture only as a separate product and engine-design task.

## 11. Explicit non-goals

This specification does not:

- implement a Tally/Google Sheets ingestion parser or expand the adapter beyond its safe mappings;
- change canonical tokens, normalized questionnaire types, existing versions, existing matrices/configurations, or dimension weights;
- add Google Sheets, Tally API, Supabase, UI, authentication, organizer workflows, notifications, or contact sharing;
- add live choices, mutual-choice logic, recommendation categories, finalization, or any other Phase 2 behavior;
- translate Bulgarian free text or use stemming, fuzzy matching, English keyword lookup, AI, LLMs, embeddings, or inferred semantic traits;
- infer preferred ages, desired heights, accepted genders, affection-reception preferences, negative traits, or unasked participant preferences;
- assign unapproved matrix percentages, Family/Future subweights, or Lifestyle subweights; or
- expose PII or raw free text in participant-facing matching explanations.

import type {
  AnswerState,
  FamilyFutureKey,
  LifestyleCategoryKey,
  DealBreakerOperator,
  DealBreakerRule,
  FactDefinition,
  FactValue,
  Gender,
  Importance,
  NormalizationConfig,
  NormalizationResult,
  NormalizedCategoricalMatchAnswer,
  NormalizedCategoricalPreference,
  NormalizedParticipant,
  NormalizedRangePreference,
  NormalizedScaleMatchAnswer,
  NormalizedTagsAnswer,
  NormalizedValueAnswer,
  NormalizedWeightedTagsAnswer,
  ParticipantDiagnostic,
  ParticipantStatus,
  RawCategoricalMatchAnswer,
  RawParticipantInput,
  RawRangePreference,
  RawScaleMatchAnswer,
  RawTagsAnswer,
  RawValueAnswer,
  RawWeightedTagsAnswer,
  Scale,
  ScoreBps,
} from "./types";
import {
  canonicalizeToken,
  compareCanonicalStrings,
  isIntegerInRange,
  uniqueSorted,
} from "./utils";

const ANSWER_STATES = new Set<AnswerState>([
  "answered",
  "no_preference",
  "not_applicable",
  "missing",
]);
const GENDERS = new Set<Gender>(["woman", "man"]);
const STATUSES = new Set<ParticipantStatus>([
  "eligible",
  "ineligible",
  "withdrawn",
]);

/** All codes emitted by matching participant normalization (including legacy mode). */
export const MATCHING_NORMALIZATION_DIAGNOSTIC_CODES = Object.freeze([
  "ACCEPTED_GENDER_REQUIRED", "ANSWER_VALUE_REQUIRED", "DUPLICATE_OPTION_COLLAPSED",
  "EMPTY_ANSWERED_PRIORITY_LIST_NORMALIZED_TO_MISSING", "INVALID_AGE",
  "INVALID_ANSWER_STATE", "INVALID_DEAL_BREAKER_OPERATOR",
  "INVALID_DEAL_BREAKER_VALUE", "INVALID_FACT_VALUE_TYPE", "INVALID_IMPORTANCE",
  "INVALID_PREFERENCE_SCORE", "INVALID_REAL_ANSWER_STATE", "INVALID_REAL_PREFERENCE",
  "INVALID_REAL_VALUES", "INVALID_SCALE_RANGE", "INVALID_SCALE_VALUE",
  "INVALID_SELF_ANSWER_STATE", "PREFERENCE_UTILITIES_REQUIRED",
  "QUESTIONNAIRE_VERSION_MISMATCH", "UNKNOWN_FACT_VALUE", "UNKNOWN_OPTION",
] as const);
export type MatchingNormalizationDiagnosticCode =
  (typeof MATCHING_NORMALIZATION_DIAGNOSTIC_CODES)[number];
const matchingDiagnosticCodeSet: ReadonlySet<string> =
  new Set(MATCHING_NORMALIZATION_DIAGNOSTIC_CODES);
export function isMatchingNormalizationDiagnosticCode(
  value: unknown,
): value is MatchingNormalizationDiagnosticCode {
  return typeof value === "string" && matchingDiagnosticCodeSet.has(value);
}

const realV1SelfAnswerRoots = [
  "answers.relationshipIntent.self", "answers.familyPlan.self",
  "answers.familyFuture.childrenPlan", "answers.familyFuture.marriageView",
  "answers.lifestyleCategories.socialStyle", "answers.lifestyleCategories.dateStyle",
  "answers.lifestyleCategories.holidayStyle",
] as const;
const realV1PreferenceRoots = [
  "answers.relationshipIntent.preference", "answers.familyPlan.preference",
] as const;
const realV1WeightedTagRoots = [
  "answers.values", "answers.interests", "answers.desiredQualities",
] as const;
const realV1SafePaths: ReadonlySet<string> = new Set([
  "questionnaireVersion", "gender", "status", "age", "acceptedGenders",
  "answers.profession.state", "answers.selfQualities", "answers.selfQualities.state",
  ...realV1SelfAnswerRoots.flatMap((root) => [root, `${root}.state`, `${root}.value`]),
  ...realV1PreferenceRoots.flatMap((root) => [root, `${root}.state`, `${root}.utilities`]),
  ...realV1WeightedTagRoots.flatMap((root) => [root, `${root}.state`, `${root}.items`]),
]);

/** Fail-closed projected path boundary for the adapter-controlled real-v1 cohort. */
export function isRealV1OrganizerSafeMatchingDiagnosticPath(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (realV1SafePaths.has(value)) return true;
  if (/^acceptedGenders\[(0|[1-9]\d*)\]$/.test(value)) return true;
  if (/^answers\.(?:values|interests|desiredQualities)\.items\[(0|[1-9]\d*)\]\.(?:value|importance)$/.test(value)) return true;
  if (/^answers\.selfQualities\.values\[(0|[1-9]\d*)\]$/.test(value)) return true;
  return /^answers\.(?:relationshipIntent|familyPlan)\.preference\.utilities\[(0|[1-9]\d*)\]\.(?:value|scoreBps)$/.test(value);
}

type AddDiagnostic = (
  severity: "error" | "warning",
  code: MatchingNormalizationDiagnosticCode,
  path: string,
  details?: Readonly<Record<string, string | number | boolean>>,
) => void;

function parseInteger(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) ? value : null;
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    return null;
  }

  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function normalizeState(
  state: AnswerState | undefined,
  hasValue: boolean,
  addDiagnostic: AddDiagnostic,
  path: string,
): AnswerState {
  if (state === undefined) {
    return hasValue ? "answered" : "missing";
  }

  if (!ANSWER_STATES.has(state)) {
    addDiagnostic("error", "INVALID_ANSWER_STATE", path);
    return "missing";
  }

  return state;
}

function resolveToken(
  rawValue: string,
  allowedValues: readonly string[],
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): string | null {
  const base = canonicalizeToken(rawValue);
  const canonical = config.aliases[base] ?? base;

  if (!allowedValues.includes(canonical)) {
    addDiagnostic(
      "error",
      "UNKNOWN_OPTION",
      path,
      config.scoringMode === "real-v1-scoring" ? undefined : { value: base },
    );
    return null;
  }

  return canonical;
}

function normalizeRealSelfAnswer(
  raw: RawValueAnswer<string> | undefined,
  allowedValues: readonly string[],
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): NormalizedValueAnswer<string> {
  const answer = normalizeSelfAnswer(raw, allowedValues, config, addDiagnostic, path);
  if (answer.state === "not_applicable") {
    addDiagnostic("error", "INVALID_REAL_ANSWER_STATE", `${path}.state`);
    return { state: "missing" };
  }
  return answer;
}

function normalizeRealSubanswers<Key extends string>(
  keys: readonly Key[],
  raw: Readonly<Partial<Record<Key, RawValueAnswer<string>>>> | undefined,
  catalogs: Readonly<Record<Key, readonly string[]>>,
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): Readonly<Record<Key, NormalizedValueAnswer<string>>> {
  return Object.fromEntries(keys.map((key) => [
    key,
    normalizeRealSelfAnswer(raw?.[key], catalogs[key], config, addDiagnostic, `${path}.${key}`),
  ])) as Record<Key, NormalizedValueAnswer<string>>;
}

function normalizeSelfAnswer(
  raw: RawValueAnswer<string> | undefined,
  allowedValues: readonly string[],
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): NormalizedValueAnswer<string> {
  const state = normalizeState(
    raw?.state,
    typeof raw?.value === "string" && raw.value.trim().length > 0,
    addDiagnostic,
    `${path}.state`,
  );

  if (state === "not_applicable") {
    return { state };
  }

  if (state === "no_preference") {
    addDiagnostic("error", "INVALID_SELF_ANSWER_STATE", `${path}.state`);
    return { state: "missing" };
  }

  if (state === "missing") {
    return { state };
  }

  if (typeof raw?.value !== "string" || raw.value.trim().length === 0) {
    addDiagnostic("error", "ANSWER_VALUE_REQUIRED", `${path}.value`);
    return { state: "missing" };
  }

  const value = resolveToken(
    raw.value,
    allowedValues,
    config,
    addDiagnostic,
    `${path}.value`,
  );
  return value === null ? { state: "missing" } : { state: "answered", value };
}

function normalizeCategoricalPreference(
  raw: RawCategoricalMatchAnswer["preference"],
  allowedValues: readonly string[],
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): NormalizedCategoricalPreference {
  const state = normalizeState(
    raw?.state,
    Boolean(raw?.utilities?.length),
    addDiagnostic,
    `${path}.state`,
  );

  if (state !== "answered") {
    return { state };
  }

  if (!raw?.utilities?.length) {
    addDiagnostic("error", "PREFERENCE_UTILITIES_REQUIRED", `${path}.utilities`);
    return { state: "missing" };
  }

  const utilities: Record<string, ScoreBps> = {};
  for (const [index, utility] of raw.utilities.entries()) {
    const value = resolveToken(
      utility.value,
      allowedValues,
      config,
      addDiagnostic,
      `${path}.utilities[${index}].value`,
    );
    const score = parseInteger(utility.scoreBps);

    if (score === null || !isIntegerInRange(score, 0, 10_000)) {
      addDiagnostic(
        "error",
        "INVALID_PREFERENCE_SCORE",
        `${path}.utilities[${index}].scoreBps`,
      );
      continue;
    }

    if (value !== null) {
      if (utilities[value] !== undefined) {
        addDiagnostic("warning", "DUPLICATE_OPTION_COLLAPSED", path, {
          value,
        });
      }
      utilities[value] = Math.max(utilities[value] ?? 0, score);
    }
  }

  if (Object.keys(utilities).length === 0) {
    return { state: "missing" };
  }

  return {
    state: "answered",
    utilities: Object.fromEntries(
      Object.entries(utilities).sort(([left], [right]) =>
        compareCanonicalStrings(left, right),
      ),
    ),
  };
}

function normalizeCategoricalAnswer(
  raw: RawCategoricalMatchAnswer | undefined,
  allowedValues: readonly string[],
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): NormalizedCategoricalMatchAnswer {
  return {
    self: normalizeSelfAnswer(
      raw?.self,
      allowedValues,
      config,
      addDiagnostic,
      `${path}.self`,
    ),
    preference: normalizeCategoricalPreference(
      raw?.preference,
      allowedValues,
      config,
      addDiagnostic,
      `${path}.preference`,
    ),
  };
}

function normalizeWeightedTags(
  raw: RawWeightedTagsAnswer | undefined,
  allowedValues: readonly string[],
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): NormalizedWeightedTagsAnswer {
  const state = normalizeState(
    raw?.state,
    raw?.items !== undefined,
    addDiagnostic,
    `${path}.state`,
  );

  if (state !== "answered") {
    return { state, items: [] };
  }

  if (!raw?.items?.length) {
    addDiagnostic(
      "warning",
      "EMPTY_ANSWERED_PRIORITY_LIST_NORMALIZED_TO_MISSING",
      `${path}.items`,
    );
    return { state: "missing", items: [] };
  }

  const items = new Map<string, Importance>();
  for (const [index, item] of (raw?.items ?? []).entries()) {
    const value = resolveToken(
      item.value,
      allowedValues,
      config,
      addDiagnostic,
      `${path}.items[${index}].value`,
    );
    const importance = parseInteger(item.importance);

    if (importance === null || !isIntegerInRange(importance, 1, 3)) {
      addDiagnostic(
        "error",
        "INVALID_IMPORTANCE",
        `${path}.items[${index}].importance`,
      );
      continue;
    }

    if (value !== null) {
      if (items.has(value)) {
        addDiagnostic("warning", "DUPLICATE_OPTION_COLLAPSED", path, {
          value,
        });
      }
      items.set(value, Math.max(items.get(value) ?? 1, importance) as Importance);
    }
  }

  return {
    state: items.size === 0 ? "missing" : state,
    items: [...items.entries()]
      .sort(([left], [right]) => compareCanonicalStrings(left, right))
      .map(([value, importance]) => ({ value, importance })),
  };
}

function normalizeTags(
  raw: RawTagsAnswer | undefined,
  allowedValues: readonly string[],
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): NormalizedTagsAnswer {
  const state = normalizeState(
    raw?.state,
    raw?.values !== undefined,
    addDiagnostic,
    `${path}.state`,
  );

  if (state !== "answered") {
    return { state, values: [] };
  }

  const values: string[] = [];
  for (const [index, item] of (raw?.values ?? []).entries()) {
    const value = resolveToken(
      item,
      allowedValues,
      config,
      addDiagnostic,
      `${path}.values[${index}]`,
    );
    if (value !== null) {
      values.push(value);
    }
  }

  const unique = uniqueSorted(values);
  if (unique.length !== values.length) {
    addDiagnostic("warning", "DUPLICATE_OPTION_COLLAPSED", path);
  }

  return { state, values: unique };
}

function normalizeScaleSelf(
  raw: RawValueAnswer<number | string> | undefined,
  addDiagnostic: AddDiagnostic,
  path: string,
): NormalizedValueAnswer<Scale> {
  const state = normalizeState(
    raw?.state,
    raw?.value !== undefined && raw.value !== null,
    addDiagnostic,
    `${path}.state`,
  );

  if (state === "not_applicable") {
    return { state };
  }

  if (state === "no_preference") {
    addDiagnostic("error", "INVALID_SELF_ANSWER_STATE", `${path}.state`);
    return { state: "missing" };
  }

  if (state === "missing") {
    return { state };
  }

  const value = raw?.value === undefined || raw.value === null
    ? null
    : parseInteger(raw.value);
  if (value === null || !isIntegerInRange(value, 1, 5)) {
    addDiagnostic("error", "INVALID_SCALE_VALUE", `${path}.value`);
    return { state: "missing" };
  }

  return { state: "answered", value: value as Scale };
}

function normalizeRangePreference(
  raw: RawRangePreference | undefined,
  addDiagnostic: AddDiagnostic,
  path: string,
): NormalizedRangePreference {
  const state = normalizeState(
    raw?.state,
    raw?.min !== undefined || raw?.max !== undefined,
    addDiagnostic,
    `${path}.state`,
  );

  if (state !== "answered") {
    return { state };
  }

  const min = raw?.min === undefined || raw.min === null
    ? null
    : parseInteger(raw.min);
  const max = raw?.max === undefined || raw.max === null
    ? null
    : parseInteger(raw.max);

  if (
    min === null ||
    max === null ||
    !isIntegerInRange(min, 1, 5) ||
    !isIntegerInRange(max, 1, 5) ||
    min > max
  ) {
    addDiagnostic("error", "INVALID_SCALE_RANGE", path);
    return { state: "missing" };
  }

  return {
    state: "answered",
    min: min as Scale,
    max: max as Scale,
  };
}

function normalizeScaleAnswers(
  raw: Readonly<Record<string, RawScaleMatchAnswer>> | undefined,
  allowedKeys: readonly string[],
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): Readonly<Record<string, NormalizedScaleMatchAnswer>> {
  const result: Record<string, NormalizedScaleMatchAnswer> = {};

  for (const [rawKey, rawAnswer] of Object.entries(raw ?? {})) {
    const key = resolveToken(
      rawKey,
      allowedKeys,
      config,
      addDiagnostic,
      `${path}.${rawKey}`,
    );
    if (key === null) {
      continue;
    }

    result[key] = {
      self: normalizeScaleSelf(
        rawAnswer.self,
        addDiagnostic,
        `${path}.${key}.self`,
      ),
      preference: normalizeRangePreference(
        rawAnswer.preference,
        addDiagnostic,
        `${path}.${key}.preference`,
      ),
    };
  }

  return Object.fromEntries(
    Object.entries(result).sort(([left], [right]) =>
      compareCanonicalStrings(left, right),
    ),
  );
}

function normalizeAllowedFactValue(
  rawValue: string | number | boolean,
  definition: FactDefinition,
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
  diagnosticCode: "UNKNOWN_FACT_VALUE" | "INVALID_DEAL_BREAKER_VALUE",
): string | number | boolean | null {
  let value = rawValue;

  if (typeof rawValue === "string") {
    const base = canonicalizeToken(rawValue);
    value = config.aliases[base] ?? base;
  }

  if (!definition.allowedValues.includes(value)) {
    addDiagnostic("error", diagnosticCode, path);
    return null;
  }

  return value;
}

function normalizeParticipantFactValue(
  rawValue: FactValue,
  definition: FactDefinition,
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): FactValue | null {
  if (definition.kind === "array") {
    if (!Array.isArray(rawValue)) {
      addDiagnostic("error", "INVALID_FACT_VALUE_TYPE", path);
      return null;
    }

    const values = rawValue.map((item) =>
      normalizeAllowedFactValue(
        item,
        definition,
        config,
        addDiagnostic,
        path,
        "UNKNOWN_FACT_VALUE",
      ),
    );
    return values.some((value) => value === null)
      ? null
      : uniqueSorted(values as string[]);
  }

  if (
    Array.isArray(rawValue) ||
    (definition.kind === "number" && typeof rawValue !== "number") ||
    (definition.kind === "scalar" && typeof rawValue === "number")
  ) {
    addDiagnostic("error", "INVALID_FACT_VALUE_TYPE", path);
    return null;
  }

  return normalizeAllowedFactValue(
    rawValue as string | number | boolean,
    definition,
    config,
    addDiagnostic,
    path,
    "UNKNOWN_FACT_VALUE",
  );
}

const DEAL_BREAKER_OPERATORS_BY_FACT_KIND: Readonly<
  Record<FactDefinition["kind"], ReadonlySet<DealBreakerOperator>>
> = {
  scalar: new Set(["equals", "not_equals"]),
  array: new Set(["includes", "not_includes"]),
  number: new Set(["equals", "not_equals", "greater_than", "less_than"]),
};

function normalizeDealBreakerValue(
  operator: DealBreakerOperator,
  rawValue: FactValue,
  definition: FactDefinition,
  config: NormalizationConfig,
  addDiagnostic: AddDiagnostic,
  path: string,
): FactValue | null {
  if (!DEAL_BREAKER_OPERATORS_BY_FACT_KIND[definition.kind].has(operator)) {
    addDiagnostic("error", "INVALID_DEAL_BREAKER_OPERATOR", `${path}.operator`, {
      factKind: definition.kind,
      operator,
    });
    return null;
  }

  if (
    Array.isArray(rawValue) ||
    (definition.kind === "array" && typeof rawValue !== "string") ||
    (definition.kind === "number" && typeof rawValue !== "number") ||
    (definition.kind === "scalar" && typeof rawValue === "number")
  ) {
    addDiagnostic("error", "INVALID_DEAL_BREAKER_VALUE", `${path}.value`);
    return null;
  }

  return normalizeAllowedFactValue(
    rawValue as string | number | boolean,
    definition,
    config,
    addDiagnostic,
    `${path}.value`,
    "INVALID_DEAL_BREAKER_VALUE",
  );
}

function normalizeParticipant(
  raw: RawParticipantInput,
  config: NormalizationConfig,
): {
  participant: NormalizedParticipant;
  diagnostics: readonly ParticipantDiagnostic[];
} {
  const participantId = raw.participantId.trim();
  const diagnostics: ParticipantDiagnostic[] = [];
  const addDiagnostic: AddDiagnostic = (severity, code, path, details) => {
    diagnostics.push({ participantId, severity, code, path, details });
  };
  const resolve = (
    value: string,
    allowed: readonly string[],
    path: string,
  ) => resolveToken(value, allowed, config, addDiagnostic, path);

  if (raw.questionnaireVersion !== config.questionnaireVersion) {
    addDiagnostic("error", "QUESTIONNAIRE_VERSION_MISMATCH", "questionnaireVersion", {
      expected: config.questionnaireVersion,
      received: raw.questionnaireVersion,
    });
  }

  const genderValue = resolve(raw.gender, ["woman", "man"], "gender");
  const gender = genderValue !== null && GENDERS.has(genderValue as Gender)
    ? (genderValue as Gender)
    : null;

  const statusValue = resolve(
    raw.status,
    ["eligible", "ineligible", "withdrawn"],
    "status",
  );
  const status = statusValue !== null && STATUSES.has(statusValue as ParticipantStatus)
    ? (statusValue as ParticipantStatus)
    : null;

  const age = parseInteger(raw.age);
  if (age === null) {
    addDiagnostic("error", "INVALID_AGE", "age");
  }

  const acceptedGenders = uniqueSorted(
    raw.acceptedGenders
      .map((value, index) => resolve(value, ["woman", "man"], `acceptedGenders[${index}]`))
      .filter((value): value is string => value !== null),
  ).filter((value): value is Gender => GENDERS.has(value as Gender));

  if (acceptedGenders.length === 0) {
    addDiagnostic("error", "ACCEPTED_GENDER_REQUIRED", "acceptedGenders");
  }

  const facts: Record<string, FactValue> = {};
  for (const [rawKey, rawValue] of Object.entries(raw.facts ?? {})) {
    const key = resolve(
      rawKey,
      Object.keys(config.catalog.facts),
      `facts.${rawKey}`,
    );
    if (key === null) {
      continue;
    }

    const value = normalizeParticipantFactValue(
      rawValue,
      config.catalog.facts[key],
      config,
      addDiagnostic,
      `facts.${key}`,
    );
    if (value !== null) {
      facts[key] = value;
    }
  }

  if (gender !== null) {
    facts.gender = gender;
  }

  const dealBreakers: DealBreakerRule[] = [];
  for (const [index, rule] of (raw.dealBreakers ?? []).entries()) {
    const key = resolve(
      rule.factKey,
      Object.keys(config.catalog.facts),
      `dealBreakers[${index}].factKey`,
    );
    if (key === null) {
      continue;
    }

    const value = normalizeDealBreakerValue(
      rule.operator,
      rule.value,
      config.catalog.facts[key],
      config,
      addDiagnostic,
      `dealBreakers[${index}]`,
    );
    if (value !== null) {
      dealBreakers.push({ factKey: key, operator: rule.operator, value });
    }
  }

  const answers = raw.answers;
  const realMode = config.scoringMode === "real-v1-scoring";
  const rawRelationshipIntent = answers.relationshipIntent;
  let relationshipIntent = normalizeCategoricalAnswer(
    rawRelationshipIntent,
    config.catalog.relationshipIntents,
    config,
    addDiagnostic,
    "answers.relationshipIntent",
  );
  if (realMode) {
    if (relationshipIntent.self.state === "not_applicable") {
      addDiagnostic("error", "INVALID_REAL_ANSWER_STATE", "answers.relationshipIntent.self.state");
      relationshipIntent = { ...relationshipIntent, self: { state: "missing" } };
    }
    if (relationshipIntent.preference.state !== "missing") {
      addDiagnostic("error", "INVALID_REAL_PREFERENCE", "answers.relationshipIntent.preference.state");
      relationshipIntent = { ...relationshipIntent, preference: { state: "missing" } };
    }
  }
  let values = normalizeWeightedTags(
    answers.values,
    config.catalog.values,
    config,
    addDiagnostic,
    "answers.values",
  );
  if (realMode && (
    (values.state !== "answered" && values.state !== "missing") ||
    (values.state === "answered" && (
      values.items.length > 3 || values.items.some((item) => item.importance !== 1)
    ))
  )) {
    addDiagnostic("error", "INVALID_REAL_VALUES", "answers.values");
    values = { state: "missing", items: [] };
  }
  const familyFutureKeys: readonly FamilyFutureKey[] = ["childrenPlan", "marriageView"];
  const lifestyleCategoryKeys: readonly LifestyleCategoryKey[] = [
    "socialStyle", "dateStyle", "holidayStyle",
  ];
  const realAnswers = realMode ? {
    familyFuture: normalizeRealSubanswers(
      familyFutureKeys,
      answers.familyFuture,
      config.catalog.familyFutureCategories ?? { childrenPlan: [], marriageView: [] },
      config,
      addDiagnostic,
      "answers.familyFuture",
    ),
    lifestyleCategories: normalizeRealSubanswers(
      lifestyleCategoryKeys,
      answers.lifestyleCategories,
      config.catalog.lifestyleCategories ?? { socialStyle: [], dateStyle: [], holidayStyle: [] },
      config,
      addDiagnostic,
      "answers.lifestyleCategories",
    ),
  } : {};
  const participant: NormalizedParticipant = {
    participantId,
    eventId: raw.eventId.trim(),
    questionnaireVersion: raw.questionnaireVersion,
    gender,
    age,
    status,
    acceptedGenders,
    dealBreakers,
    facts: Object.fromEntries(
      Object.entries(facts).sort(([left], [right]) =>
        compareCanonicalStrings(left, right),
      ),
    ),
    answers: {
      relationshipIntent,
      familyPlan: normalizeCategoricalAnswer(
        answers.familyPlan,
        config.catalog.familyPlans,
        config,
        addDiagnostic,
        "answers.familyPlan",
      ),
      values,
      selfQualities: normalizeTags(
        answers.selfQualities,
        config.catalog.qualities,
        config,
        addDiagnostic,
        "answers.selfQualities",
      ),
      desiredQualities: normalizeWeightedTags(
        answers.desiredQualities,
        config.catalog.qualities,
        config,
        addDiagnostic,
        "answers.desiredQualities",
      ),
      lifestyle: normalizeScaleAnswers(
        answers.lifestyle,
        config.catalog.lifestyleKeys,
        config,
        addDiagnostic,
        "answers.lifestyle",
      ),
      interests: normalizeWeightedTags(
        answers.interests,
        config.catalog.interests,
        config,
        addDiagnostic,
        "answers.interests",
      ),
      communication: normalizeScaleAnswers(
        answers.communication,
        config.catalog.communicationKeys,
        config,
        addDiagnostic,
        "answers.communication",
      ),
      ...realAnswers,
      profession: (() => {
        const rawProfession = answers.profession;
        const state = normalizeState(
          rawProfession?.state,
          typeof rawProfession?.value === "string" &&
            rawProfession.value.trim().length > 0,
          addDiagnostic,
          "answers.profession.state",
        );
        if (state === "not_applicable" || state === "missing") {
          return { state };
        }
        if (state === "no_preference") {
          return { state: "missing" };
        }
        if (typeof rawProfession?.value !== "string") {
          return { state: "missing" };
        }
        return {
          state: "answered",
          value: canonicalizeToken(rawProfession.value),
        };
      })(),
    },
    normalizationValid: false,
  };

  return {
    participant: {
      ...participant,
      normalizationValid: diagnostics.every(
        (diagnostic) => diagnostic.severity !== "error",
      ),
    },
    diagnostics,
  };
}

export function normalizeParticipants(
  rawParticipants: readonly RawParticipantInput[],
  config: NormalizationConfig,
): NormalizationResult {
  const normalized = rawParticipants.map((participant) =>
    normalizeParticipant(participant, config),
  );

  return {
    participants: normalized
      .map(({ participant }) => participant)
      .sort((left, right) =>
        compareCanonicalStrings(left.participantId, right.participantId),
      ),
    diagnostics: normalized
      .flatMap(({ diagnostics }) => diagnostics)
      .sort(
        (left, right) =>
          compareCanonicalStrings(left.participantId, right.participantId) ||
          compareCanonicalStrings(left.path, right.path) ||
          compareCanonicalStrings(left.code, right.code),
      ),
  };
}

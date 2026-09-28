import { ALL_DIMENSIONS } from "./types";
import type {
  CompatibilityMatrix,
  CategoricalSubdimensionConfig,
  DimensionBreakdown,
  DimensionKey,
  DirectionalScore,
  EvidenceItem,
  MatchingConfig,
  NormalizationConfig,
  NormalizedCategoricalMatchAnswer,
  NormalizedParticipant,
  NormalizedValueAnswer,
  NormalizedScaleMatchAnswer,
  NormalizedTagsAnswer,
  NormalizedWeightedTagsAnswer,
  ScoreBps,
} from "./types";
import { clampScore, compareCanonicalStrings, roundHalfUp } from "./utils";

const SHARED_REASON = {
  answerMissing: "ANSWER_MISSING",
  professionZeroWeight: "PROFESSION_ZERO_WEIGHT",
} as const;

const CATEGORICAL_PREFIX = {
  relationshipIntent: "RELATIONSHIP_INTENT",
  familyPlan: "FAMILY_PLAN",
} as const;
const CATEGORICAL_SUFFIXES = [
  "NOT_APPLICABLE", "NO_PREFERENCE", "CANDIDATE_MISSING", "SUBJECT_MISSING",
  "EXACT", "COMPATIBLE", "MISMATCH",
] as const;
type CategoricalSuffix = (typeof CATEGORICAL_SUFFIXES)[number];
function categoricalReason<
  D extends keyof typeof CATEGORICAL_PREFIX,
  S extends CategoricalSuffix,
>(dimension: D, suffix: S): `${(typeof CATEGORICAL_PREFIX)[D]}_${S}` {
  return `${CATEGORICAL_PREFIX[dimension]}_${suffix}`;
}
const categoricalReasons = (dimension: keyof typeof CATEGORICAL_PREFIX) => [
  SHARED_REASON.answerMissing,
  ...CATEGORICAL_SUFFIXES.map((suffix) => categoricalReason(dimension, suffix)),
];

const TAG_PREFIX = { values: "VALUE", interests: "INTEREST" } as const;
const TAG_SUFFIXES = [
  "NOT_APPLICABLE", "NO_PREFERENCE", "ANSWER_MISSING", "NO_PRIORITIES",
  "SHARED", "NOT_SHARED",
] as const;
type TagSuffix = (typeof TAG_SUFFIXES)[number];
function tagReason<D extends keyof typeof TAG_PREFIX, S extends TagSuffix>(
  dimension: D,
  suffix: S,
): `${(typeof TAG_PREFIX)[D]}_${S}` {
  return `${TAG_PREFIX[dimension]}_${suffix}`;
}
const tagReasons = (dimension: keyof typeof TAG_PREFIX) => [
  SHARED_REASON.answerMissing,
  ...TAG_SUFFIXES.map((suffix) => tagReason(dimension, suffix)),
];

const SCALE_PREFIX = { lifestyle: "LIFESTYLE", communication: "COMMUNICATION" } as const;
const SCALE_SUFFIXES = [
  "SUBFIELD_NOT_APPLICABLE", "NO_PREFERENCE", "CANDIDATE_MISSING",
  "SUBJECT_MISSING", "WITHIN_RANGE", "DISTANCE",
] as const;
type ScaleSuffix = (typeof SCALE_SUFFIXES)[number];
function scaleReason<D extends keyof typeof SCALE_PREFIX, S extends ScaleSuffix>(
  dimension: D,
  suffix: S,
): `${(typeof SCALE_PREFIX)[D]}_${S}` {
  return `${SCALE_PREFIX[dimension]}_${suffix}`;
}
const scaleReasons = (dimension: keyof typeof SCALE_PREFIX) => [
  SHARED_REASON.answerMissing,
  ...SCALE_SUFFIXES.map((suffix) => scaleReason(dimension, suffix)),
];

const DESIRED_REASON = {
  notApplicable: "DESIRED_QUALITY_NOT_APPLICABLE",
  noPreference: "DESIRED_QUALITY_NO_PREFERENCE",
  answerMissing: "DESIRED_QUALITY_ANSWER_MISSING",
  noPriorities: "DESIRED_QUALITY_NO_PRIORITIES",
  present: "DESIRED_QUALITY_PRESENT",
  notPresent: "DESIRED_QUALITY_NOT_PRESENT",
} as const;
const desiredReasons = [SHARED_REASON.answerMissing, ...Object.values(DESIRED_REASON)];

const REAL_REASON = {
  relationship: {
    same: "RELATIONSHIP_INTENT_SAME",
    uncertain: "RELATIONSHIP_INTENT_UNCERTAIN",
    conflict: "RELATIONSHIP_INTENT_CONFLICT",
  },
  values: {
    allShared: "VALUES_ALL_SHARED",
    noneShared: "VALUES_NONE_SHARED",
    partiallyShared: "VALUES_PARTIALLY_SHARED",
  },
  socialStyle: {
    same: "SOCIAL_STYLE_SAME",
    middleDifference: "SOCIAL_STYLE_MIDDLE_DIFFERENCE",
    different: "SOCIAL_STYLE_DIFFERENT",
  },
  dateStyle: { same: "DATE_STYLE_SAME", different: "DATE_STYLE_DIFFERENT" },
  holidayStyle: { same: "HOLIDAY_STYLE_SAME", different: "HOLIDAY_STYLE_DIFFERENT" },
  childrenPlan: {
    aligned: "CHILDREN_PLAN_ALIGNED",
    timingDifference: "CHILDREN_PLAN_TIMING_DIFFERENCE",
    uncertain: "CHILDREN_PLAN_UNCERTAIN",
    majorDifference: "CHILDREN_PLAN_MAJOR_DIFFERENCE",
  },
  marriageView: { same: "MARRIAGE_VIEW_SAME", different: "MARRIAGE_VIEW_DIFFERENT" },
} as const;

function freezeReasonCatalog<T extends Record<string, Record<string, readonly string[]>>>(catalog: T): T {
  for (const dimensions of Object.values(catalog)) {
    for (const codes of Object.values(dimensions)) Object.freeze(codes);
    Object.freeze(dimensions);
  }
  return Object.freeze(catalog);
}

/** Finite reason vocabulary, owned by the scorer and partitioned by mode/dimension. */
export const MATCHING_DIMENSION_REASON_CODES = freezeReasonCatalog({
  legacy: {
    relationshipIntent: categoricalReasons("relationshipIntent"),
    values: tagReasons("values"),
    familyPlan: categoricalReasons("familyPlan"),
    desiredQualities: desiredReasons,
    lifestyle: scaleReasons("lifestyle"),
    interests: tagReasons("interests"),
    communication: scaleReasons("communication"),
    profession: [SHARED_REASON.professionZeroWeight],
  },
  "real-v1-scoring": {
    relationshipIntent: [SHARED_REASON.answerMissing, ...Object.values(REAL_REASON.relationship)],
    values: [SHARED_REASON.answerMissing, ...Object.values(REAL_REASON.values)],
    familyPlan: [SHARED_REASON.answerMissing, ...Object.values(REAL_REASON.childrenPlan),
      ...Object.values(REAL_REASON.marriageView)],
    desiredQualities: desiredReasons,
    lifestyle: [SHARED_REASON.answerMissing, ...Object.values(REAL_REASON.socialStyle),
      ...Object.values(REAL_REASON.dateStyle), ...Object.values(REAL_REASON.holidayStyle)],
    interests: [SHARED_REASON.answerMissing],
    communication: [SHARED_REASON.answerMissing],
    profession: [SHARED_REASON.professionZeroWeight],
  },
} as const satisfies Record<"legacy" | "real-v1-scoring", Record<DimensionKey, readonly string[]>>);

type ReasonCatalog = typeof MATCHING_DIMENSION_REASON_CODES;
type MatchingReasonCode =
  | ReasonCatalog["legacy"][DimensionKey][number]
  | ReasonCatalog["real-v1-scoring"][DimensionKey][number];

export function isMatchingDimensionReasonCode(
  dimension: unknown,
  mode: unknown,
  code: unknown,
): boolean {
  return typeof dimension === "string" &&
    (ALL_DIMENSIONS as readonly string[]).includes(dimension) &&
    (mode === "legacy" || mode === "real-v1-scoring") &&
    typeof code === "string" &&
    (MATCHING_DIMENSION_REASON_CODES[mode][dimension as DimensionKey] as readonly string[])
      .includes(code);
}

interface DimensionResult {
  readonly dimension: DimensionKey;
  readonly applicable: boolean;
  readonly scoreBps: ScoreBps | null;
  readonly coverageBps: ScoreBps;
  readonly reasonCodes: readonly MatchingReasonCode[];
  readonly evidence: readonly EvidenceItem[];
}

const missingScaleAnswer: NormalizedScaleMatchAnswer = {
  self: { state: "missing" },
  preference: { state: "missing" },
};

function scoreCategorical(
  dimension: "relationshipIntent" | "familyPlan",
  subject: NormalizedCategoricalMatchAnswer,
  candidate: NormalizedCategoricalMatchAnswer,
  matrix: CompatibilityMatrix,
): DimensionResult {
  if (subject.preference.state === "not_applicable") {
    return {
      dimension,
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [categoricalReason(dimension, "NOT_APPLICABLE")],
      evidence: [],
    };
  }

  if (candidate.self.state === "not_applicable") {
    return {
      dimension,
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [categoricalReason(dimension, "NOT_APPLICABLE")],
      evidence: [],
    };
  }

  if (subject.preference.state === "no_preference") {
    return {
      dimension,
      applicable: true,
      scoreBps: 10_000,
      coverageBps: 10_000,
      reasonCodes: [categoricalReason(dimension, "NO_PREFERENCE")],
      evidence: [],
    };
  }

  if (candidate.self.state !== "answered") {
    return {
      dimension,
      applicable: true,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [SHARED_REASON.answerMissing, categoricalReason(dimension, "CANDIDATE_MISSING")],
      evidence: [],
    };
  }

  if (subject.preference.state === "answered") {
    const score = subject.preference.utilities[candidate.self.value] ?? 0;
    return {
      dimension,
      applicable: true,
      scoreBps: score,
      coverageBps: 10_000,
      reasonCodes: [
        score === 10_000
          ? categoricalReason(dimension, "EXACT")
          : score > 0
            ? categoricalReason(dimension, "COMPATIBLE")
            : categoricalReason(dimension, "MISMATCH"),
      ],
      evidence: [
        { key: "candidateValue", value: candidate.self.value },
        { key: "configuredUtilityBps", value: score },
      ],
    };
  }

  if (subject.self.state === "not_applicable") {
    return {
      dimension,
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [categoricalReason(dimension, "NOT_APPLICABLE")],
      evidence: [],
    };
  }

  if (subject.self.state !== "answered") {
    return {
      dimension,
      applicable: true,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [SHARED_REASON.answerMissing, categoricalReason(dimension, "SUBJECT_MISSING")],
      evidence: [],
    };
  }

  const score = matrix[subject.self.value]?.[candidate.self.value] ?? 0;
  return {
    dimension,
    applicable: true,
    scoreBps: score,
    coverageBps: 10_000,
    reasonCodes: [
      subject.self.value === candidate.self.value
        ? categoricalReason(dimension, "EXACT")
        : score > 0
          ? categoricalReason(dimension, "COMPATIBLE")
          : categoricalReason(dimension, "MISMATCH"),
    ],
    evidence: [
      { key: "subjectValue", value: subject.self.value },
      { key: "candidateValue", value: candidate.self.value },
      { key: "matrixScoreBps", value: score },
    ],
  };
}

function scoreWeightedTagOverlap(
  dimension: "values" | "interests",
  subject: NormalizedWeightedTagsAnswer,
  candidate: NormalizedWeightedTagsAnswer,
): DimensionResult {
  if (subject.state === "not_applicable" || candidate.state === "not_applicable") {
    return {
      dimension,
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [tagReason(dimension, "NOT_APPLICABLE")],
      evidence: [],
    };
  }

  if (subject.state === "no_preference") {
    return {
      dimension,
      applicable: true,
      scoreBps: 10_000,
      coverageBps: 10_000,
      reasonCodes: [tagReason(dimension, "NO_PREFERENCE")],
      evidence: [],
    };
  }

  if (subject.state !== "answered" || candidate.state !== "answered") {
    return {
      dimension,
      applicable: true,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [SHARED_REASON.answerMissing, tagReason(dimension, "ANSWER_MISSING")],
      evidence: [],
    };
  }

  const totalImportance = subject.items.reduce(
    (total, item) => total + item.importance,
    0,
  );
  if (totalImportance === 0) {
    return {
      dimension,
      applicable: true,
      scoreBps: 10_000,
      coverageBps: 10_000,
      reasonCodes: [tagReason(dimension, "NO_PRIORITIES")],
      evidence: [],
    };
  }

  const candidateValues = new Set(candidate.items.map((item) => item.value));
  const shared = subject.items.filter((item) => candidateValues.has(item.value));
  const sharedImportance = shared.reduce(
    (total, item) => total + item.importance,
    0,
  );
  const score = roundHalfUp((sharedImportance * 10_000) / totalImportance);

  return {
    dimension,
    applicable: true,
    scoreBps: score,
    coverageBps: 10_000,
    reasonCodes: [shared.length > 0 ? tagReason(dimension, "SHARED") : tagReason(dimension, "NOT_SHARED")],
    evidence: [
      { key: "shared", value: shared.map((item) => item.value) },
      { key: "sharedImportance", value: sharedImportance },
      { key: "totalImportance", value: totalImportance },
    ],
  };
}

function unavailableRealDimension(dimension: DimensionKey): DimensionResult {
  return {
    dimension,
    applicable: true,
    scoreBps: null,
    coverageBps: 0,
    reasonCodes: [SHARED_REASON.answerMissing],
    evidence: [],
  };
}

function scoreRealRelationshipIntent(
  subject: NormalizedCategoricalMatchAnswer,
  candidate: NormalizedCategoricalMatchAnswer,
  matrix: CompatibilityMatrix,
): DimensionResult {
  const dimension = "relationshipIntent" as const;
  if (subject.self.state !== "answered" || candidate.self.state !== "answered") {
    return unavailableRealDimension(dimension);
  }
  const scoreBps = matrix[subject.self.value]?.[candidate.self.value];
  if (scoreBps === undefined) {
    return unavailableRealDimension(dimension);
  }
  const reasonCode = subject.self.value === "not_sure" ||
    candidate.self.value === "not_sure"
    ? REAL_REASON.relationship.uncertain
    : subject.self.value === candidate.self.value
      ? REAL_REASON.relationship.same
      : REAL_REASON.relationship.conflict;
  return {
    dimension,
    applicable: true,
    scoreBps,
    coverageBps: 10_000,
    reasonCodes: [reasonCode],
    evidence: [
      { key: "subjectValue", value: subject.self.value },
      { key: "candidateValue", value: candidate.self.value },
      { key: "matrixScoreBps", value: scoreBps },
    ],
  };
}

function scoreRealValues(
  subject: NormalizedWeightedTagsAnswer,
  candidate: NormalizedWeightedTagsAnswer,
): DimensionResult {
  const dimension = "values" as const;
  if (subject.state !== "answered" || candidate.state !== "answered" ||
    subject.items.length === 0 || candidate.items.length === 0) {
    return unavailableRealDimension(dimension);
  }
  const subjectValues = [...new Set(subject.items.map((item) => item.value))]
    .sort(compareCanonicalStrings);
  const candidateValues = new Set(candidate.items.map((item) => item.value));
  const shared = subjectValues.filter((value) => candidateValues.has(value));
  const scoreBps = roundHalfUp(
    (10_000 * 2 * shared.length) /
      (subjectValues.length + candidateValues.size),
  );
  return {
    dimension,
    applicable: true,
    scoreBps,
    coverageBps: 10_000,
    reasonCodes: [scoreBps === 10_000
      ? REAL_REASON.values.allShared
      : scoreBps === 0
        ? REAL_REASON.values.noneShared
        : REAL_REASON.values.partiallyShared],
    evidence: [{ key: "shared", value: shared }],
  };
}

function realSubdimensionReason(
  key: "socialStyle" | "dateStyle" | "holidayStyle" | "childrenPlan" | "marriageView",
  subject: string,
  candidate: string,
): MatchingReasonCode {
  if (key === "socialStyle") {
    return subject === candidate
      ? REAL_REASON.socialStyle.same
      : subject === "middle" || candidate === "middle"
        ? REAL_REASON.socialStyle.middleDifference
        : REAL_REASON.socialStyle.different;
  }
  if (key === "dateStyle") {
    return subject === candidate ? REAL_REASON.dateStyle.same : REAL_REASON.dateStyle.different;
  }
  if (key === "holidayStyle") {
    return subject === candidate ? REAL_REASON.holidayStyle.same : REAL_REASON.holidayStyle.different;
  }
  if (key === "childrenPlan") {
    if (subject === "not_sure" || candidate === "not_sure") {
      return REAL_REASON.childrenPlan.uncertain;
    }
    if (subject === candidate) {
      return REAL_REASON.childrenPlan.aligned;
    }
    return subject === "do_not_want" || candidate === "do_not_want"
      ? REAL_REASON.childrenPlan.majorDifference
      : REAL_REASON.childrenPlan.timingDifference;
  }
  return subject === candidate ? REAL_REASON.marriageView.same : REAL_REASON.marriageView.different;
}

function scoreRealSubdimensions<
  Key extends "socialStyle" | "dateStyle" | "holidayStyle" | "childrenPlan" | "marriageView",
>(
  dimension: "familyPlan" | "lifestyle",
  keys: readonly Key[],
  subject: Readonly<Record<Key, NormalizedValueAnswer<string>>> | undefined,
  candidate: Readonly<Record<Key, NormalizedValueAnswer<string>>> | undefined,
  config: CategoricalSubdimensionConfig<Key>,
): DimensionResult {
  let coverageBps = 0;
  let weightedScore = 0;
  const reasons: MatchingReasonCode[] = [];
  const evidence: EvidenceItem[] = [];
  for (const key of keys) {
    const left = subject?.[key];
    const right = candidate?.[key];
    if (left?.state !== "answered" || right?.state !== "answered") {
      reasons.push(SHARED_REASON.answerMissing);
      continue;
    }
    const subscore = config.matrices[key][left.value]?.[right.value];
    if (subscore === undefined) {
      reasons.push(SHARED_REASON.answerMissing);
      continue;
    }
    const subweight = config.subweightsBps[key];
    coverageBps += subweight;
    weightedScore += subweight * subscore;
    reasons.push(realSubdimensionReason(key, left.value, right.value));
    evidence.push(
      { key: `${key}.subjectValue`, value: left.value },
      { key: `${key}.candidateValue`, value: right.value },
      { key: `${key}.scoreBps`, value: subscore },
    );
  }
  return {
    dimension,
    applicable: true,
    scoreBps: coverageBps === 0 ? null : roundHalfUp(weightedScore / coverageBps),
    coverageBps,
    reasonCodes: [...new Set(reasons)],
    evidence,
  };
}

function scoreDesiredQualities(
  subject: NormalizedWeightedTagsAnswer,
  candidate: NormalizedTagsAnswer,
): DimensionResult {
  const dimension = "desiredQualities" as const;

  if (subject.state === "not_applicable" || candidate.state === "not_applicable") {
    return {
      dimension,
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [DESIRED_REASON.notApplicable],
      evidence: [],
    };
  }

  if (subject.state === "no_preference") {
    return {
      dimension,
      applicable: true,
      scoreBps: 10_000,
      coverageBps: 10_000,
      reasonCodes: [DESIRED_REASON.noPreference],
      evidence: [],
    };
  }

  if (subject.state !== "answered" || candidate.state !== "answered") {
    return {
      dimension,
      applicable: true,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [SHARED_REASON.answerMissing, DESIRED_REASON.answerMissing],
      evidence: [],
    };
  }

  const totalImportance = subject.items.reduce(
    (total, item) => total + item.importance,
    0,
  );
  if (totalImportance === 0) {
    return {
      dimension,
      applicable: true,
      scoreBps: 10_000,
      coverageBps: 10_000,
      reasonCodes: [DESIRED_REASON.noPriorities],
      evidence: [],
    };
  }

  const candidateValues = new Set(candidate.values);
  const present = subject.items.filter((item) => candidateValues.has(item.value));
  const presentImportance = present.reduce(
    (total, item) => total + item.importance,
    0,
  );
  const score = roundHalfUp((presentImportance * 10_000) / totalImportance);

  return {
    dimension,
    applicable: true,
    scoreBps: score,
    coverageBps: 10_000,
    reasonCodes: [
      present.length > 0
        ? DESIRED_REASON.present
        : DESIRED_REASON.notPresent,
    ],
    evidence: [
      { key: "present", value: present.map((item) => item.value) },
      { key: "presentImportance", value: presentImportance },
      { key: "totalImportance", value: totalImportance },
    ],
  };
}

function scaleFit(value: number, min: number, max: number): ScoreBps {
  const distance = value < min ? min - value : value > max ? value - max : 0;
  return clampScore(10_000 - distance * 2_500);
}

function scoreScaleDimension(
  dimension: "lifestyle" | "communication",
  subject: Readonly<Record<string, NormalizedScaleMatchAnswer>>,
  candidate: Readonly<Record<string, NormalizedScaleMatchAnswer>>,
  keys: readonly string[],
): DimensionResult {
  const subScores: number[] = [];
  const reasonCodes: MatchingReasonCode[] = [];
  const evidence: EvidenceItem[] = [];
  let applicableCount = 0;

  for (const key of keys) {
    const subjectAnswer = subject[key] ?? missingScaleAnswer;
    const candidateAnswer = candidate[key] ?? missingScaleAnswer;

    if (
      subjectAnswer.preference.state === "not_applicable" ||
      candidateAnswer.self.state === "not_applicable" ||
      (subjectAnswer.preference.state === "missing" &&
        subjectAnswer.self.state === "not_applicable")
    ) {
      reasonCodes.push(scaleReason(dimension, "SUBFIELD_NOT_APPLICABLE"));
      continue;
    }

    applicableCount += 1;

    if (subjectAnswer.preference.state === "no_preference") {
      subScores.push(10_000);
      reasonCodes.push(scaleReason(dimension, "NO_PREFERENCE"));
      evidence.push({ key: `${key}.scoreBps`, value: 10_000 });
      continue;
    }

    if (candidateAnswer.self.state !== "answered") {
      reasonCodes.push(SHARED_REASON.answerMissing, scaleReason(dimension, "CANDIDATE_MISSING"));
      continue;
    }

    let minimum: number;
    let maximum: number;
    if (subjectAnswer.preference.state === "answered") {
      minimum = subjectAnswer.preference.min;
      maximum = subjectAnswer.preference.max;
    } else {
      reasonCodes.push(SHARED_REASON.answerMissing, scaleReason(dimension, "SUBJECT_MISSING"));
      continue;
    }

    const score = scaleFit(candidateAnswer.self.value, minimum, maximum);
    subScores.push(score);
    reasonCodes.push(
      score === 10_000
        ? scaleReason(dimension, "WITHIN_RANGE")
        : scaleReason(dimension, "DISTANCE"),
    );
    evidence.push(
      { key: `${key}.candidateValue`, value: candidateAnswer.self.value },
      { key: `${key}.desiredMin`, value: minimum },
      { key: `${key}.desiredMax`, value: maximum },
      { key: `${key}.scoreBps`, value: score },
    );
  }

  if (applicableCount === 0) {
    return {
      dimension,
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [...new Set(reasonCodes)].sort(),
      evidence,
    };
  }

  const coverageBps = roundHalfUp((subScores.length * 10_000) / applicableCount);
  const scoreBps = subScores.length === 0
    ? null
    : roundHalfUp(
        subScores.reduce((total, score) => total + score, 0) /
          subScores.length,
      );

  return {
    dimension,
    applicable: true,
    scoreBps,
    coverageBps,
    reasonCodes: [...new Set(reasonCodes)].sort(),
    evidence,
  };
}

function distributeContributions(
  dimensions: readonly DimensionResult[],
  config: MatchingConfig,
  totalEffectiveUnits: number,
  targetScoreBps: ScoreBps,
): Readonly<Record<DimensionKey, ScoreBps | null>> {
  const entries = dimensions
    .map((dimension) => {
      const effectiveUnits =
        config.weights[dimension.dimension] * dimension.coverageBps;
      if (dimension.scoreBps === null || effectiveUnits === 0) {
        return {
          dimension: dimension.dimension,
          base: null,
          remainder: -1,
        };
      }

      const numerator = dimension.scoreBps * effectiveUnits;
      return {
        dimension: dimension.dimension,
        base: Math.floor(numerator / totalEffectiveUnits),
        remainder: numerator % totalEffectiveUnits,
      };
    });

  const baseTotal = entries.reduce(
    (total, entry) => total + (entry.base ?? 0),
    0,
  );
  let remaining = targetScoreBps - baseTotal;

  const byRemainder = entries
    .filter((entry): entry is typeof entry & { base: number } => entry.base !== null)
    .sort(
      (left, right) =>
        right.remainder - left.remainder ||
        compareCanonicalStrings(left.dimension, right.dimension),
    );

  const contributions = Object.fromEntries(
    entries.map((entry) => [entry.dimension, entry.base]),
  ) as Record<DimensionKey, ScoreBps | null>;

  for (const entry of byRemainder) {
    if (remaining <= 0) {
      break;
    }
    contributions[entry.dimension] = (contributions[entry.dimension] ?? 0) + 1;
    remaining -= 1;
  }

  return contributions;
}

export function scoreDirection(
  subject: NormalizedParticipant,
  candidate: NormalizedParticipant,
  matchingConfig: MatchingConfig,
  normalizationConfig: NormalizationConfig,
): DirectionalScore {
  const real = matchingConfig.scoringMode === "real-v1-scoring"
    ? matchingConfig.realV1Scoring
    : undefined;
  const dimensions: DimensionResult[] = [
    real ? scoreRealRelationshipIntent(
      subject.answers.relationshipIntent,
      candidate.answers.relationshipIntent,
      matchingConfig.relationshipIntentMatrix,
    ) : scoreCategorical(
      "relationshipIntent",
      subject.answers.relationshipIntent,
      candidate.answers.relationshipIntent,
      matchingConfig.relationshipIntentMatrix,
    ),
    real ? scoreRealValues(
      subject.answers.values,
      candidate.answers.values,
    ) : scoreWeightedTagOverlap(
      "values",
      subject.answers.values,
      candidate.answers.values,
    ),
    real ? scoreRealSubdimensions(
      "familyPlan",
      ["childrenPlan", "marriageView"],
      subject.answers.familyFuture,
      candidate.answers.familyFuture,
      real.familyFuture,
    ) : scoreCategorical(
      "familyPlan",
      subject.answers.familyPlan,
      candidate.answers.familyPlan,
      matchingConfig.familyPlanMatrix,
    ),
    scoreDesiredQualities(
      subject.answers.desiredQualities,
      candidate.answers.selfQualities,
    ),
    real ? scoreRealSubdimensions(
      "lifestyle",
      ["socialStyle", "dateStyle", "holidayStyle"],
      subject.answers.lifestyleCategories,
      candidate.answers.lifestyleCategories,
      real.lifestyle,
    ) : scoreScaleDimension(
      "lifestyle",
      subject.answers.lifestyle,
      candidate.answers.lifestyle,
      normalizationConfig.catalog.lifestyleKeys,
    ),
    real ? unavailableRealDimension("interests") : scoreWeightedTagOverlap(
      "interests",
      subject.answers.interests,
      candidate.answers.interests,
    ),
    real ? unavailableRealDimension("communication") : scoreScaleDimension(
      "communication",
      subject.answers.communication,
      candidate.answers.communication,
      normalizationConfig.catalog.communicationKeys,
    ),
    {
      dimension: "profession",
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [SHARED_REASON.professionZeroWeight],
      evidence: [],
    },
  ];

  const applicableWeightBps = dimensions.reduce(
    (total, dimension) =>
      total + (dimension.applicable ? matchingConfig.weights[dimension.dimension] : 0),
    0,
  );
  const weightedCoverageUnits = dimensions.reduce(
    (total, dimension) =>
      total +
      (dimension.applicable
        ? matchingConfig.weights[dimension.dimension] * dimension.coverageBps
        : 0),
    0,
  );
  const coverageBps = applicableWeightBps === 0
    ? 0
    : roundHalfUp(weightedCoverageUnits / applicableWeightBps);

  const scoreNumerator = dimensions.reduce((total, dimension) => {
    if (dimension.scoreBps === null || !dimension.applicable) {
      return total;
    }
    return (
      total +
      dimension.scoreBps *
        matchingConfig.weights[dimension.dimension] *
        dimension.coverageBps
    );
  }, 0);
  const totalEffectiveUnits = dimensions.reduce((total, dimension) => {
    if (dimension.scoreBps === null || !dimension.applicable) {
      return total;
    }
    return (
      total +
      matchingConfig.weights[dimension.dimension] * dimension.coverageBps
    );
  }, 0);
  const scoreBps = totalEffectiveUnits === 0
    ? null
    : roundHalfUp(scoreNumerator / totalEffectiveUnits);

  const contributions = scoreBps === null
    ? Object.fromEntries(dimensions.map(({ dimension }) => [dimension, null])) as Record<
        DimensionKey,
        null
      >
    : distributeContributions(
        dimensions,
        matchingConfig,
        totalEffectiveUnits,
        scoreBps,
      );

  const breakdowns: DimensionBreakdown[] = dimensions.map((dimension) => ({
    dimension: dimension.dimension,
    scoreBps: dimension.scoreBps,
    weightBps: matchingConfig.weights[dimension.dimension],
    inputCoverageBps: dimension.coverageBps,
    effectiveWeightBps: roundHalfUp(
      (matchingConfig.weights[dimension.dimension] * dimension.coverageBps) /
        10_000,
    ),
    contributionBps: contributions[dimension.dimension],
    applicable: dimension.applicable,
    reasonCodes: dimension.reasonCodes,
    evidence: dimension.evidence,
  }));

  return {
    subjectParticipantId: subject.participantId,
    candidateParticipantId: candidate.participantId,
    scoreBps,
    coverageBps,
    dimensions: breakdowns,
  };
}

export function harmonicMean(
  leftScoreBps: ScoreBps | null,
  rightScoreBps: ScoreBps | null,
): ScoreBps | null {
  if (leftScoreBps === null || rightScoreBps === null) {
    return null;
  }
  if (leftScoreBps === 0 && rightScoreBps === 0) {
    return 0;
  }

  return roundHalfUp(
    (2 * leftScoreBps * rightScoreBps) / (leftScoreBps + rightScoreBps),
  );
}

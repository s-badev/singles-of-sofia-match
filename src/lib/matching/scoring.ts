import type {
  CompatibilityMatrix,
  DimensionBreakdown,
  DimensionKey,
  DirectionalScore,
  EvidenceItem,
  MatchingConfig,
  NormalizationConfig,
  NormalizedCategoricalMatchAnswer,
  NormalizedParticipant,
  NormalizedScaleMatchAnswer,
  NormalizedTagsAnswer,
  NormalizedWeightedTagsAnswer,
  ScoreBps,
} from "./types";
import { clampScore, roundHalfUp } from "./utils";

interface DimensionResult {
  readonly dimension: DimensionKey;
  readonly applicable: boolean;
  readonly scoreBps: ScoreBps | null;
  readonly coverageBps: ScoreBps;
  readonly reasonCodes: readonly string[];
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
  const prefix = dimension === "relationshipIntent"
    ? "RELATIONSHIP_INTENT"
    : "FAMILY_PLAN";

  if (subject.preference.state === "not_applicable") {
    return {
      dimension,
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [`${prefix}_NOT_APPLICABLE`],
      evidence: [],
    };
  }

  if (subject.preference.state === "no_preference") {
    return {
      dimension,
      applicable: true,
      scoreBps: 10_000,
      coverageBps: 10_000,
      reasonCodes: [`${prefix}_NO_PREFERENCE`],
      evidence: [],
    };
  }

  if (candidate.self.state === "not_applicable") {
    return {
      dimension,
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [`${prefix}_NOT_APPLICABLE`],
      evidence: [],
    };
  }

  if (candidate.self.state !== "answered") {
    return {
      dimension,
      applicable: true,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: ["ANSWER_MISSING", `${prefix}_CANDIDATE_MISSING`],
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
          ? `${prefix}_EXACT`
          : score > 0
            ? `${prefix}_COMPATIBLE`
            : `${prefix}_MISMATCH`,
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
      reasonCodes: [`${prefix}_NOT_APPLICABLE`],
      evidence: [],
    };
  }

  if (subject.self.state !== "answered") {
    return {
      dimension,
      applicable: true,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: ["ANSWER_MISSING", `${prefix}_SUBJECT_MISSING`],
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
        ? `${prefix}_EXACT`
        : score > 0
          ? `${prefix}_COMPATIBLE`
          : `${prefix}_MISMATCH`,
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
  const prefix = dimension === "values" ? "VALUE" : "INTEREST";

  if (subject.state === "not_applicable" || candidate.state === "not_applicable") {
    return {
      dimension,
      applicable: false,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: [`${prefix}_NOT_APPLICABLE`],
      evidence: [],
    };
  }

  if (subject.state === "no_preference") {
    return {
      dimension,
      applicable: true,
      scoreBps: 10_000,
      coverageBps: 10_000,
      reasonCodes: [`${prefix}_NO_PREFERENCE`],
      evidence: [],
    };
  }

  if (subject.state !== "answered" || candidate.state !== "answered") {
    return {
      dimension,
      applicable: true,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: ["ANSWER_MISSING", `${prefix}_ANSWER_MISSING`],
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
      reasonCodes: [`${prefix}_NO_PRIORITIES`],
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
    reasonCodes: [shared.length > 0 ? `${prefix}_SHARED` : `${prefix}_NOT_SHARED`],
    evidence: [
      { key: "shared", value: shared.map((item) => item.value) },
      { key: "sharedImportance", value: sharedImportance },
      { key: "totalImportance", value: totalImportance },
    ],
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
      reasonCodes: ["DESIRED_QUALITY_NOT_APPLICABLE"],
      evidence: [],
    };
  }

  if (subject.state === "no_preference") {
    return {
      dimension,
      applicable: true,
      scoreBps: 10_000,
      coverageBps: 10_000,
      reasonCodes: ["DESIRED_QUALITY_NO_PREFERENCE"],
      evidence: [],
    };
  }

  if (subject.state !== "answered" || candidate.state !== "answered") {
    return {
      dimension,
      applicable: true,
      scoreBps: null,
      coverageBps: 0,
      reasonCodes: ["ANSWER_MISSING", "DESIRED_QUALITY_ANSWER_MISSING"],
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
      reasonCodes: ["DESIRED_QUALITY_NO_PRIORITIES"],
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
        ? "DESIRED_QUALITY_PRESENT"
        : "DESIRED_QUALITY_NOT_PRESENT",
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
  const prefix = dimension === "lifestyle" ? "LIFESTYLE" : "COMMUNICATION";
  const subScores: number[] = [];
  const reasonCodes: string[] = [];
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
      reasonCodes.push(`${prefix}_SUBFIELD_NOT_APPLICABLE`);
      continue;
    }

    applicableCount += 1;

    if (subjectAnswer.preference.state === "no_preference") {
      subScores.push(10_000);
      reasonCodes.push(`${prefix}_NO_PREFERENCE`);
      evidence.push({ key: `${key}.scoreBps`, value: 10_000 });
      continue;
    }

    if (candidateAnswer.self.state !== "answered") {
      reasonCodes.push("ANSWER_MISSING", `${prefix}_CANDIDATE_MISSING`);
      continue;
    }

    let minimum: number;
    let maximum: number;
    if (subjectAnswer.preference.state === "answered") {
      minimum = subjectAnswer.preference.min;
      maximum = subjectAnswer.preference.max;
    } else if (subjectAnswer.self.state === "answered") {
      minimum = subjectAnswer.self.value;
      maximum = subjectAnswer.self.value;
    } else {
      reasonCodes.push("ANSWER_MISSING", `${prefix}_SUBJECT_MISSING`);
      continue;
    }

    const score = scaleFit(candidateAnswer.self.value, minimum, maximum);
    subScores.push(score);
    reasonCodes.push(
      score === 10_000
        ? `${prefix}_WITHIN_RANGE`
        : `${prefix}_DISTANCE`,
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
        left.dimension.localeCompare(right.dimension),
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
  const dimensions: DimensionResult[] = [
    scoreCategorical(
      "relationshipIntent",
      subject.answers.relationshipIntent,
      candidate.answers.relationshipIntent,
      matchingConfig.relationshipIntentMatrix,
    ),
    scoreWeightedTagOverlap(
      "values",
      subject.answers.values,
      candidate.answers.values,
    ),
    scoreCategorical(
      "familyPlan",
      subject.answers.familyPlan,
      candidate.answers.familyPlan,
      matchingConfig.familyPlanMatrix,
    ),
    scoreDesiredQualities(
      subject.answers.desiredQualities,
      candidate.answers.selfQualities,
    ),
    scoreScaleDimension(
      "lifestyle",
      subject.answers.lifestyle,
      candidate.answers.lifestyle,
      normalizationConfig.catalog.lifestyleKeys,
    ),
    scoreWeightedTagOverlap(
      "interests",
      subject.answers.interests,
      candidate.answers.interests,
    ),
    scoreScaleDimension(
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
      reasonCodes: ["PROFESSION_ZERO_WEIGHT"],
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


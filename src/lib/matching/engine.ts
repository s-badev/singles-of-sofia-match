import { evaluatePairConstraints, createPairId } from "./constraints";
import { DEFAULT_MATCHING_CONFIG } from "./config";
import { normalizeParticipants } from "./normalization";
import { harmonicMean, scoreDirection } from "./scoring";
import {
  ALL_DIMENSIONS,
  type CompatibilityMatrix,
  type EventAgeEligibility,
  type ExcludedPair,
  type MatchingConfig,
  type MatchingVersionStamp,
  type NormalizationConfig,
  type NormalizedParticipant,
  type PairEvaluation,
  type ParticipantRanking,
  type PreEventMatchingInput,
  type PreEventMatchingResult,
  type RankedCandidate,
  type Reason,
} from "./types";
import {
  canonicalizeToken,
  compareCanonicalStrings,
  isIntegerInRange,
  stableHash,
} from "./utils";

export class MatchingInputError extends Error {
  readonly code: string;
  readonly details?: Readonly<Record<string, string | number | boolean>>;

  constructor(
    code: string,
    message: string,
    details?: Readonly<Record<string, string | number | boolean>>,
  ) {
    super(message);
    this.name = "MatchingInputError";
    this.code = code;
    this.details = details;
  }
}

function assertNonEmpty(value: string, code: string, label: string): void {
  if (value.trim().length === 0) {
    throw new MatchingInputError(code, `${label} must not be empty.`);
  }
}

function assertValidEventDate(eventDate: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    throw new MatchingInputError(
      "INVALID_EVENT_DATE",
      "eventDate must use YYYY-MM-DD format.",
    );
  }

  const [year, month, day] = eventDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new MatchingInputError(
      "INVALID_EVENT_DATE",
      "eventDate must be a real calendar date.",
    );
  }
}

function validateEventAgeEligibility(
  value: unknown,
): asserts value is EventAgeEligibility {
  const reject = (gender?: "woman" | "man"): never => {
    throw new MatchingInputError(
      "INVALID_EVENT_AGE_ELIGIBILITY",
      "eventAgeEligibility must define safely representable integer minAge and maxAge values with minAge less than or equal to maxAge for both women and men.",
      gender === undefined ? undefined : { gender },
    );
  };

  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    reject();
  }

  const eligibility = value as Record<string, unknown>;
  for (const gender of ["woman", "man"] as const) {
    const rawBand = eligibility[gender];
    if (
      rawBand === null ||
      typeof rawBand !== "object" ||
      Array.isArray(rawBand)
    ) {
      reject(gender);
    }

    const band = rawBand as Record<string, unknown>;
    const minAge = band.minAge;
    const maxAge = band.maxAge;
    if (
      typeof minAge !== "number" ||
      !Number.isSafeInteger(minAge) ||
      typeof maxAge !== "number" ||
      !Number.isSafeInteger(maxAge) ||
      minAge > maxAge
    ) {
      reject(gender);
    }
  }
}

function validateMatrix(
  matrixName: string,
  matrix: CompatibilityMatrix,
  allowedValues: readonly string[],
): void {
  for (const subjectValue of allowedValues) {
    for (const candidateValue of allowedValues) {
      const score = matrix[subjectValue]?.[candidateValue];
      if (!isIntegerInRange(score, 0, 10_000)) {
        throw new MatchingInputError(
          "INVALID_COMPATIBILITY_MATRIX",
          `${matrixName} is missing a valid ${subjectValue} → ${candidateValue} score.`,
          { matrixName, subjectValue, candidateValue },
        );
      }
    }
  }
}

function hasExactKeys(value: object, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort(compareCanonicalStrings);
  const expected = [...keys].sort(compareCanonicalStrings);
  return actual.length === expected.length &&
    actual.every((key, index) => key === expected[index]);
}

function hasExactValues(value: readonly string[], expected: readonly string[]): boolean {
  const actual = [...value].sort(compareCanonicalStrings);
  const sortedExpected = [...expected].sort(compareCanonicalStrings);
  return actual.length === sortedExpected.length &&
    actual.every((item, index) => item === sortedExpected[index]);
}

function safeScoringModeLabel(value: unknown): "real-v1-scoring" | "legacy" | "invalid" {
  if (value === "real-v1-scoring") return "real-v1-scoring";
  if (value === undefined) return "legacy";
  return "invalid";
}

const REAL_V1_CATEGORIES = {
  relationshipIntents: ["serious", "casual_flirt", "not_sure"],
  values: ["good_communication", "trust", "fun_together", "shared_values_and_goals", "attraction", "support", "independence"],
  childrenPlan: ["within_3_years", "someday_not_soon", "not_sure", "do_not_want"],
  marriageView: ["want_marriage", "open_to_marriage", "marriage_not_necessary"],
  socialStyle: ["extrovert", "introvert", "middle"],
  dateStyle: ["cozy_dinner_tv_conversation", "restaurant_dinner", "club_together", "cultural_event"],
  holidayStyle: ["relaxing_on_beach", "mountains_hiking", "exploring_cities", "home_with_family_friends"],
} as const;

function validateSymmetricMatrix(
  matrixName: string,
  matrix: CompatibilityMatrix,
  values: readonly string[],
): void {
  validateMatrix(matrixName, matrix, values);
  if (!hasExactKeys(matrix, values) ||
    values.some((value) => !hasExactKeys(matrix[value], values))) {
    throw new MatchingInputError(
      "INVALID_COMPATIBILITY_MATRIX",
      `${matrixName} must contain exactly the approved categories.`,
      { matrixName },
    );
  }
  for (const left of values) {
    for (const right of values) {
      if (matrix[left][right] !== matrix[right][left]) {
        throw new MatchingInputError(
          "ASYMMETRIC_REAL_MATRIX",
          `${matrixName} must be symmetric.`,
          { matrixName, left, right },
        );
      }
    }
  }
}

function validateConfiguration(
  matchingConfig: MatchingConfig,
  normalizationConfig: NormalizationConfig,
): void {
  assertNonEmpty(matchingConfig.configId, "INVALID_CONFIG_ID", "configId");
  assertNonEmpty(
    matchingConfig.algorithmVersion,
    "INVALID_ALGORITHM_VERSION",
    "algorithmVersion",
  );
  assertNonEmpty(
    normalizationConfig.version,
    "INVALID_NORMALIZATION_VERSION",
    "normalization version",
  );
  assertNonEmpty(
    normalizationConfig.questionnaireVersion,
    "INVALID_QUESTIONNAIRE_VERSION",
    "questionnaireVersion",
  );

  const totalWeight = ALL_DIMENSIONS.reduce((total, dimension) => {
    const weight = matchingConfig.weights[dimension];
    if (!isIntegerInRange(weight, 0, 10_000)) {
      throw new MatchingInputError(
        "INVALID_DIMENSION_WEIGHT",
        `${dimension} weight must be an integer from 0 through 10,000.`,
        { dimension, weight },
      );
    }
    return total + weight;
  }, 0);

  if (totalWeight !== 10_000) {
    throw new MatchingInputError(
      "INVALID_WEIGHT_TOTAL",
      "Dimension weights must total exactly 10,000 basis points.",
      { totalWeight },
    );
  }

  if (matchingConfig.weights.profession !== 0) {
    throw new MatchingInputError(
      "PROFESSION_WEIGHT_MUST_BE_ZERO",
      "Profession must have zero weight in Phase 1.",
    );
  }

  if (!isIntegerInRange(matchingConfig.lowCoverageThresholdBps, 0, 10_000)) {
    throw new MatchingInputError(
      "INVALID_LOW_COVERAGE_THRESHOLD",
      "lowCoverageThresholdBps must be an integer from 0 through 10,000.",
    );
  }

  if (
    normalizationConfig.catalog.lifestyleKeys.length === 0 ||
    normalizationConfig.catalog.communicationKeys.length === 0
  ) {
    throw new MatchingInputError(
      "EMPTY_SCALE_CATALOG",
      "Lifestyle and communication catalogs must each define at least one key.",
    );
  }

  for (const aliasKey of Object.keys(normalizationConfig.aliases)) {
    if (canonicalizeToken(aliasKey) === "age") {
      throw new MatchingInputError(
        "AGE_FACT_NOT_ALLOWED",
        "Age is reserved for event eligibility and cannot be configured as a generic fact alias.",
        { aliasKey },
      );
    }
  }

  for (const [factKey, definition] of Object.entries(
    normalizationConfig.catalog.facts,
  )) {
    if (canonicalizeToken(factKey) === "age") {
      throw new MatchingInputError(
        "AGE_FACT_NOT_ALLOWED",
        "Age is reserved for event eligibility and cannot be configured as a deal-breaker fact.",
        { factKey },
      );
    }

    const validAllowedValues =
      definition.allowedValues.length > 0 &&
      (definition.kind === "array"
        ? definition.allowedValues.every((value) => typeof value === "string")
        : definition.kind === "number"
          ? definition.allowedValues.every(
              (value) => typeof value === "number" && Number.isFinite(value),
            )
          : definition.kind === "scalar" &&
            definition.allowedValues.every(
              (value) => typeof value === "string" || typeof value === "boolean",
            ));
    if (!validAllowedValues) {
      throw new MatchingInputError(
        "INVALID_FACT_CATALOG",
        `${factKey} has an invalid fact definition.`,
        { factKey },
      );
    }
  }

  validateMatrix(
    "relationshipIntentMatrix",
    matchingConfig.relationshipIntentMatrix,
    normalizationConfig.catalog.relationshipIntents,
  );
  validateMatrix(
    "familyPlanMatrix",
    matchingConfig.familyPlanMatrix,
    normalizationConfig.catalog.familyPlans,
  );

  const realMode = matchingConfig.scoringMode === "real-v1-scoring";
  if (
    safeScoringModeLabel(matchingConfig.scoringMode) === "invalid" ||
    safeScoringModeLabel(normalizationConfig.scoringMode) === "invalid" ||
    matchingConfig.scoringMode !== normalizationConfig.scoringMode ||
    (!realMode && matchingConfig.realV1Scoring !== undefined)
  ) {
    throw new MatchingInputError(
      "SCORING_MODE_MISMATCH",
      "Matching and normalization scoring modes must agree.",
    );
  }
  if (!realMode) {
    return;
  }

  const real = matchingConfig.realV1Scoring;
  const familyCatalog = normalizationConfig.catalog.familyFutureCategories;
  const lifestyleCatalog = normalizationConfig.catalog.lifestyleCategories;
  if (!real || real.valuesMetric !== "sorensen-dice" ||
    !familyCatalog || !lifestyleCatalog ||
    normalizationConfig.questionnaireVersion !== "real-v1") {
    throw new MatchingInputError(
      "INVALID_REAL_SCORING_CONFIG",
      "Real-v1 scoring requires its matching configuration and categorical catalogs.",
    );
  }
  const familyKeys = ["childrenPlan", "marriageView"] as const;
  const lifestyleKeys = ["socialStyle", "dateStyle", "holidayStyle"] as const;
  if (
    !hasExactKeys(familyCatalog, familyKeys) ||
    !hasExactKeys(lifestyleCatalog, lifestyleKeys) ||
    !hasExactValues(normalizationConfig.catalog.relationshipIntents, REAL_V1_CATEGORIES.relationshipIntents) ||
    !hasExactValues(normalizationConfig.catalog.values, REAL_V1_CATEGORIES.values) ||
    !hasExactValues(familyCatalog.childrenPlan, REAL_V1_CATEGORIES.childrenPlan) ||
    !hasExactValues(familyCatalog.marriageView, REAL_V1_CATEGORIES.marriageView) ||
    !hasExactValues(lifestyleCatalog.socialStyle, REAL_V1_CATEGORIES.socialStyle) ||
    !hasExactValues(lifestyleCatalog.dateStyle, REAL_V1_CATEGORIES.dateStyle) ||
    !hasExactValues(lifestyleCatalog.holidayStyle, REAL_V1_CATEGORIES.holidayStyle) ||
    !hasExactKeys(real.familyFuture.subweightsBps, familyKeys) ||
    !hasExactKeys(real.familyFuture.matrices, familyKeys) ||
    !hasExactKeys(real.lifestyle.subweightsBps, lifestyleKeys) ||
    !hasExactKeys(real.lifestyle.matrices, lifestyleKeys) ||
    real.familyFuture.subweightsBps.childrenPlan !== 7_000 ||
    real.familyFuture.subweightsBps.marriageView !== 3_000 ||
    real.lifestyle.subweightsBps.socialStyle !== 4_000 ||
    real.lifestyle.subweightsBps.dateStyle !== 3_000 ||
    real.lifestyle.subweightsBps.holidayStyle !== 3_000 ||
    ALL_DIMENSIONS.some((dimension) =>
      matchingConfig.weights[dimension] !== DEFAULT_MATCHING_CONFIG.weights[dimension]
    )
  ) {
    throw new MatchingInputError(
      "INVALID_REAL_SCORING_CONFIG",
      "Real-v1 scoring keys, subweights, and top-level weights must match the approved contract.",
    );
  }
  validateSymmetricMatrix(
    "relationshipIntentMatrix",
    matchingConfig.relationshipIntentMatrix,
    normalizationConfig.catalog.relationshipIntents,
  );
  for (const key of familyKeys) {
    validateSymmetricMatrix(
      `familyFuture.${key}`,
      real.familyFuture.matrices[key],
      familyCatalog[key],
    );
  }
  for (const key of lifestyleKeys) {
    validateSymmetricMatrix(
      `lifestyle.${key}`,
      real.lifestyle.matrices[key],
      lifestyleCatalog[key],
    );
  }
}

function validateRun(input: PreEventMatchingInput): number {
  assertNonEmpty(input.runId, "INVALID_RUN_ID", "runId");
  assertNonEmpty(input.eventId, "INVALID_EVENT_ID", "eventId");
  assertValidEventDate(input.eventDate);
  validateEventAgeEligibility(input.eventAgeEligibility);
  validateConfiguration(input.matchingConfig, input.normalizationConfig);

  const expectedMode = input.matchingConfig.scoringMode;
  for (const [participantIndex, participant] of input.participants.entries()) {
    const participantMode = safeScoringModeLabel(participant.scoringMode);
    if (participantMode === "invalid" || participant.scoringMode !== expectedMode) {
      throw new MatchingInputError(
        "PARTICIPANT_SCORING_MODE_MISMATCH",
        "Participant scoring mode must match the run configuration before normalization.",
        {
          participantIndex,
          participantMode,
          configMode: safeScoringModeLabel(expectedMode),
        },
      );
    }
  }

  const topN = input.topN ?? 5;
  if (!isIntegerInRange(topN, 1, 20)) {
    throw new MatchingInputError(
      "INVALID_TOP_N",
      "topN must be an integer from 1 through 20.",
      { topN },
    );
  }

  const ids = input.participants.map((participant) => participant.participantId.trim());
  if (ids.some((id) => id.length === 0)) {
    throw new MatchingInputError(
      "INVALID_PARTICIPANT_ID",
      "Every participant must have a non-empty ID.",
    );
  }
  if (new Set(ids).size !== ids.length) {
    throw new MatchingInputError(
      "DUPLICATE_PARTICIPANT_ID",
      "Participant IDs must be unique after trimming.",
    );
  }

  const eventIds = new Set(
    input.participants.map((participant) => participant.eventId.trim()),
  );
  if (eventIds.size > 1 || (eventIds.size === 1 && !eventIds.has(input.eventId.trim()))) {
    throw new MatchingInputError(
      "MULTIPLE_EVENT_IDS",
      "Every participant must belong to the requested event.",
    );
  }

  return topN;
}

function exclusionReasons(
  constraints: ReturnType<typeof evaluatePairConstraints>,
): Reason[] {
  return constraints
    .filter((constraint) => !constraint.passed)
    .map((constraint) => ({
      code: constraint.code,
      direction: constraint.direction,
      details: constraint.evidence,
    }));
}

const PAIR_WARNING_CODE = Object.freeze({
  lowCoverage: "LOW_COVERAGE",
  noScorableDimensions: "NO_SCORABLE_DIMENSIONS",
} as const);
export const MATCHING_PAIR_WARNING_CODES = Object.freeze(Object.values(PAIR_WARNING_CODE));
type MatchingPairWarningCode = (typeof MATCHING_PAIR_WARNING_CODES)[number];
const pairWarningCodeSet: ReadonlySet<string> = new Set(MATCHING_PAIR_WARNING_CODES);
export function isMatchingPairWarningCode(value: unknown): boolean {
  return typeof value === "string" && pairWarningCodeSet.has(value);
}

function pairWarnings(
  aToBCoverageBps: number,
  bToACoverageBps: number,
  thresholdBps: number,
  aToBScoreAvailable: boolean,
  bToAScoreAvailable: boolean,
): Reason[] {
  const warnings: (Reason & { readonly code: MatchingPairWarningCode })[] = [];
  if (aToBCoverageBps < thresholdBps) {
    warnings.push({
      code: PAIR_WARNING_CODE.lowCoverage,
      direction: "A_TO_B",
      details: { coverageBps: aToBCoverageBps, thresholdBps },
    });
  }
  if (bToACoverageBps < thresholdBps) {
    warnings.push({
      code: PAIR_WARNING_CODE.lowCoverage,
      direction: "B_TO_A",
      details: { coverageBps: bToACoverageBps, thresholdBps },
    });
  }
  if (!aToBScoreAvailable) {
    warnings.push({ code: PAIR_WARNING_CODE.noScorableDimensions, direction: "A_TO_B" });
  }
  if (!bToAScoreAvailable) {
    warnings.push({ code: PAIR_WARNING_CODE.noScorableDimensions, direction: "B_TO_A" });
  }
  return warnings;
}

function makeVersionStamp(
  input: PreEventMatchingInput,
  normalizedParticipants: readonly NormalizedParticipant[],
): MatchingVersionStamp {
  const configHash = stableHash({
    matchingConfig: input.matchingConfig,
    normalizationConfig: input.normalizationConfig,
  });
  const inputHash = stableHash({
    eventAgeEligibility: input.eventAgeEligibility,
    eventDate: input.eventDate,
    eventId: input.eventId.trim(),
    participants: normalizedParticipants,
  });

  return {
    algorithmVersion: input.matchingConfig.algorithmVersion,
    normalizationVersion: input.normalizationConfig.version,
    questionnaireVersion: input.normalizationConfig.questionnaireVersion,
    configId: input.matchingConfig.configId,
    configHash,
    inputHash,
  };
}

function toRankedCandidate(
  pair: PairEvaluation,
  subjectParticipantId: string,
): RankedCandidate | null {
  if (
    pair.scoringStatus !== "SCORED" ||
    pair.mutualScoreBps === null ||
    pair.aToB.scoreBps === null ||
    pair.bToA.scoreBps === null
  ) {
    return null;
  }

  const subjectIsA = pair.participantAId === subjectParticipantId;
  return {
    rank: 0,
    pairId: pair.pairId,
    candidateParticipantId: subjectIsA
      ? pair.participantBId
      : pair.participantAId,
    mutualScoreBps: pair.mutualScoreBps,
    subjectToCandidateScoreBps: subjectIsA
      ? pair.aToB.scoreBps
      : pair.bToA.scoreBps,
    candidateToSubjectScoreBps: subjectIsA
      ? pair.bToA.scoreBps
      : pair.aToB.scoreBps,
    subjectCoverageBps: subjectIsA
      ? pair.aToB.coverageBps
      : pair.bToA.coverageBps,
    candidateCoverageBps: subjectIsA
      ? pair.bToA.coverageBps
      : pair.aToB.coverageBps,
    warnings: pair.warnings,
  };
}

function buildRankings(
  participants: readonly NormalizedParticipant[],
  eligiblePairs: readonly PairEvaluation[],
  topN: number,
): Readonly<Record<string, ParticipantRanking>> {
  const rankings = new Map<string, ParticipantRanking>();

  for (const participant of participants) {
    const candidates = eligiblePairs
      .filter(
        (pair) =>
          pair.participantAId === participant.participantId ||
          pair.participantBId === participant.participantId,
      )
      .map((pair) => toRankedCandidate(pair, participant.participantId))
      .filter((candidate): candidate is RankedCandidate => candidate !== null)
      .sort(
        (left, right) =>
          right.mutualScoreBps - left.mutualScoreBps ||
          right.subjectToCandidateScoreBps - left.subjectToCandidateScoreBps ||
          Math.min(right.subjectCoverageBps, right.candidateCoverageBps) -
            Math.min(left.subjectCoverageBps, left.candidateCoverageBps) ||
          compareCanonicalStrings(
            left.candidateParticipantId,
            right.candidateParticipantId,
          ),
      );

    rankings.set(participant.participantId, {
      participantId: participant.participantId,
      requestedTopN: topN,
      totalEligibleCandidates: candidates.length,
      candidates: candidates.slice(0, topN).map((candidate, index) => ({
        ...candidate,
        rank: index + 1,
      })),
    });
  }

  return Object.fromEntries(
    [...rankings.entries()].sort(([left], [right]) =>
      compareCanonicalStrings(left, right),
    ),
  );
}

export function runPreEventMatching(
  input: PreEventMatchingInput,
): PreEventMatchingResult {
  const topN = validateRun(input);
  const normalized = normalizeParticipants(
    input.participants,
    input.normalizationConfig,
  );
  const versions = makeVersionStamp(input, normalized.participants);
  const women = normalized.participants
    .filter((participant) => participant.gender === "woman")
    .sort((left, right) =>
      compareCanonicalStrings(left.participantId, right.participantId),
    );
  const men = normalized.participants
    .filter((participant) => participant.gender === "man")
    .sort((left, right) =>
      compareCanonicalStrings(left.participantId, right.participantId),
    );

  const eligiblePairs: PairEvaluation[] = [];
  const excludedPairs: ExcludedPair[] = [];

  for (const participantA of women) {
    for (const participantB of men) {
      const pairId = createPairId(
        participantA.participantId,
        participantB.participantId,
      );
      const constraints = evaluatePairConstraints(
        participantA,
        participantB,
        input.eventAgeEligibility,
      );
      const reasons = exclusionReasons(constraints);

      if (reasons.length > 0) {
        excludedPairs.push({
          pairId,
          participantAId: participantA.participantId,
          participantBId: participantB.participantId,
          scoringStatus: "NOT_SCORED_CONSTRAINT_FAILURE",
          constraints,
          exclusionReasons: reasons,
          aToBScoreBps: null,
          bToAScoreBps: null,
          mutualScoreBps: null,
          versions,
        });
        continue;
      }

      const aToB = scoreDirection(
        participantA,
        participantB,
        input.matchingConfig,
        input.normalizationConfig,
      );
      const bToA = scoreDirection(
        participantB,
        participantA,
        input.matchingConfig,
        input.normalizationConfig,
      );
      const mutualScoreBps = harmonicMean(aToB.scoreBps, bToA.scoreBps);
      const warnings = pairWarnings(
        aToB.coverageBps,
        bToA.coverageBps,
        input.matchingConfig.lowCoverageThresholdBps,
        aToB.scoreBps !== null,
        bToA.scoreBps !== null,
      );

      eligiblePairs.push({
        pairId,
        participantAId: participantA.participantId,
        participantBId: participantB.participantId,
        scoringStatus: mutualScoreBps === null
          ? "NOT_SCORED_INSUFFICIENT_DATA"
          : "SCORED",
        constraints,
        aToB,
        bToA,
        mutualScoreBps,
        warnings,
        versions,
      });
    }
  }

  eligiblePairs.sort((left, right) =>
    compareCanonicalStrings(left.pairId, right.pairId),
  );
  excludedPairs.sort((left, right) =>
    compareCanonicalStrings(left.pairId, right.pairId),
  );
  const rankings = buildRankings(normalized.participants, eligiblePairs, topN);

  return {
    eligiblePairs,
    excludedPairs,
    rankings,
    participantDiagnostics: normalized.diagnostics,
    metadata: {
      runId: input.runId.trim(),
      eventId: input.eventId.trim(),
      eventDate: input.eventDate,
      eventAgeEligibility: {
        woman: { ...input.eventAgeEligibility.woman },
        man: { ...input.eventAgeEligibility.man },
      },
      ...versions,
      hashAlgorithm: "fnv1a32",
      topN,
      participantCount: normalized.participants.length,
      structuralPairCount: women.length * men.length,
      eligiblePairCount: eligiblePairs.length,
      excludedPairCount: excludedPairs.length,
    },
  };
}

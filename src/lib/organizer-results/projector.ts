import { isEventIntakeDiagnosticCodePath, type RealV1EventMatchingResult } from "../event-matching";
import {
  ALL_DIMENSIONS,
  SCORED_DIMENSIONS,
  isMatchingDimensionReasonCode,
  isMatchingExclusionCode,
  isMatchingNormalizationDiagnosticCode,
  isMatchingPairWarningCode,
  isRealV1OrganizerSafeMatchingDiagnosticPath,
  type ConstraintDirection,
  type Reason,
} from "../matching";
import { REAL_V1_SCORING_MATCHING_CONFIG } from "../questionnaire-matching-adapter";
import type {
  OrganizerDimension,
  OrganizerDirection,
  OrganizerReason,
  OrganizerResultProjection,
} from "./types";

export const ORGANIZER_RESULT_SCHEMA_VERSION = "organizer-v1" as const;

/** Fixed error text: malformed runtime values are never reflected into logs or output. */
export class OrganizerProjectionInputError extends Error {
  readonly code = "INVALID_ORGANIZER_RESULT";

  constructor() {
    super("Organizer result projection requires a valid event matching result.");
    this.name = "OrganizerProjectionInputError";
  }
}

function fail(): never {
  throw new OrganizerProjectionInputError();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isNonemptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function isScore(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 10_000;
}

function isScoreOrNull(value: unknown): value is number | null {
  return value === null || isScore(value);
}

function isDirection(value: unknown): value is ConstraintDirection {
  return value === "A_TO_B" || value === "B_TO_A" || value === "PAIR";
}

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function validateReason(value: unknown, isValidCode: (code: unknown) => boolean): asserts value is Reason {
  if (!isRecord(value) || !isValidCode(value.code) ||
    (value.direction !== undefined && !isDirection(value.direction))) fail();
}

function validateReasons(
  value: unknown,
  isValidCode: (code: unknown) => boolean,
): asserts value is readonly Reason[] {
  if (!Array.isArray(value)) fail();
  for (const reason of value) validateReason(reason, isValidCode);
}

function projectReason(reason: Reason): OrganizerReason {
  return reason.direction === undefined
    ? { code: reason.code }
    : { code: reason.code, direction: reason.direction };
}

function validateDirection(value: unknown, subject: string, candidate: string): void {
  if (!isRecord(value) || value.subjectParticipantId !== subject ||
    value.candidateParticipantId !== candidate || !isScoreOrNull(value.scoreBps) ||
    !isScore(value.coverageBps) || !Array.isArray(value.dimensions)) fail();
  const dimensions = new Set<string>();
  for (const dimension of value.dimensions) {
    if (!isRecord(dimension) || typeof dimension.dimension !== "string" ||
      !(ALL_DIMENSIONS as readonly string[]).includes(dimension.dimension) ||
      !isScoreOrNull(dimension.scoreBps) || !isScore(dimension.inputCoverageBps) ||
      !Array.isArray(dimension.reasonCodes) ||
      !dimension.reasonCodes.every((code) => isMatchingDimensionReasonCode(
        dimension.dimension, REAL_V1_SCORING_MATCHING_CONFIG.scoringMode, code,
      )) || dimensions.has(dimension.dimension)) fail();
    dimensions.add(dimension.dimension);
  }
  for (const key of SCORED_DIMENSIONS) if (!dimensions.has(key)) fail();
}

function projectDirection(direction: RealV1EventMatchingResult["matching"]["eligiblePairs"][number]["aToB"]): OrganizerDirection {
  const dimensions: OrganizerDimension[] = direction.dimensions
    .filter((item) => (SCORED_DIMENSIONS as readonly string[]).includes(item.dimension))
    .map((item) => ({
      dimension: item.dimension as OrganizerDimension["dimension"],
      scoreBps: item.scoreBps,
      inputCoverageBps: item.inputCoverageBps,
      reasonCodes: [...item.reasonCodes],
    }));
  return { scoreBps: direction.scoreBps, coverageBps: direction.coverageBps, dimensions };
}

/** Validate only the fields and cross-field invariants this projection consumes. */
function validateConsumedResult(value: unknown): asserts value is RealV1EventMatchingResult {
  if (!isRecord(value) || (value.intakeStatus !== "complete" && value.intakeStatus !== "partial") ||
    value.eventPolicy !== "woman-man" || !isCount(value.submittedParticipantCount) ||
    !isCount(value.adaptedParticipantCount) || !isCount(value.scoredPairCount) ||
    !Array.isArray(value.rejectedParticipantIds) || !Array.isArray(value.intakeDiagnostics) ||
    !isRecord(value.matching)) fail();

  const rejected = new Set<string>();
  for (const id of value.rejectedParticipantIds) {
    if (!isId(id) || rejected.has(id)) fail();
    rejected.add(id);
  }
  if (value.submittedParticipantCount !== value.adaptedParticipantCount + rejected.size ||
    (value.intakeStatus === "complete") !== (rejected.size === 0)) fail();

  const matching = value.matching;
  if (!isRecord(matching.metadata) || !Array.isArray(matching.eligiblePairs) ||
    !Array.isArray(matching.excludedPairs) || !Array.isArray(matching.participantDiagnostics) ||
    !isRecord(matching.rankings)) fail();
  const meta = matching.metadata;
  for (const key of ["runId", "eventId", "eventDate", "questionnaireVersion",
    "normalizationVersion", "algorithmVersion", "configId", "configHash", "inputHash"] as const) {
    if (!isNonemptyString(meta[key])) fail();
  }
  if (meta.hashAlgorithm !== "fnv1a32" || !isCount(meta.participantCount) ||
    !isCount(meta.structuralPairCount) || !isCount(meta.eligiblePairCount) ||
    !isCount(meta.excludedPairCount) || !isCount(meta.topN) ||
    meta.topN < 1 || meta.topN > 20 ||
    !isRecord(meta.eventAgeEligibility)) fail();
  for (const gender of ["woman", "man"] as const) {
    const band = meta.eventAgeEligibility[gender];
    if (!isRecord(band) || !isCount(band.minAge) || !isCount(band.maxAge) ||
      band.minAge > band.maxAge) fail();
  }
  if (meta.participantCount !== value.adaptedParticipantCount ||
    meta.eligiblePairCount !== matching.eligiblePairs.length ||
    meta.excludedPairCount !== matching.excludedPairs.length ||
    meta.structuralPairCount !== meta.eligiblePairCount + meta.excludedPairCount) fail();

  const rankingEntries = Object.entries(matching.rankings);
  if (rankingEntries.length !== value.adaptedParticipantCount) fail();
  const accepted = new Set<string>();
  const rankingReferences: { subjectId: string; candidateId: string; pairId: string }[] = [];
  for (const [id, ranking] of rankingEntries) {
    if (!isId(id) || rejected.has(id) || !isRecord(ranking) || ranking.participantId !== id ||
      ranking.requestedTopN !== meta.topN || !isCount(ranking.totalEligibleCandidates) ||
      !Array.isArray(ranking.candidates) || ranking.candidates.length > meta.topN ||
      ranking.candidates.length > ranking.totalEligibleCandidates) fail();
    accepted.add(id);
    for (const [index, candidate] of ranking.candidates.entries()) {
      if (!isRecord(candidate) || candidate.rank !== index + 1 ||
        !isId(candidate.pairId) || !isId(candidate.candidateParticipantId) ||
        !isScore(candidate.mutualScoreBps) ||
        !isScore(candidate.subjectToCandidateScoreBps) ||
        !isScore(candidate.candidateToSubjectScoreBps) ||
        !isScore(candidate.subjectCoverageBps) || !isScore(candidate.candidateCoverageBps)) fail();
      validateReasons(candidate.warnings, isMatchingPairWarningCode);
      rankingReferences.push({
        subjectId: id,
        candidateId: candidate.candidateParticipantId,
        pairId: candidate.pairId,
      });
    }
  }

  const pairIds = new Set<string>();
  const scoredPairs = new Map<string, { participantAId: string; participantBId: string }>();
  let scored = 0;
  for (const pair of matching.eligiblePairs) {
    if (!isRecord(pair) || !isId(pair.pairId) || pairIds.has(pair.pairId) ||
      !isId(pair.participantAId) || !isId(pair.participantBId) ||
      !accepted.has(pair.participantAId) || !accepted.has(pair.participantBId) ||
      (pair.scoringStatus !== "SCORED" && pair.scoringStatus !== "NOT_SCORED_INSUFFICIENT_DATA") ||
      !isScoreOrNull(pair.mutualScoreBps)) fail();
    pairIds.add(pair.pairId);
    if (pair.scoringStatus === "SCORED") {
      if (!isScore(pair.mutualScoreBps)) fail();
      scored++;
      scoredPairs.set(pair.pairId, {
        participantAId: pair.participantAId,
        participantBId: pair.participantBId,
      });
    } else if (pair.mutualScoreBps !== null) fail();
    validateDirection(pair.aToB, pair.participantAId, pair.participantBId);
    validateDirection(pair.bToA, pair.participantBId, pair.participantAId);
    validateReasons(pair.warnings, isMatchingPairWarningCode);
  }
  if (scored !== value.scoredPairCount) fail();

  for (const pair of matching.excludedPairs) {
    if (!isRecord(pair) || !isId(pair.pairId) || pairIds.has(pair.pairId) ||
      !isId(pair.participantAId) || !isId(pair.participantBId) ||
      !accepted.has(pair.participantAId) || !accepted.has(pair.participantBId) ||
      pair.scoringStatus !== "NOT_SCORED_CONSTRAINT_FAILURE") fail();
    pairIds.add(pair.pairId);
    validateReasons(pair.exclusionReasons, isMatchingExclusionCode);
  }

  for (const { subjectId, candidateId, pairId } of rankingReferences) {
    const pair = scoredPairs.get(pairId);
    if (!pair || !(
      (subjectId === pair.participantAId && candidateId === pair.participantBId) ||
      (subjectId === pair.participantBId && candidateId === pair.participantAId)
    )) fail();
  }

  for (const diagnostic of value.intakeDiagnostics) {
    if (!isRecord(diagnostic) || !isId(diagnostic.participantId) ||
      (diagnostic.severity !== "error" && diagnostic.severity !== "warning") ||
      !isEventIntakeDiagnosticCodePath(diagnostic.stage, diagnostic.code, diagnostic.path)) fail();
  }
  for (const diagnostic of matching.participantDiagnostics) {
    if (!isRecord(diagnostic) || !isId(diagnostic.participantId) ||
      (diagnostic.severity !== "error" && diagnostic.severity !== "warning") ||
      !isMatchingNormalizationDiagnosticCode(diagnostic.code) ||
      !isRealV1OrganizerSafeMatchingDiagnosticPath(diagnostic.path)) fail();
  }
}

/** Read-only, ID-only organizer view of an already completed event run. */
export function projectOrganizerResult(result: RealV1EventMatchingResult): OrganizerResultProjection {
  try {
    validateConsumedResult(result);
    const { matching } = result;
    const { metadata } = matching;
    const participants = Object.entries(matching.rankings)
      .sort(([a], [b]) => compareCodeUnits(a, b))
      .map(([, ranking]) => ({
        participantId: ranking.participantId,
        totalScoredCandidates: ranking.totalEligibleCandidates,
        rankedCandidates: ranking.candidates.map((candidate) => ({
          rank: candidate.rank,
          pairId: candidate.pairId,
          candidateParticipantId: candidate.candidateParticipantId,
          mutualScoreBps: candidate.mutualScoreBps,
          subjectToCandidateScoreBps: candidate.subjectToCandidateScoreBps,
          candidateToSubjectScoreBps: candidate.candidateToSubjectScoreBps,
          subjectCoverageBps: candidate.subjectCoverageBps,
          candidateCoverageBps: candidate.candidateCoverageBps,
          warnings: candidate.warnings.map(projectReason),
        })),
      }));

    return {
      projectionSchemaVersion: ORGANIZER_RESULT_SCHEMA_VERSION,
      summary: {
        runId: metadata.runId,
        eventId: metadata.eventId,
        eventDate: metadata.eventDate,
        eventPolicy: result.eventPolicy,
        eventAgeEligibility: {
          woman: { minAge: metadata.eventAgeEligibility.woman.minAge, maxAge: metadata.eventAgeEligibility.woman.maxAge },
          man: { minAge: metadata.eventAgeEligibility.man.minAge, maxAge: metadata.eventAgeEligibility.man.maxAge },
        },
        intakeStatus: result.intakeStatus,
        submittedParticipantCount: result.submittedParticipantCount,
        adaptedParticipantCount: result.adaptedParticipantCount,
        rejectedParticipantCount: result.rejectedParticipantIds.length,
        structuralPairCount: metadata.structuralPairCount,
        eligiblePairCount: metadata.eligiblePairCount,
        scoredPairCount: result.scoredPairCount,
        excludedPairCount: metadata.excludedPairCount,
        zeroScoredCandidateParticipantCount: participants.filter((item) => item.totalScoredCandidates === 0).length,
        topN: metadata.topN,
      },
      audit: {
        questionnaireVersion: metadata.questionnaireVersion,
        normalizationVersion: metadata.normalizationVersion,
        algorithmVersion: metadata.algorithmVersion,
        configId: metadata.configId,
        configHash: metadata.configHash,
        inputHash: metadata.inputHash,
        hashAlgorithm: metadata.hashAlgorithm,
      },
      participants,
      pairs: matching.eligiblePairs.map((pair) => ({
        pairId: pair.pairId,
        participantAId: pair.participantAId,
        participantBId: pair.participantBId,
        scoringStatus: pair.scoringStatus,
        mutualScoreBps: pair.mutualScoreBps,
        aToB: projectDirection(pair.aToB),
        bToA: projectDirection(pair.bToA),
        warnings: pair.warnings.map(projectReason),
      })),
      rejectedParticipants: result.rejectedParticipantIds.map((participantId) => ({ participantId })),
      intakeDiagnostics: result.intakeDiagnostics.map(({ participantId, stage, severity, code, path }) =>
        ({ participantId, stage, severity, code, path })),
      matchingDiagnostics: matching.participantDiagnostics.map(({ participantId, severity, code, path }) =>
        ({ participantId, severity, code, path })),
      excludedPairs: matching.excludedPairs.map((pair) => ({
        pairId: pair.pairId,
        participantAId: pair.participantAId,
        participantBId: pair.participantBId,
        exclusionReasons: pair.exclusionReasons.map(projectReason),
      })),
    };
  } catch {
    // Includes hostile runtime getters: never surface an arbitrary thrown value.
    return fail();
  }
}

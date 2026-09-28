import type {
  ConstraintDirection,
  ConstraintResult,
  DealBreakerRule,
  EventAgeEligibility,
  FactValue,
  NormalizedParticipant,
} from "./types";
import { compareCanonicalStrings, stableStringify } from "./utils";

export const MATCHING_CONSTRAINT_CODES = Object.freeze([
  "SAME_EVENT", "WOMAN_MAN_PAIR", "PARTICIPANT_INPUT_VALID",
  "PARTICIPANT_INPUT_INVALID", "PARTICIPANT_ELIGIBLE",
  "PARTICIPANT_INELIGIBLE", "PARTICIPANT_WITHDRAWN",
  "GENDER_PREFERENCE_MATCH", "GENDER_PREFERENCE_MISMATCH",
  "INSUFFICIENT_EVENT_AGE_DATA", "PARTICIPANT_IN_EVENT_AGE_RANGE",
  "PARTICIPANT_OUTSIDE_EVENT_AGE_RANGE", "NO_EXPLICIT_DEAL_BREAKERS",
  "INSUFFICIENT_CONSTRAINT_DATA", "EXPLICIT_DEAL_BREAKER", "DEAL_BREAKER_CLEAR",
] as const);
export type MatchingConstraintCode = (typeof MATCHING_CONSTRAINT_CODES)[number];
export const MATCHING_EXCLUSION_CODES = Object.freeze([
  "SAME_EVENT", "WOMAN_MAN_PAIR", "PARTICIPANT_INPUT_INVALID",
  "PARTICIPANT_INELIGIBLE", "PARTICIPANT_WITHDRAWN",
  "GENDER_PREFERENCE_MISMATCH", "INSUFFICIENT_EVENT_AGE_DATA",
  "PARTICIPANT_OUTSIDE_EVENT_AGE_RANGE", "INSUFFICIENT_CONSTRAINT_DATA",
  "EXPLICIT_DEAL_BREAKER",
] as const);
const constraintCodeSet: ReadonlySet<string> = new Set(MATCHING_CONSTRAINT_CODES);
const exclusionCodeSet: ReadonlySet<string> = new Set(MATCHING_EXCLUSION_CODES);
export function isMatchingConstraintCode(value: unknown): boolean {
  return typeof value === "string" && constraintCodeSet.has(value);
}
/** Passing constraint codes must never be projected as exclusion reasons. */
export function isMatchingExclusionCode(value: unknown): boolean {
  return typeof value === "string" && exclusionCodeSet.has(value);
}

export function createPairId(leftId: string, rightId: string): string {
  return JSON.stringify([leftId, rightId].sort(compareCanonicalStrings));
}

function valuesEqual(left: FactValue, right: FactValue): boolean {
  return stableStringify(left) === stableStringify(right);
}

function triggersDealBreaker(
  candidateValue: FactValue,
  rule: DealBreakerRule,
): boolean {
  switch (rule.operator) {
    case "equals":
      return valuesEqual(candidateValue, rule.value);
    case "not_equals":
      return !valuesEqual(candidateValue, rule.value);
    case "includes":
      return (
        Array.isArray(candidateValue) &&
        candidateValue.some((value) => valuesEqual(value, rule.value))
      );
    case "not_includes":
      return (
        Array.isArray(candidateValue) &&
        !candidateValue.some((value) => valuesEqual(value, rule.value))
      );
    case "greater_than":
      return (
        typeof candidateValue === "number" &&
        typeof rule.value === "number" &&
        candidateValue > rule.value
      );
    case "less_than":
      return (
        typeof candidateValue === "number" &&
        typeof rule.value === "number" &&
        candidateValue < rule.value
      );
  }
}

function constraintResult(
  code: MatchingConstraintCode,
  direction: ConstraintDirection,
  passed: boolean,
  evidence: ConstraintResult["evidence"],
): ConstraintResult {
  return { code, direction, passed, evidence };
}

function evaluateDealBreakers(
  subject: NormalizedParticipant,
  candidate: NormalizedParticipant,
  direction: ConstraintDirection,
): ConstraintResult[] {
  if (subject.dealBreakers.length === 0) {
    return [
      constraintResult("NO_EXPLICIT_DEAL_BREAKERS", direction, true, {
        subjectParticipantId: subject.participantId,
      }),
    ];
  }

  return subject.dealBreakers.map<ConstraintResult>((rule) => {
    const candidateValue = candidate.facts[rule.factKey];
    if (candidateValue === undefined) {
      return constraintResult("INSUFFICIENT_CONSTRAINT_DATA", direction, false, {
        subjectParticipantId: subject.participantId,
        candidateParticipantId: candidate.participantId,
        factKey: rule.factKey,
      });
    }

    const triggered = triggersDealBreaker(candidateValue, rule);
    return constraintResult(
      triggered ? "EXPLICIT_DEAL_BREAKER" : "DEAL_BREAKER_CLEAR",
      direction,
      !triggered,
      {
        subjectParticipantId: subject.participantId,
        candidateParticipantId: candidate.participantId,
        factKey: rule.factKey,
        operator: rule.operator,
        candidateValue: stableStringify(candidateValue),
        ruleValue: stableStringify(rule.value),
      },
    );
  });
}

export function evaluatePairConstraints(
  participantA: NormalizedParticipant,
  participantB: NormalizedParticipant,
  eventAgeEligibility: EventAgeEligibility,
): readonly ConstraintResult[] {
  const results: ConstraintResult[] = [];
  const push = (
    code: MatchingConstraintCode,
    direction: ConstraintDirection,
    passed: boolean,
    evidence: Readonly<Record<string, string | number | boolean>>,
  ) => results.push({ code, direction, passed, evidence });

  push("SAME_EVENT", "PAIR", participantA.eventId === participantB.eventId, {
    participantAEventId: participantA.eventId,
    participantBEventId: participantB.eventId,
  });

  push(
    "WOMAN_MAN_PAIR",
    "PAIR",
    participantA.gender === "woman" && participantB.gender === "man",
    {
      participantAGender: participantA.gender ?? "missing",
      participantBGender: participantB.gender ?? "missing",
    },
  );

  for (const [participant, direction] of [
    [participantA, "A_TO_B"],
    [participantB, "B_TO_A"],
  ] as const) {
    push(
      participant.normalizationValid
        ? "PARTICIPANT_INPUT_VALID"
        : "PARTICIPANT_INPUT_INVALID",
      direction,
      participant.normalizationValid,
      { participantId: participant.participantId },
    );

    const statusCode = participant.status === "withdrawn"
      ? "PARTICIPANT_WITHDRAWN"
      : participant.status === "eligible"
        ? "PARTICIPANT_ELIGIBLE"
        : "PARTICIPANT_INELIGIBLE";
    push(
      statusCode,
      direction,
      participant.status === "eligible",
      {
        participantId: participant.participantId,
        status: participant.status ?? "missing",
      },
    );
  }

  const aAcceptsB =
    participantB.gender !== null &&
    participantA.acceptedGenders.includes(participantB.gender);
  const bAcceptsA =
    participantA.gender !== null &&
    participantB.acceptedGenders.includes(participantA.gender);

  push(
    aAcceptsB ? "GENDER_PREFERENCE_MATCH" : "GENDER_PREFERENCE_MISMATCH",
    "A_TO_B",
    aAcceptsB,
    {
      subjectParticipantId: participantA.participantId,
      candidateGender: participantB.gender ?? "missing",
    },
  );
  push(
    bAcceptsA ? "GENDER_PREFERENCE_MATCH" : "GENDER_PREFERENCE_MISMATCH",
    "B_TO_A",
    bAcceptsA,
    {
      subjectParticipantId: participantB.participantId,
      candidateGender: participantA.gender ?? "missing",
    },
  );

  for (const participant of [participantA, participantB]) {
    const ageBand = participant.gender === "woman"
      ? eventAgeEligibility.woman
      : participant.gender === "man"
        ? eventAgeEligibility.man
        : null;
    const hasAgeData = participant.age !== null && ageBand !== null;
    const ageMatch =
      hasAgeData &&
      participant.age! >= ageBand.minAge &&
      participant.age! <= ageBand.maxAge;

    push(
      !hasAgeData
        ? "INSUFFICIENT_EVENT_AGE_DATA"
        : ageMatch
          ? "PARTICIPANT_IN_EVENT_AGE_RANGE"
          : "PARTICIPANT_OUTSIDE_EVENT_AGE_RANGE",
      "PAIR",
      Boolean(ageMatch),
      {
        participantId: participant.participantId,
        gender: participant.gender ?? "missing",
        age: participant.age ?? "missing",
        minAge: ageBand?.minAge ?? "missing",
        maxAge: ageBand?.maxAge ?? "missing",
      },
    );
  }

  results.push(...evaluateDealBreakers(participantA, participantB, "A_TO_B"));
  results.push(...evaluateDealBreakers(participantB, participantA, "B_TO_A"));

  return results;
}

import type {
  ConstraintDirection,
  ConstraintResult,
  DealBreakerRule,
  FactValue,
  NormalizedParticipant,
} from "./types";
import { compareCanonicalStrings, stableStringify } from "./utils";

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

function evaluateDealBreakers(
  subject: NormalizedParticipant,
  candidate: NormalizedParticipant,
  direction: ConstraintDirection,
): ConstraintResult[] {
  if (subject.dealBreakers.length === 0) {
    return [
      {
        code: "NO_EXPLICIT_DEAL_BREAKERS",
        direction,
        passed: true,
        evidence: { subjectParticipantId: subject.participantId },
      },
    ];
  }

  return subject.dealBreakers.map<ConstraintResult>((rule) => {
    const candidateValue = candidate.facts[rule.factKey];
    if (candidateValue === undefined) {
      const result: ConstraintResult = {
        code: "INSUFFICIENT_CONSTRAINT_DATA",
        direction,
        passed: false,
        evidence: {
          subjectParticipantId: subject.participantId,
          candidateParticipantId: candidate.participantId,
          factKey: rule.factKey,
        },
      };
      return result;
    }

    const triggered = triggersDealBreaker(candidateValue, rule);
    const result: ConstraintResult = {
      code: triggered ? "EXPLICIT_DEAL_BREAKER" : "DEAL_BREAKER_CLEAR",
      direction,
      passed: !triggered,
      evidence: {
        subjectParticipantId: subject.participantId,
        candidateParticipantId: candidate.participantId,
        factKey: rule.factKey,
        operator: rule.operator,
        candidateValue: stableStringify(candidateValue),
        ruleValue: stableStringify(rule.value),
      },
    };
    return result;
  });
}

export function evaluatePairConstraints(
  participantA: NormalizedParticipant,
  participantB: NormalizedParticipant,
): readonly ConstraintResult[] {
  const results: ConstraintResult[] = [];
  const push = (
    code: string,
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

  const aHasAgeData =
    participantB.age !== null &&
    participantA.preferredAgeRange.min !== null &&
    participantA.preferredAgeRange.max !== null;
  const bHasAgeData =
    participantA.age !== null &&
    participantB.preferredAgeRange.min !== null &&
    participantB.preferredAgeRange.max !== null;
  const aAgeMatch =
    aHasAgeData &&
    participantB.age! >= participantA.preferredAgeRange.min! &&
    participantB.age! <= participantA.preferredAgeRange.max!;
  const bAgeMatch =
    bHasAgeData &&
    participantA.age! >= participantB.preferredAgeRange.min! &&
    participantA.age! <= participantB.preferredAgeRange.max!;

  push(
    !aHasAgeData
      ? "INSUFFICIENT_CONSTRAINT_DATA"
      : aAgeMatch
        ? "AGE_IN_PREFERRED_RANGE"
        : "AGE_OUTSIDE_PREFERRED_RANGE",
    "A_TO_B",
    Boolean(aAgeMatch),
    {
      subjectParticipantId: participantA.participantId,
      candidateAge: participantB.age ?? "missing",
      preferredMin: participantA.preferredAgeRange.min ?? "missing",
      preferredMax: participantA.preferredAgeRange.max ?? "missing",
    },
  );
  push(
    !bHasAgeData
      ? "INSUFFICIENT_CONSTRAINT_DATA"
      : bAgeMatch
        ? "AGE_IN_PREFERRED_RANGE"
        : "AGE_OUTSIDE_PREFERRED_RANGE",
    "B_TO_A",
    Boolean(bAgeMatch),
    {
      subjectParticipantId: participantB.participantId,
      candidateAge: participantA.age ?? "missing",
      preferredMin: participantB.preferredAgeRange.min ?? "missing",
      preferredMax: participantB.preferredAgeRange.max ?? "missing",
    },
  );

  results.push(...evaluateDealBreakers(participantA, participantB, "A_TO_B"));
  results.push(...evaluateDealBreakers(participantB, participantA, "B_TO_A"));

  return results;
}

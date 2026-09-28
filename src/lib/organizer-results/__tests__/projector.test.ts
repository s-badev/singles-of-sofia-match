import { describe, expect, it } from "vitest";
import {
  runRealV1EventMatching,
  type RealV1EventMatchingInput,
  type RealV1EventMatchingResult,
} from "../../event-matching";
import { normalizeRealQuestionnaire, type RawRealQuestionnaireResponse } from "../../questionnaire";
import type { RankedCandidate } from "../../matching";
import {
  ORGANIZER_RESULT_SCHEMA_VERSION,
  OrganizerProjectionInputError,
  projectOrganizerResult,
} from "../index";

function record(
  participantId: string,
  gender: "woman" | "man",
  overrides: RawRealQuestionnaireResponse = {},
  status: "eligible" | "ineligible" | "withdrawn" = "eligible",
) {
  return {
    participantId,
    eventId: "synthetic-event",
    status,
    questionnaire: normalizeRealQuestionnaire({
      name: "име-канарче",
      email: "private-canary@example.test",
      socialHandle: "@social-canary",
      gender: gender === "woman" ? "Жена | Women" : "Мъж | Men",
      age: 30,
      height: 170,
      threeWordDescription: "описание-канарче",
      profession: "професия-канарче",
      hobbies: "хоби-канарче пътувания",
      relationshipIntention: "Сериозна връзка | Serious relationship 💕",
      relationshipValues: ["Доверие | Trust"],
      desiredPartnerQualities: ["Интелигентност| Intelligent"],
      selfDescribedQualities: ["Интелигентен| Intelligent"],
      ...overrides,
    }),
  };
}

function event(participants: RealV1EventMatchingInput["participants"], topN?: number): RealV1EventMatchingResult {
  return runRealV1EventMatching({
    runId: "synthetic-run",
    eventId: "synthetic-event",
    eventDate: "2026-09-13",
    eventAgeEligibility: {
      woman: { minAge: 25, maxAge: 38 },
      man: { minAge: 25, maxAge: 38 },
    },
    eventPolicy: "woman-man",
    participants,
    topN,
  });
}

function complete() {
  return event([record("w-2", "woman"), record("m-2", "man"),
    record("w-1", "woman"), record("m-1", "man")]);
}

function unsafeProjection(value: unknown) {
  return projectOrganizerResult(value as RealV1EventMatchingResult);
}

function replaceFirstCandidate(
  source: RealV1EventMatchingResult,
  subjectId: string,
  changes: Partial<RankedCandidate>,
): RealV1EventMatchingResult {
  const ranking = source.matching.rankings[subjectId];
  return {
    ...source,
    matching: {
      ...source.matching,
      rankings: {
        ...source.matching.rankings,
        [subjectId]: {
          ...ranking,
          candidates: [{ ...ranking.candidates[0], ...changes }, ...ranking.candidates.slice(1)],
        },
      },
    },
  };
}

describe("organizer-v1 result projection", () => {
  it("exports a versioned, complete ID-only summary with engine audit metadata", () => {
    const source = complete();
    const output = projectOrganizerResult(source);
    expect(ORGANIZER_RESULT_SCHEMA_VERSION).toBe("organizer-v1");
    expect(output.projectionSchemaVersion).toBe("organizer-v1");
    expect(output.summary).toMatchObject({
      runId: source.matching.metadata.runId,
      eventId: source.matching.metadata.eventId,
      eventDate: source.matching.metadata.eventDate,
      eventPolicy: "woman-man",
      intakeStatus: "complete",
      submittedParticipantCount: 4,
      adaptedParticipantCount: 4,
      rejectedParticipantCount: 0,
      structuralPairCount: 4,
      eligiblePairCount: 4,
      scoredPairCount: 4,
      excludedPairCount: 0,
      zeroScoredCandidateParticipantCount: 0,
      topN: 5,
    });
    expect(output.summary.eventAgeEligibility).toEqual(source.matching.metadata.eventAgeEligibility);
    expect(output.audit).toEqual({
      questionnaireVersion: source.matching.metadata.questionnaireVersion,
      normalizationVersion: source.matching.metadata.normalizationVersion,
      algorithmVersion: source.matching.metadata.algorithmVersion,
      configId: source.matching.metadata.configId,
      configHash: source.matching.metadata.configHash,
      inputHash: source.matching.metadata.inputHash,
      hashAlgorithm: source.matching.metadata.hashAlgorithm,
    });
  });

  it("preserves each participant's canonical engine ranking order and Top N", () => {
    const source = event([record("w", "woman"), record("m-2", "man"), record("m-1", "man")], 1);
    const output = projectOrganizerResult(source);
    expect(output.participants.map((p) => p.participantId)).toEqual(["m-1", "m-2", "w"]);
    for (const participant of output.participants) {
      const ranking = source.matching.rankings[participant.participantId];
      expect(participant.totalScoredCandidates).toBe(ranking.totalEligibleCandidates);
      expect(participant.rankedCandidates).toEqual(ranking.candidates.map((candidate) => ({
        rank: candidate.rank,
        pairId: candidate.pairId,
        candidateParticipantId: candidate.candidateParticipantId,
        mutualScoreBps: candidate.mutualScoreBps,
        subjectToCandidateScoreBps: candidate.subjectToCandidateScoreBps,
        candidateToSubjectScoreBps: candidate.candidateToSubjectScoreBps,
        subjectCoverageBps: candidate.subjectCoverageBps,
        candidateCoverageBps: candidate.candidateCoverageBps,
        warnings: candidate.warnings.map((warning) =>
          warning.direction === undefined ? { code: warning.code } : { code: warning.code, direction: warning.direction }),
      })));
    }
    expect(output.participants.find((p) => p.participantId === "w")?.totalScoredCandidates).toBe(2);
    expect(output.participants.find((p) => p.participantId === "w")?.rankedCandidates).toHaveLength(1);
  });

  it("copies each canonical pair once, including nullable scores, coverage and reason codes", () => {
    const source = complete();
    const output = projectOrganizerResult(source);
    expect(output.pairs.map((p) => p.pairId)).toEqual(source.matching.eligiblePairs.map((p) => p.pairId));
    expect(new Set(output.pairs.map((p) => p.pairId)).size).toBe(output.pairs.length);
    for (const [index, pair] of output.pairs.entries()) {
      const original = source.matching.eligiblePairs[index];
      expect(pair.scoringStatus).toBe(original.scoringStatus);
      expect(pair.mutualScoreBps).toBe(original.mutualScoreBps);
      expect(pair.aToB.scoreBps).toBe(original.aToB.scoreBps);
      expect(pair.bToA.scoreBps).toBe(original.bToA.scoreBps);
      expect(pair.aToB.coverageBps).toBe(original.aToB.coverageBps);
      expect(pair.bToA.coverageBps).toBe(original.bToA.coverageBps);
      expect(pair.aToB.dimensions.map((d) => d.dimension)).toEqual(original.aToB.dimensions
        .filter((d) => d.dimension !== "profession").map((d) => d.dimension));
      for (const [dimensionIndex, dimension] of pair.aToB.dimensions.entries()) {
        const originalDimension = original.aToB.dimensions[dimensionIndex];
        expect(dimension.scoreBps).toBe(originalDimension.scoreBps);
        expect(dimension.inputCoverageBps).toBe(originalDimension.inputCoverageBps);
        expect(dimension.reasonCodes).toEqual(originalDimension.reasonCodes);
      }
      expect(JSON.stringify(pair)).not.toContain("evidence");
      expect(JSON.stringify(pair)).not.toContain("profession");
    }
  });

  it("keeps partial intake rejection separate from engine pair exclusion", () => {
    const bad = { ...record("reject", "man"), questionnaire: {} as ReturnType<typeof normalizeRealQuestionnaire> };
    const source = event([record("w", "woman"), record("m", "man", {}, "withdrawn"), bad]);
    const output = projectOrganizerResult(source);
    expect(output.summary.intakeStatus).toBe("partial");
    expect(output.rejectedParticipants).toEqual([{ participantId: "reject" }]);
    expect(output.intakeDiagnostics).toContainEqual({
      participantId: "reject", stage: "intake", severity: "error",
      code: "INVALID_QUESTIONNAIRE_RESULT", path: "questionnaire",
    });
    expect(output.excludedPairs).toEqual(source.matching.excludedPairs.map((pair) => ({
      pairId: pair.pairId,
      participantAId: pair.participantAId,
      participantBId: pair.participantBId,
      exclusionReasons: pair.exclusionReasons.map((reason) =>
        reason.direction === undefined ? { code: reason.code } : { code: reason.code, direction: reason.direction }),
    })));
    expect(output.summary.excludedPairCount).toBe(1);
    expect(output.summary.scoredPairCount).toBe(0);
  });

  it("copies an eligible pair's null score and zero coverage when soft evidence is unavailable", () => {
    const source = event([
      record("w", "woman", { relationshipIntention: null, relationshipValues: null,
        desiredPartnerQualities: null, selfDescribedQualities: null }),
      record("m", "man", { relationshipIntention: null, relationshipValues: null,
        desiredPartnerQualities: null, selfDescribedQualities: null }),
    ]);
    const output = projectOrganizerResult(source);
    expect(source.matching.eligiblePairs[0].scoringStatus).toBe("NOT_SCORED_INSUFFICIENT_DATA");
    expect(output.pairs[0].mutualScoreBps).toBeNull();
    expect(output.pairs[0].aToB.scoreBps).toBeNull();
    expect(output.pairs[0].bToA.scoreBps).toBeNull();
    expect(output.pairs[0].aToB.coverageBps).toBe(0);
    expect(output.pairs[0].bToA.coverageBps).toBe(0);
    expect(output.summary.scoredPairCount).toBe(0);
    expect(output.summary.zeroScoredCandidateParticipantCount).toBe(2);
  });

  it("does not mistake a questionnaire diagnostic for an intake rejection", () => {
    const source = event([record("w", "woman", { sharedInterestsImportance: 0 }), record("m", "man")]);
    const output = projectOrganizerResult(source);
    expect(output.intakeDiagnostics.some((d) => d.code === "Q11_ZERO_RANGE_AMBIGUITY")).toBe(true);
    expect(output.rejectedParticipants).toEqual([]);
    expect(output.summary.intakeStatus).toBe("complete");
  });

  it("represents empty, one-sided and all-rejected events without allocation labels", () => {
    const empty = projectOrganizerResult(event([]));
    expect(empty.participants).toEqual([]);
    expect(empty.pairs).toEqual([]);
    expect(empty.summary.zeroScoredCandidateParticipantCount).toBe(0);
    const one = projectOrganizerResult(event([record("w", "woman")]));
    expect(one.participants).toEqual([{ participantId: "w", totalScoredCandidates: 0, rankedCandidates: [] }]);
    expect(one.summary.zeroScoredCandidateParticipantCount).toBe(1);
    const oneSided = projectOrganizerResult(event([record("w", "woman"), record("w-2", "woman")]));
    expect(oneSided.summary.zeroScoredCandidateParticipantCount).toBe(2);
    const rejected = projectOrganizerResult(event([{ ...record("r", "woman"), questionnaire: {} as ReturnType<typeof normalizeRealQuestionnaire> }]));
    expect(rejected.summary.intakeStatus).toBe("partial");
    expect(rejected.participants).toEqual([]);
    expect(rejected.rejectedParticipants).toEqual([{ participantId: "r" }]);
    expect(JSON.stringify(oneSided)).not.toContain("unmatched");
  });

  it("preserves prototype-like opaque IDs as array values across JSON round-trip", () => {
    const source = event([record("__proto__", "woman"), record("constructor", "man"), record("toString", "woman")]);
    const output = projectOrganizerResult(source);
    expect(output.participants.map((p) => p.participantId)).toEqual(["__proto__", "constructor", "toString"]);
    const pairs = new Map(output.pairs.map((pair) => [pair.pairId, pair]));
    for (const participant of output.participants) {
      for (const candidate of participant.rankedCandidates) {
        const pair = pairs.get(candidate.pairId);
        expect(pair).toBeDefined();
        expect([pair?.participantAId, pair?.participantBId]).toContain(participant.participantId);
        expect([pair?.participantAId, pair?.participantBId]).toContain(candidate.candidateParticipantId);
      }
    }
    expect(JSON.parse(JSON.stringify(output))).toEqual(output);
    expect(Object.keys(output)).toContain("participants");
    expect(Array.isArray(output.participants)).toBe(true);
  });

  it("is byte-equivalent under input reorder and never mutates the source", () => {
    const records = [record("w-2", "woman"), record("m-2", "man"), record("w-1", "woman"), record("m-1", "man")];
    const source = event(records);
    const before = JSON.stringify(source);
    const first = projectOrganizerResult(source);
    const second = projectOrganizerResult(event([...records].reverse()));
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.stringify(source)).toBe(before);
    expect(projectOrganizerResult(source)).toEqual(first);
  });

  it("never exposes identity, free text, profession, red-flag text, diagnostic details or evidence", () => {
    const source = event([
      record("w", "woman", { biggestRedFlag: "тайна-ред-флаг-канарче" }),
      record("m", "man"),
    ]);
    expect(source.intakeDiagnostics.some((item) => item.code === "UNKNOWN_OPTION")).toBe(true);
    const decorated = {
      ...source,
      intakeDiagnostics: source.intakeDiagnostics.map((diagnostic) => ({
        ...diagnostic, details: { secret: "intake-detail-canary" },
      })),
      matching: {
        ...source.matching,
        eligiblePairs: source.matching.eligiblePairs.map((pair, index) => index === 0 ? {
          ...pair,
          warnings: [{ code: "LOW_COVERAGE", direction: "A_TO_B" as const,
            details: { secret: "reason-detail-canary" } }],
          aToB: {
            ...pair.aToB,
            dimensions: pair.aToB.dimensions.map((dimension, dimensionIndex) => dimensionIndex === 0
              ? { ...dimension, evidence: [{ key: "secret", value: "dimension-evidence-canary" }] }
              : dimension),
          },
        } : pair),
        participantDiagnostics: [{ participantId: "w", severity: "warning" as const,
          code: "DUPLICATE_OPTION_COLLAPSED", path: "answers.values",
          details: { secret: "diagnostic-detail-canary" } }],
      },
    };
    const output = projectOrganizerResult(decorated);
    const serialized = JSON.stringify(output);
    for (const secret of ["име-канарче", "private-canary@example.test", "@social-canary",
      "описание-канарче", "хоби-канарче", "професия-канарче",
      "тайна-ред-флаг-канарче", "diagnostic-detail-canary", "intake-detail-canary", "reason-detail-canary",
      "dimension-evidence-canary", "evidence", "details"]) {
      expect(serialized).not.toContain(secret);
    }
    expect(output.matchingDiagnostics).toEqual([
      { participantId: "w", severity: "warning", code: "DUPLICATE_OPTION_COLLAPSED", path: "answers.values" },
    ]);
    expect(output.pairs[0].warnings).toEqual([{ code: "LOW_COVERAGE", direction: "A_TO_B" }]);
  });

  it("rejects canary, noncanonical-path, and wrong-stage intake diagnostics", () => {
    const source = complete();
    for (const diagnostic of [
      { participantId: "w-1", stage: "questionnaire", severity: "error",
        code: "PRIVATE_CANARY", path: "age" },
      { participantId: "w-1", stage: "questionnaire", severity: "error",
        code: "UNKNOWN_OPTION", path: "email[4]" },
      { participantId: "w-1", stage: "adapter", severity: "error",
        code: "UNKNOWN_OPTION", path: "relationshipValues[0]" },
    ]) {
      expect(() => unsafeProjection({ ...source, intakeDiagnostics: [diagnostic] }))
        .toThrow(OrganizerProjectionInputError);
    }
  });

  it("uses canonical matching diagnostic codes and real-v1-safe paths", () => {
    const source = complete();
    const diagnostic = { participantId: "w-1", severity: "warning" as const, code: "DUPLICATE_OPTION_COLLAPSED",
      path: "answers.values", details: { secret: "private-canary" } };
    const valid = { ...source, matching: { ...source.matching, participantDiagnostics: [diagnostic] } };
    expect(projectOrganizerResult(valid).matchingDiagnostics).toEqual([{
      participantId: "w-1", severity: "warning", code: "DUPLICATE_OPTION_COLLAPSED",
      path: "answers.values",
    }]);
    for (const malformed of [
      { ...diagnostic, code: "PRIVATE_CANARY" },
      { ...diagnostic, path: "facts.PRIVATE_CANARY" },
      { ...diagnostic, path: "answers.lifestyle.PRIVATE_CANARY" },
      { ...diagnostic, path: "answers.communication.PRIVATE_CANARY" },
    ]) {
      expect(() => unsafeProjection({ ...source, matching: {
        ...source.matching, participantDiagnostics: [malformed],
      } })).toThrow(OrganizerProjectionInputError);
    }
  });

  it("rejects scoring reasons outside their real-v1 dimension and mode", () => {
    const source = complete();
    const firstPair = source.matching.eligiblePairs[0];
    expect(projectOrganizerResult(source).pairs[0].aToB.dimensions
      .find((item) => item.dimension === "values")?.reasonCodes).toEqual(
      firstPair.aToB.dimensions.find((item) => item.dimension === "values")?.reasonCodes,
    );
    for (const code of ["CHILDREN_PLAN_ALIGNED", "VALUE_SHARED", "PRIVATE_CANARY"]) {
      const malformed = { ...source, matching: {
        ...source.matching,
        eligiblePairs: [{ ...firstPair, aToB: { ...firstPair.aToB,
          dimensions: firstPair.aToB.dimensions.map((item) => item.dimension === "values"
            ? { ...item, reasonCodes: [code] } : item),
        } }, ...source.matching.eligiblePairs.slice(1)],
      } };
      expect(() => unsafeProjection(malformed)).toThrow(OrganizerProjectionInputError);
    }
    const unknownDimension = { ...source, matching: {
      ...source.matching,
      eligiblePairs: [{ ...firstPair, aToB: { ...firstPair.aToB,
        dimensions: [...firstPair.aToB.dimensions, {
          dimension: "PRIVATE_CANARY", scoreBps: null, inputCoverageBps: 0, reasonCodes: [],
        }],
      } }, ...source.matching.eligiblePairs.slice(1)],
    } };
    expect(() => unsafeProjection(unknownDimension)).toThrow(OrganizerProjectionInputError);
  });

  it("accepts canonical exclusion and warning codes, but rejects their misuse", () => {
    const source = complete();
    const pair = source.matching.eligiblePairs[0];
    expect(pair.warnings.length).toBeGreaterThan(0);
    expect(projectOrganizerResult(source).pairs[0].warnings.map((item) => item.code))
      .toEqual(pair.warnings.map((item) => item.code));
    const invalidWarning = { ...source, matching: {
      ...source.matching,
      eligiblePairs: [{ ...pair, warnings: [{ code: "PRIVATE_CANARY", direction: "A_TO_B" as const }] },
        ...source.matching.eligiblePairs.slice(1)],
    } };
    expect(() => unsafeProjection(invalidWarning)).toThrow(OrganizerProjectionInputError);

    const excluded = event([record("w", "woman"), record("m", "man", {}, "withdrawn")]);
    expect(projectOrganizerResult(excluded).excludedPairs[0].exclusionReasons)
      .toEqual(excluded.matching.excludedPairs[0].exclusionReasons.map(({ code, direction }) =>
        ({ code, direction })));
    const exclusion = excluded.matching.excludedPairs[0];
    const invalidExclusion = { ...excluded, matching: {
      ...excluded.matching,
      excludedPairs: [{ ...exclusion, exclusionReasons: [
        { code: "PARTICIPANT_ELIGIBLE", direction: "A_TO_B" as const },
      ] }],
    } };
    expect(() => unsafeProjection(invalidExclusion)).toThrow(OrganizerProjectionInputError);
  });

  it("requires ranked candidates to reference their own canonical scored pair", () => {
    const source = complete();
    const subjectId = "w-1";
    const candidate = source.matching.rankings[subjectId].candidates[0];
    const pair = source.matching.eligiblePairs.find((item) => item.pairId === candidate.pairId);
    expect(pair?.scoringStatus).toBe("SCORED");
    expect(pair?.participantAId).toBe(subjectId);
    expect(pair?.participantBId).toBe(candidate.candidateParticipantId);
    expect(projectOrganizerResult(source).participants.find((item) => item.participantId === subjectId)
      ?.rankedCandidates[0].pairId).toBe(candidate.pairId);

    expect(() => unsafeProjection(replaceFirstCandidate(source, subjectId,
      { pairId: "pair-does-not-exist" }))).toThrow(OrganizerProjectionInputError);
    const wrongCandidateId = candidate.candidateParticipantId === "m-1" ? "m-2" : "m-1";
    expect(() => unsafeProjection(replaceFirstCandidate(source, subjectId,
      { candidateParticipantId: wrongCandidateId }))).toThrow(OrganizerProjectionInputError);
    expect(() => unsafeProjection(replaceFirstCandidate(source, subjectId,
      { candidateParticipantId: subjectId }))).toThrow(OrganizerProjectionInputError);

    const otherPair = source.matching.eligiblePairs.find((item) =>
      item.participantAId === "w-2" && item.participantBId === candidate.candidateParticipantId);
    expect(otherPair).toBeDefined();
    expect(() => unsafeProjection(replaceFirstCandidate(source, subjectId,
      { pairId: otherPair!.pairId }))).toThrow(OrganizerProjectionInputError);
  });

  it("rejects rankings that reference eligible-but-unscored or excluded pairs", () => {
    const noSignals = { relationshipIntention: null, relationshipValues: null,
      desiredPartnerQualities: null, selfDescribedQualities: null };
    const unscored = event([record("w", "woman", noSignals), record("m", "man", noSignals)]);
    expect(unscored.matching.eligiblePairs[0].scoringStatus).toBe("NOT_SCORED_INSUFFICIENT_DATA");
    const candidate: RankedCandidate = {
      rank: 1, pairId: unscored.matching.eligiblePairs[0].pairId, candidateParticipantId: "m",
      mutualScoreBps: 0, subjectToCandidateScoreBps: 0, candidateToSubjectScoreBps: 0,
      subjectCoverageBps: 0, candidateCoverageBps: 0, warnings: [],
    };
    const unscoredRanking = unscored.matching.rankings.w;
    const invalidUnscored = { ...unscored, matching: { ...unscored.matching,
      rankings: { ...unscored.matching.rankings,
        w: { ...unscoredRanking, totalEligibleCandidates: 1, candidates: [candidate] } },
    } };
    expect(() => unsafeProjection(invalidUnscored)).toThrow(OrganizerProjectionInputError);

    const excluded = event([record("w", "woman"), record("m", "man", {}, "withdrawn")]);
    const excludedRanking = excluded.matching.rankings.w;
    const invalidExcluded = { ...excluded, matching: { ...excluded.matching,
      rankings: { ...excluded.matching.rankings,
        w: { ...excludedRanking, totalEligibleCandidates: 1, candidates: [
          { ...candidate, pairId: excluded.matching.excludedPairs[0].pairId },
        ] } },
    } };
    expect(() => unsafeProjection(invalidExcluded)).toThrow(OrganizerProjectionInputError);
  });

  it.each([
    undefined, null, 7, "secret-canary", [], {},
    { matching: { metadata: { runId: "secret-canary" } } },
  ])("rejects malformed runtime roots with a fixed privacy-safe error", (value) => {
    expect(() => unsafeProjection(value)).toThrow(OrganizerProjectionInputError);
    try { unsafeProjection(value); } catch (error) {
      expect(String(error)).not.toContain("secret-canary");
    }
  });

  it("rejects malformed consumed fields and arbitrary diagnostic values without echoing them", () => {
    const source = complete();
    const mutations: unknown[] = [
      { ...source, scoredPairCount: "private-canary" },
      { ...source, matching: { ...source.matching, rankings: [] } },
      { ...source, matching: { ...source.matching, metadata: { ...source.matching.metadata, topN: "private-canary" } } },
      { ...source, intakeDiagnostics: [{ participantId: "w-1", stage: "intake", severity: "error",
        code: "private-canary", path: "questionnaire" }] },
      { ...source, matching: { ...source.matching, participantDiagnostics: [{ participantId: "w-1",
        severity: "warning", code: "BAD CODE private-canary", path: "answers.values" }] } },
      { ...source, matching: { ...source.matching, eligiblePairs: [{ ...source.matching.eligiblePairs[0],
        mutualScoreBps: Number.NaN }, ...source.matching.eligiblePairs.slice(1)] } },
    ];
    for (const mutation of mutations) {
      expect(() => unsafeProjection(mutation)).toThrow(OrganizerProjectionInputError);
      try { unsafeProjection(mutation); } catch (error) {
        expect(String(error)).not.toContain("private-canary");
      }
    }
  });

  it("does not execute or leak hostile getter errors", () => {
    const source = complete();
    const hostile = { ...source, get matching(): never { throw new Error("arbitrary-runtime-canary"); } };
    expect(() => unsafeProjection(hostile)).toThrow(OrganizerProjectionInputError);
    try { unsafeProjection(hostile); } catch (error) {
      expect(String(error)).not.toContain("arbitrary-runtime-canary");
    }
  });
});

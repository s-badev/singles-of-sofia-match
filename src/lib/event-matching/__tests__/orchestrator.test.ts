import { describe, expect, it } from "vitest";
import { MatchingInputError } from "../../matching";
import {
  normalizeRealQuestionnaire,
  type RawRealQuestionnaireResponse,
  type RealQuestionnaireNormalizationResult,
} from "../../questionnaire";
import { REAL_V1_SCORING_MATCHING_CONFIG } from "../../questionnaire-matching-adapter";
import {
  runRealV1EventMatching,
  type RealV1EventMatchingInput,
  type RealV1EventParticipantRecord,
} from "../index";

function questionnaire(gender: "woman" | "man", overrides: RawRealQuestionnaireResponse = {}) {
  return normalizeRealQuestionnaire({
    name: "Име-канарче",
    email: "private-canary@example.test",
    socialHandle: "@social-canary",
    gender: gender === "woman" ? "Жена | Women" : "Мъж | Men",
    age: 30,
    height: 170,
    threeWordDescription: "описание-канарче",
    profession: "професия-канарче",
    hobbies: "хоби-канарче пътувания",
    relationshipIntention: "Сериозна връзка | Serious relationship 💕",
    sharedInterestsImportance: 7,
    relationshipValues: ["Доверие | Trust"],
    desiredPartnerQualities: ["Интелигентност| Intelligent"],
    socialStyle: "Екстроверт | Extrovert",
    childrenPlan: "Някой ден, но не скоро | Someday, but not soon",
    affectionExpression: "С думи | With words",
    selfDescribedQualities: ["Интелигентен| Intelligent"],
    biggestRedFlag: "Не уважава мнението ми | Lack of respect",
    perfectDateNight: "Културно мероприятие | Cultural event",
    holidayPreference: "В планината | In the mountains / hiking",
    marriageView: "Отворен/а съм, ако се случи | Open to it, if it happens",
    ...overrides,
  });
}

function record(
  participantId: string,
  gender: "woman" | "man",
  options: Partial<RealV1EventParticipantRecord> = {},
): RealV1EventParticipantRecord {
  return {
    participantId,
    eventId: "synthetic-event",
    status: "eligible",
    questionnaire: questionnaire(gender),
    ...options,
  };
}

function event(participants: readonly RealV1EventParticipantRecord[]): RealV1EventMatchingInput {
  return {
    runId: "synthetic-run",
    eventId: "synthetic-event",
    eventDate: "2026-09-13",
    eventAgeEligibility: {
      woman: { minAge: 25, maxAge: 38 },
      man: { minAge: 25, maxAge: 38 },
    },
    eventPolicy: "woman-man",
    participants,
  };
}

describe("real-v1 event matching orchestration", () => {
  it("scores one mutual row per pair from Bulgarian input with the named configuration", () => {
    const result = runRealV1EventMatching(event([
      record("w-2", "woman"), record("m-2", "man"),
      record("w-1", "woman"), record("m-1", "man"),
    ]));
    expect(result.intakeStatus).toBe("complete");
    expect(result.submittedParticipantCount).toBe(4);
    expect(result.adaptedParticipantCount).toBe(4);
    expect(result.rejectedParticipantIds).toEqual([]);
    expect(result.intakeDiagnostics).toEqual([]);
    expect(result.scoredPairCount).toBe(4);
    expect(result.matching.eligiblePairs).toHaveLength(4);
    expect(new Set(result.matching.eligiblePairs.map((pair) => pair.pairId)).size).toBe(4);
    expect(result.matching.eligiblePairs[0].aToB.coverageBps).toBe(8_500);
    expect(result.matching.eligiblePairs[0].bToA.coverageBps).toBe(8_500);
    expect(result.matching.metadata.configId).toBe(REAL_V1_SCORING_MATCHING_CONFIG.configId);
    expect(result.matching.metadata.questionnaireVersion).toBe("real-v1");
    expect(result.matching.metadata.participantCount).toBe(4);
  });

  it("preserves __proto__ as an opaque participant ID with an enumerable engine ranking", () => {
    const result = runRealV1EventMatching(event([
      record("__proto__", "woman"), record("m", "man"),
    ]));
    expect(result.intakeStatus).toBe("complete");
    expect(result.rejectedParticipantIds).toEqual([]);
    expect(result.adaptedParticipantCount).toBe(2);
    expect(result.scoredPairCount).toBe(1);
    expect(result.matching.rankings["__proto__"].participantId).toBe("__proto__");
    expect(result.matching.rankings["__proto__"].candidates).toHaveLength(1);
    expect(Object.hasOwn(result.matching.rankings, "__proto__")).toBe(true);
    expect(Object.entries(result.matching.rankings).map(([id]) => id)).toContain("__proto__");
    expect(JSON.parse(JSON.stringify(result)).matching.rankings["__proto__"].participantId).toBe("__proto__");
  });

  it("is byte-equivalent when participant records are reordered", () => {
    const records = [record("w-2", "woman"), record("m-2", "man"), record("w-1", "woman"), record("m-1", "man")];
    const first = runRealV1EventMatching(event(records));
    const second = runRealV1EventMatching(event([...records].reverse()));
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first.matching.metadata.configHash).toBe(second.matching.metadata.configHash);
    expect(first.matching.metadata.inputHash).toBe(second.matching.metadata.inputHash);
  });

  it("keeps partial-intake diagnostics and rejected IDs deterministic across record order", () => {
    const records = [
      record("w", "woman", { questionnaire: questionnaire("woman", { sharedInterestsImportance: 0 }) }),
      record("reject-z", "man", { questionnaire: {} as RealQuestionnaireNormalizationResult }),
      record("m", "man"),
      record("reject-a", "woman", { status: "unknown" as "eligible" }),
    ];
    const first = runRealV1EventMatching(event(records));
    const second = runRealV1EventMatching(event([...records].reverse()));
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first.rejectedParticipantIds).toEqual(["reject-a", "reject-z"]);
    expect(first.intakeDiagnostics.map((item) => item.participantId)).toEqual(["reject-a", "reject-z", "w"]);
  });

  it("does not include rejected submissions in the engine input hash", () => {
    const adapted = [record("w", "woman"), record("m", "man")];
    const accepted = runRealV1EventMatching(event(adapted));
    const partial = runRealV1EventMatching(event([
      ...adapted, record("rejected", "woman", { questionnaire: {} as RealQuestionnaireNormalizationResult }),
    ]));
    expect(partial.matching.metadata.inputHash).toBe(accepted.matching.metadata.inputHash);
    expect(partial.matching.metadata.configHash).toBe(accepted.matching.metadata.configHash);
    expect(partial.matching.metadata.participantCount).toBe(2);
    expect(partial.submittedParticipantCount).toBe(3);
  });

  it("uses engine per-participant Top N and its default rather than global allocation", () => {
    const records = [record("w", "woman"), record("m-1", "man"), record("m-2", "man")];
    const one = runRealV1EventMatching({ ...event(records), topN: 1 });
    expect(one.matching.rankings.w.candidates).toHaveLength(1);
    expect(one.matching.rankings.w.requestedTopN).toBe(1);
    expect(one.matching.rankings["m-1"].candidates).toHaveLength(1);
    const defaulted = runRealV1EventMatching(event(records));
    expect(defaulted.matching.rankings.w.candidates).toHaveLength(2);
    expect(defaulted.matching.metadata.topN).toBe(5);
    expect(() => runRealV1EventMatching({ ...event(records), topN: 21 })).toThrow(MatchingInputError);
  });

  it.each([
    ["duplicate trimmed IDs", () => event([record(" w ", "woman"), record("w", "man")]), "DUPLICATE_PARTICIPANT_ID"],
    ["wrong event on a rejected record", () => event([record("w", "woman", { eventId: "other", questionnaire: {} as RealQuestionnaireNormalizationResult })]), "MULTIPLE_EVENT_IDS"],
    ["empty opaque ID", () => event([record(" ", "woman")]), "INVALID_PARTICIPANT_ID"],
    ["invalid policy", () => ({ ...event([]), eventPolicy: "other" as "woman-man" }), "INVALID_EVENT_POLICY"],
    ["missing records", () => ({ ...event([]), participants: null as unknown as RealV1EventParticipantRecord[] }), "INVALID_PARTICIPANTS"],
  ])("rejects the entire batch for %s", (_name, makeInput, code) => {
    expect(() => runRealV1EventMatching(makeInput())).toThrowError(MatchingInputError);
    try { runRealV1EventMatching(makeInput()); } catch (error) {
      expect((error as MatchingInputError).code).toBe(code);
    }
  });

  it("rejects malformed results, missing Q4/Q5, and invalid status per participant", () => {
    const missingGender = questionnaire("woman", { gender: null });
    const missingAge = questionnaire("man", { age: null });
    const result = runRealV1EventMatching(event([
      record("good", "woman"),
      record("bad-shape", "man", { questionnaire: { ...questionnaire("man"), normalized: null } as unknown as RealQuestionnaireNormalizationResult }),
      record("bad-gender", "woman", { questionnaire: missingGender }),
      record("bad-age", "man", { questionnaire: missingAge }),
      record("bad-status", "man", { status: "unknown" as "eligible" }),
    ]));
    expect(result.intakeStatus).toBe("partial");
    expect(result.adaptedParticipantCount).toBe(1);
    expect(result.rejectedParticipantIds).toEqual(["bad-age", "bad-gender", "bad-shape", "bad-status"]);
    expect(result.matching.metadata.participantCount).toBe(1);
    expect(result.intakeDiagnostics).toContainEqual({ participantId: "bad-shape", stage: "intake", severity: "error", code: "INVALID_QUESTIONNAIRE_RESULT", path: "questionnaire" });
    expect(result.intakeDiagnostics).toContainEqual({ participantId: "bad-age", stage: "adapter", severity: "error", code: "INVALID_STRUCTURAL_INPUT", path: "Q5.age" });
    expect(result.intakeDiagnostics).toContainEqual({ participantId: "bad-status", stage: "adapter", severity: "error", code: "INVALID_ADAPTER_CONTEXT", path: "context.status" });
  });

  it("rejects a well-shaped wrong-schema result without echoing its version", () => {
    const wrongSchema = {
      ...questionnaire("woman"),
      schemaVersion: "real-v0-private-canary",
    } as unknown as RealQuestionnaireNormalizationResult;
    const result = runRealV1EventMatching(event([
      record("w", "woman", { questionnaire: wrongSchema }),
      record("m", "man"),
    ]));
    expect(result.intakeStatus).toBe("partial");
    expect(result.rejectedParticipantIds).toEqual(["w"]);
    expect(result.adaptedParticipantCount).toBe(1);
    expect(result.matching.metadata.participantCount).toBe(1);
    expect(result.matching.rankings.m.candidates).toEqual([]);
    expect(result.intakeDiagnostics).toEqual([{
      participantId: "w", stage: "intake", severity: "error",
      code: "INVALID_QUESTIONNAIRE_RESULT", path: "questionnaire",
    }]);
    expect(JSON.stringify(result)).not.toContain("real-v0-private-canary");
  });

  it("does not turn questionnaire valid:false into automatic rejection", () => {
    const malformedOptional = questionnaire("woman", { perfectDateNight: "unapproved answer" });
    expect(malformedOptional.valid).toBe(false);
    const result = runRealV1EventMatching(event([
      record("w", "woman", { questionnaire: malformedOptional }), record("m", "man"),
    ]));
    expect(result.adaptedParticipantCount).toBe(2);
    expect(result.rejectedParticipantIds).toEqual([]);
    expect(result.intakeDiagnostics).toContainEqual({ participantId: "w", stage: "questionnaire", severity: "error", code: "UNKNOWN_OPTION", path: "perfectDateNight" });
    expect(result.matching.eligiblePairs).toHaveLength(1);
  });

  it("handles empty, single, one-sided, and all-rejected cohorts", () => {
    const empty = runRealV1EventMatching(event([]));
    expect(empty.intakeStatus).toBe("complete");
    expect(empty.matching.eligiblePairs).toEqual([]);
    expect(empty.matching.rankings).toEqual({});
    const single = runRealV1EventMatching(event([record("w", "woman")]));
    expect(single.matching.rankings.w.candidates).toEqual([]);
    const oneSided = runRealV1EventMatching(event([record("w", "woman"), record("w2", "woman")]));
    expect(oneSided.matching.eligiblePairs).toEqual([]);
    expect(oneSided.matching.rankings.w2.candidates).toEqual([]);
    const allRejected = runRealV1EventMatching(event([record("x", "woman", { questionnaire: {} as RealQuestionnaireNormalizationResult })]));
    expect(allRejected.intakeStatus).toBe("partial");
    expect(allRejected.adaptedParticipantCount).toBe(0);
    expect(allRejected.matching.metadata.participantCount).toBe(0);
  });

  it("preserves engine exclusions for valid withdrawn or ineligible records", () => {
    const result = runRealV1EventMatching(event([
      record("w", "woman", { status: "withdrawn" }),
      record("m", "man", { status: "ineligible" }),
    ]));
    expect(result.intakeStatus).toBe("complete");
    expect(result.rejectedParticipantIds).toEqual([]);
    expect(result.scoredPairCount).toBe(0);
    expect(result.matching.excludedPairs).toHaveLength(1);
    expect(result.matching.rankings.w.candidates).toEqual([]);
  });

  it("projects recognized diagnostics without details and rejects malformed diagnostic content", () => {
    const normal = questionnaire("woman", { sharedInterestsImportance: 0 });
    const malicious = {
      ...questionnaire("man"),
      diagnostics: [{ severity: "error", code: "UNKNOWN_OPTION", path: "email.private-canary", details: { value: "private-canary" } }],
    } as unknown as RealQuestionnaireNormalizationResult;
    const result = runRealV1EventMatching(event([
      record("w", "woman", { questionnaire: normal }),
      record("m", "man", { questionnaire: malicious }),
    ]));
    expect(result.intakeDiagnostics).toContainEqual({ participantId: "w", stage: "questionnaire", severity: "warning", code: "Q11_ZERO_RANGE_AMBIGUITY", path: "sharedInterestsImportance" });
    expect(result.rejectedParticipantIds).toEqual(["m"]);
    const serialized = JSON.stringify(result);
    for (const canary of ["Име-канарче", "private-canary", "@social-canary", "описание-канарче", "хоби-канарче", "професия-канарче"]) {
      expect(serialized).not.toContain(canary);
    }
  });

  it("does not propagate an unapproved synthetic Q18 red-flag canary into matching", () => {
    const canary = "q18-private-canary-never-output";
    const baseline = runRealV1EventMatching(event([
      record("w", "woman"), record("m", "man"),
    ]));
    const redFlagResult = questionnaire("woman", { biggestRedFlag: canary });
    expect(redFlagResult.valid).toBe(false);
    expect(redFlagResult.normalized.matchingSignals.redFlagPreference).toBeNull();
    const result = runRealV1EventMatching(event([
      record("w", "woman", { questionnaire: redFlagResult }), record("m", "man"),
    ]));
    expect(result.intakeStatus).toBe("complete");
    expect(result.rejectedParticipantIds).toEqual([]);
    expect(result.intakeDiagnostics).toContainEqual({
      participantId: "w", stage: "questionnaire", severity: "error",
      code: "UNKNOWN_OPTION", path: "biggestRedFlag",
    });
    expect(result.matching).toEqual(baseline.matching);
    expect(result.scoredPairCount).toBe(baseline.scoredPairCount);
    expect(JSON.stringify(result)).not.toContain(canary);
  });

  it("keeps malformed Q13 evidence out of full coverage while retaining Q17 shared evidence", () => {
    const woman = questionnaire("woman", { desiredPartnerQualities: ["Чуство за хумор | Has a sense of humor", "Интелигентност| Intelligent"] });
    const man = questionnaire("man", { selfDescribedQualities: ["Забавен| Fun", "Интелигентен| Intelligent"] });
    const result = runRealV1EventMatching(event([record("w", "woman", { questionnaire: woman }), record("m", "man", { questionnaire: man })]));
    const pair = result.matching.eligiblePairs[0];
    expect(pair.aToB.dimensions.find((d) => d.dimension === "desiredQualities")?.inputCoverageBps).toBe(0);
    expect(result.intakeDiagnostics).toContainEqual({ participantId: "w", stage: "adapter", severity: "warning", code: "PARTIAL_DESIRED_QUALITY_EVIDENCE_UNSUPPORTED", path: "Q13.desiredPartnerQualities" });
    expect(pair.bToA.dimensions.find((d) => d.dimension === "desiredQualities")?.inputCoverageBps).toBe(10_000);
  });
});

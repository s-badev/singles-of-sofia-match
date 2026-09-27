import { describe, expect, it } from "vitest";

import {
  normalizeRealQuestionnaire,
  type RawRealQuestionnaireResponse,
} from "../../questionnaire";
import { normalizeParticipants } from "../../matching/normalization";
import {
  DEFAULT_MATCHING_CONFIG,
  DEFAULT_NORMALIZATION_CONFIG,
  MatchingInputError,
  runPreEventMatching,
  type MatchingConfig,
  type NormalizationConfig,
  type RawParticipantInput,
} from "../../matching";
import {
  adaptRealQuestionnaireParticipant,
  REAL_V1_SAFE_MATCHING_CONFIG,
  REAL_V1_SAFE_NORMALIZATION_CONFIG,
  REAL_V1_SCORING_MATCHING_CONFIG,
  REAL_V1_SCORING_NORMALIZATION_CONFIG,
} from "../index";

const woman: RawRealQuestionnaireResponse = {
  name: "Синтетичен участник",
  email: "synthetic@example.test",
  socialHandle: "@synthetic-only",
  gender: "Жена | Women",
  age: 30,
  height: 170,
  threeWordDescription: "спокоен любопитен добър",
  profession: "синтетична професия",
  hobbies: "пътувания",
  relationshipIntention: "Сериозна връзка | Serious relationship 💕",
  sharedInterestsImportance: 0,
  relationshipValues: ["Доверие | Trust", "Подкрепа | Support", "Свобода | Independence"],
  desiredPartnerQualities: ["Амбиция | Ambition"],
  socialStyle: "Екстроверт | Extrovert",
  childrenPlan: "Искам деца в следващите 3 години | Within the next 3 years",
  affectionExpression: "С думи | With words",
  selfDescribedQualities: ["Амбициозен"],
  biggestRedFlag: "Не уважава мнението ми | Lack of respect",
  perfectDateNight: "Вечеря на ресторант | Dinner at a restaurant",
  holidayPreference: "На плажа | Relaxing on the beach",
  marriageView: "Вярвам в него и го искам | I believe in it and want it",
};

function adapt(source: RawRealQuestionnaireResponse, id: string, gender: "woman" | "man", allowInvalid = false) {
  const normalized = normalizeRealQuestionnaire(source);
  if (!allowInvalid) {
    expect(normalized.diagnostics.filter((item) => item.severity === "error")).toEqual([]);
  }
  return adaptRealQuestionnaireParticipant(normalized.normalized, {
    participantId: id,
    eventId: "synthetic-event",
    status: "eligible",
    policyAcceptedGenders: [gender === "woman" ? "man" : "woman"],
  }, { mode: "real-v1-scoring" });
}

function runInput(
  participants: readonly RawParticipantInput[],
  normalizationConfig: NormalizationConfig,
  matchingConfig: MatchingConfig,
) {
  return {
    runId: "synthetic-mode-pairing",
    eventId: "synthetic-event",
    eventDate: "2026-09-13",
    eventAgeEligibility: { woman: { minAge: 20, maxAge: 40 }, man: { minAge: 20, maxAge: 40 } },
    participants,
    normalizationConfig,
    matchingConfig,
  };
}

describe("opt-in approved real-v1 adapter", () => {
  it("maps canonical Bulgarian Q10/Q12/Family/Lifestyle without PII or routine warnings", () => {
    const result = adapt(woman, "synthetic-w", "woman");
    expect(result.diagnostics).toEqual([]);
    expect(result.participant?.answers).toMatchObject({
      relationshipIntent: { self: { state: "answered", value: "serious" }, preference: { state: "missing" } },
      values: { state: "answered", items: [
        { value: "independence", importance: 1 },
        { value: "support", importance: 1 },
        { value: "trust", importance: 1 },
      ] },
      familyPlan: { self: { state: "missing" }, preference: { state: "missing" } },
      familyFuture: {
        childrenPlan: { state: "answered", value: "within_3_years" },
        marriageView: { state: "answered", value: "want_marriage" },
      },
      lifestyle: {},
      lifestyleCategories: {
        socialStyle: { state: "answered", value: "extrovert" },
        dateStyle: { state: "answered", value: "restaurant_dinner" },
        holidayStyle: { state: "answered", value: "relaxing_on_beach" },
      },
      interests: { state: "missing" },
      communication: {},
    });
    expect(result.participant).not.toHaveProperty("facts");
    expect(result.participant).not.toHaveProperty("dealBreakers");
    const serialized = JSON.stringify(result);
    for (const rawText of [woman.name, woman.email, woman.socialHandle, woman.threeWordDescription, woman.hobbies] as string[]) {
      expect(serialized).not.toContain(rawText);
    }
    expect(serialized).not.toContain("with_words");
    expect(serialized).not.toContain("lack_of_respect");
  });

  it("preserves explicit missing answers and blocks over-limit Q12 without exclusion", () => {
    const absent = adapt({ ...woman, relationshipIntention: null, relationshipValues: [], socialStyle: null, childrenPlan: null, perfectDateNight: null, holidayPreference: null, marriageView: null }, "synthetic-w", "woman");
    expect(absent.participant?.answers.relationshipIntent?.self).toEqual({ state: "missing" });
    expect(absent.participant?.answers.values).toEqual({ state: "missing" });
    expect(absent.participant?.answers.familyFuture).toEqual({ childrenPlan: { state: "missing" }, marriageView: { state: "missing" } });
    expect(absent.participant?.answers.lifestyleCategories).toEqual({ socialStyle: { state: "missing" }, dateStyle: { state: "missing" }, holidayStyle: { state: "missing" } });
    const overLimit = adapt({ ...woman, relationshipValues: [
      "Доверие | Trust", "Подкрепа | Support", "Свобода | Independence", "Привличане | Attraction",
    ] }, "synthetic-w", "woman", true);
    expect(overLimit.participant?.answers.values).toEqual({ state: "missing" });
    expect(overLimit.diagnostics).toEqual([{ severity: "warning", code: "REAL_VALUES_SELECTION_LIMIT_EXCEEDED", path: "Q12.relationshipValues" }]);
    const duplicate = adapt({ ...woman, relationshipValues: [
      "Доверие | Trust", "Подкрепа | Support", "Свобода | Independence", "Доверие | Trust",
    ] }, "synthetic-w", "woman");
    expect(duplicate.participant?.answers.values).toEqual({ state: "answered", items: [
      { value: "independence", importance: 1 },
      { value: "support", importance: 1 },
      { value: "trust", importance: 1 },
    ] });
    expect(duplicate.diagnostics).toEqual([]);
  });

  it("passes Bulgarian normalization through adapter, engine normalization, and scorer at 85% coverage", () => {
    const a = adapt(woman, "synthetic-w", "woman").participant!;
    const b = adapt({ ...woman, gender: "Мъж | Men" }, "synthetic-m", "man").participant!;
    const normalized = normalizeParticipants([a, b], REAL_V1_SCORING_NORMALIZATION_CONFIG);
    expect(normalized.diagnostics).toEqual([]);
    expect(normalized.participants[0].answers.familyFuture).toBeDefined();
    expect(normalized.participants[0].answers.lifestyleCategories).toBeDefined();
    const input = {
      runId: "synthetic-approved-scoring",
      eventId: "synthetic-event",
      eventDate: "2026-09-13",
      eventAgeEligibility: { woman: { minAge: 20, maxAge: 40 }, man: { minAge: 20, maxAge: 40 } },
      participants: [a, b],
      normalizationConfig: REAL_V1_SCORING_NORMALIZATION_CONFIG,
      matchingConfig: REAL_V1_SCORING_MATCHING_CONFIG,
    };
    const first = runPreEventMatching(input);
    const second = runPreEventMatching(input);
    expect(first.eligiblePairs).toHaveLength(1);
    expect(first.eligiblePairs[0].aToB.coverageBps).toBe(8_500);
    expect(first.eligiblePairs[0].bToA.coverageBps).toBe(8_500);
    expect(first.eligiblePairs[0].mutualScoreBps).toBe(10_000);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(Object.isFrozen(REAL_V1_SCORING_MATCHING_CONFIG)).toBe(true);
    expect(Object.isFrozen(REAL_V1_SCORING_NORMALIZATION_CONFIG.catalog)).toBe(true);
    expect(REAL_V1_SAFE_MATCHING_CONFIG.configId).toBe("phase1-real-v1-safe-v1");
    expect(REAL_V1_SAFE_NORMALIZATION_CONFIG.version).toBe("1.1.0");
  });

  it("rejects scoring adapter input under the safe config before Q14/Q15 evidence is discarded", () => {
    const missingQ10Q12 = { ...woman, relationshipIntention: null, relationshipValues: null };
    const a = adapt(missingQ10Q12, "synthetic-w", "woman").participant!;
    const b = adapt({ ...missingQ10Q12, gender: "Мъж | Men" }, "synthetic-m", "man").participant!;
    expect(a.scoringMode).toBe("real-v1-scoring");
    expect(a.answers.relationshipIntent?.self).toEqual({ state: "missing" });
    expect(a.answers.values).toEqual({ state: "missing" });
    expect(a.answers.familyFuture?.childrenPlan).toEqual({ state: "answered", value: "within_3_years" });
    expect(a.answers.lifestyleCategories?.socialStyle).toEqual({ state: "answered", value: "extrovert" });

    let failure: unknown;
    try {
      runPreEventMatching(runInput([a, b], REAL_V1_SAFE_NORMALIZATION_CONFIG, REAL_V1_SAFE_MATCHING_CONFIG));
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(MatchingInputError);
    expect((failure as MatchingInputError).code).toBe("PARTICIPANT_SCORING_MODE_MISMATCH");
    expect((failure as MatchingInputError).details).toEqual({
      participantIndex: 0,
      participantMode: "real-v1-scoring",
      configMode: "legacy",
    });
    expect(JSON.stringify(failure)).not.toContain(woman.email);
    expect(JSON.stringify(failure)).not.toContain(woman.profession);
    expect(() => runPreEventMatching(runInput([a, b], DEFAULT_NORMALIZATION_CONFIG, DEFAULT_MATCHING_CONFIG)))
      .toThrowError(MatchingInputError);

    const normalized = normalizeParticipants([a, b], REAL_V1_SCORING_NORMALIZATION_CONFIG);
    expect(normalized.diagnostics).toEqual([]);
    expect(normalized.participants[0].answers.familyFuture?.childrenPlan).toEqual({ state: "answered", value: "within_3_years" });
    expect(normalized.participants[0].answers.lifestyleCategories?.socialStyle).toEqual({ state: "answered", value: "extrovert" });
    const result = runPreEventMatching(runInput([a, b], REAL_V1_SCORING_NORMALIZATION_CONFIG, REAL_V1_SCORING_MATCHING_CONFIG));
    expect(result.eligiblePairs).toHaveLength(1);
    expect(result.eligiblePairs[0].aToB.coverageBps).toBe(4_500);
    expect(result.eligiblePairs[0].aToB.dimensions.find((item) => item.dimension === "familyPlan")?.scoreBps).toBe(10_000);
    expect(result.eligiblePairs[0].aToB.dimensions.find((item) => item.dimension === "lifestyle")?.scoreBps).toBe(10_000);
  });

  it("keeps unmarked two-argument and explicit-safe outputs identical, and rejects them under scoring configs", () => {
    const questionnaire = normalizeRealQuestionnaire(woman).normalized;
    const context = {
      participantId: "synthetic-w",
      eventId: "synthetic-event",
      status: "eligible" as const,
      policyAcceptedGenders: ["man" as const],
    };
    const historical = adaptRealQuestionnaireParticipant(questionnaire, context);
    const explicitSafe = adaptRealQuestionnaireParticipant(questionnaire, context, { mode: "safe" });
    expect(historical).toEqual(explicitSafe);
    expect(historical.participant).not.toHaveProperty("scoringMode");
    const manQuestionnaire = normalizeRealQuestionnaire({ ...woman, gender: "Мъж | Men" }).normalized;
    const man = adaptRealQuestionnaireParticipant(manQuestionnaire, {
      ...context,
      participantId: "synthetic-m",
      policyAcceptedGenders: ["woman"],
    }).participant!;
    const participants = [historical.participant!, man];
    const normalized = normalizeParticipants(participants, REAL_V1_SAFE_NORMALIZATION_CONFIG);
    expect(normalized.diagnostics).toEqual([]);
    expect(normalized.participants[0].answers).not.toHaveProperty("familyFuture");
    expect(normalized.participants[0].answers).not.toHaveProperty("lifestyleCategories");
    const historicalRun = runPreEventMatching(runInput(participants, REAL_V1_SAFE_NORMALIZATION_CONFIG, REAL_V1_SAFE_MATCHING_CONFIG));
    const explicitRun = runPreEventMatching(runInput([explicitSafe.participant!, man], REAL_V1_SAFE_NORMALIZATION_CONFIG, REAL_V1_SAFE_MATCHING_CONFIG));
    expect(historicalRun.metadata.inputHash).toBe(explicitRun.metadata.inputHash);
    expect(historicalRun.metadata.configHash).toBe(explicitRun.metadata.configHash);
    let oppositeFailure: unknown;
    try {
      runPreEventMatching(runInput(participants, REAL_V1_SCORING_NORMALIZATION_CONFIG, REAL_V1_SCORING_MATCHING_CONFIG));
    } catch (error) {
      oppositeFailure = error;
    }
    expect(oppositeFailure).toBeInstanceOf(MatchingInputError);
    expect((oppositeFailure as MatchingInputError).code).toBe("PARTICIPANT_SCORING_MODE_MISMATCH");
  });
});

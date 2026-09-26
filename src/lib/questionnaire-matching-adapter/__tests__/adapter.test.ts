import { describe, expect, it } from "vitest";

import {
  normalizeRealQuestionnaire,
  REAL_QUESTIONNAIRE_SCHEMA_VERSION,
  type NormalizedRealQuestionnaire,
  type RawRealQuestionnaireResponse,
} from "../../questionnaire";
import {
  DEFAULT_MATCHING_CONFIG,
  DEFAULT_NORMALIZATION_CONFIG,
  runPreEventMatching,
  type Gender,
  type ParticipantStatus,
  type RawParticipantInput,
} from "../../matching";
import { normalizeParticipants } from "../../matching/normalization";
import { scoreDirection } from "../../matching/scoring";
import {
  adaptRealQuestionnaireParticipant,
  REAL_V1_SAFE_MATCHING_CONFIG,
  REAL_V1_SAFE_NORMALIZATION_CONFIG,
  REAL_V1_SHARED_QUALITIES,
  type RealQuestionnaireAdapterContext,
} from "../index";

function syntheticResponse(gender: Gender = "woman"): RawRealQuestionnaireResponse {
  return {
    name: "Синтетичен участник",
    email: "synthetic@example.test",
    socialHandle: "@synthetic-only",
    gender: gender === "woman" ? "Жена | Women" : "Мъж | Men",
    age: 30,
    height: 170,
    threeWordDescription: "спокоен любопитен добър",
    profession: "синтетична професия",
    hobbies: "пътувания",
    relationshipIntention: "Сериозна връзка | Serious relationship 💕",
    sharedInterestsImportance: 7,
    relationshipValues: ["Доверие | Trust"],
    desiredPartnerQualities: ["Интелигентност| Intelligent", "Амбиция | Ambition"],
    socialStyle: "Екстроверт | Extrovert",
    childrenPlan: "Някой ден, но не скоро | Someday, but not soon",
    affectionExpression: "С думи | With words",
    selfDescribedQualities: ["Интелигентен| Intelligent", "Забавен| Fun"],
    biggestRedFlag: "Не уважава мнението ми | Lack of respect",
    perfectDateNight: "Културно мероприятие | Cultural event",
    holidayPreference: "В планината | In the mountains / hiking",
    marriageView: "Отворен/а съм, ако се случи | Open to it, if it happens",
  };
}

function normalized(gender: Gender = "woman"): NormalizedRealQuestionnaire {
  const result = normalizeRealQuestionnaire(syntheticResponse(gender));
  expect(result.valid).toBe(true);
  return result.normalized;
}

function withSignals(
  overrides: Partial<NormalizedRealQuestionnaire["matchingSignals"]>,
  gender: Gender = "woman",
): NormalizedRealQuestionnaire {
  const base = normalized(gender);
  return {
    ...base,
    matchingSignals: { ...base.matchingSignals, ...overrides },
  };
}

function context(
  gender: Gender = "woman",
  overrides: Partial<RealQuestionnaireAdapterContext> = {},
): RealQuestionnaireAdapterContext {
  return {
    participantId: gender === "woman" ? "synthetic-w" : "synthetic-m",
    eventId: "synthetic-event",
    status: "eligible",
    policyAcceptedGenders: gender === "woman" ? ["man"] : ["woman"],
    ...overrides,
  };
}

function participant(
  questionnaire: NormalizedRealQuestionnaire = normalized(),
  caller: RealQuestionnaireAdapterContext = context(),
): RawParticipantInput {
  const result = adaptRealQuestionnaireParticipant(questionnaire, caller);
  expect(result.participant).not.toBeNull();
  return result.participant!;
}

function normalizedPair(
  woman: RawParticipantInput,
  man: RawParticipantInput,
) {
  const result = normalizeParticipants(
    [woman, man],
    REAL_V1_SAFE_NORMALIZATION_CONFIG,
  );
  expect(result.diagnostics).toEqual([]);
  expect(result.participants.every((item) => item.normalizationValid)).toBe(true);
  const subject = result.participants.find((item) => item.gender === "woman")!;
  const candidate = result.participants.find((item) => item.gender === "man")!;
  return {
    subject,
    candidate,
    score: scoreDirection(
      subject,
      candidate,
      REAL_V1_SAFE_MATCHING_CONFIG,
      REAL_V1_SAFE_NORMALIZATION_CONFIG,
    ),
  };
}

describe("real-v1 questionnaire matching adapter", () => {
  it("maps only caller-owned identity, event/status policy, Q4, Q5, and zero-weight Q8", () => {
    const source = normalized();
    const caller = context("woman", {
      participantId: "  opaque-001  ",
      eventId: "  synthetic-event  ",
      status: "withdrawn",
      policyAcceptedGenders: ["woman"],
    });
    const result = adaptRealQuestionnaireParticipant(source, caller);
    expect(result.diagnostics).toEqual([]);
    expect(result.participant).toMatchObject({
      participantId: "opaque-001",
      eventId: "synthetic-event",
      status: "withdrawn",
      gender: "woman",
      age: 30,
      acceptedGenders: ["woman"],
      questionnaireVersion: REAL_QUESTIONNAIRE_SCHEMA_VERSION,
      answers: {
        profession: { state: "answered", value: "синтетична професия" },
      },
    });
    expect(result.participant).not.toHaveProperty("facts");
    expect(result.participant).not.toHaveProperty("dealBreakers");
    const serialized = JSON.stringify(result);
    for (const excluded of [
      source.identity.name,
      source.identity.email,
      source.identity.socialHandle,
      source.profile.threeWordDescriptionRaw,
      source.profile.hobbiesRaw,
      String(source.profile.heightCm),
    ]) {
      expect(serialized).not.toContain(excluded);
    }
  });

  it("derives questionnaire version only from the canonical module export", () => {
    const caller = {
      ...context(),
      questionnaireVersion: "caller-must-not-control-this",
    };
    expect(participant(normalized(), caller).questionnaireVersion).toBe(
      REAL_QUESTIONNAIRE_SCHEMA_VERSION,
    );
  });

  it("emits the exact unavailable soft-answer shapes without routine warnings", () => {
    const result = adaptRealQuestionnaireParticipant(normalized(), context());
    expect(result.diagnostics).toEqual([]);
    expect(result.participant?.answers).toMatchObject({
      relationshipIntent: {
        self: { state: "missing" },
        preference: { state: "missing" },
      },
      familyPlan: {
        self: { state: "missing" },
        preference: { state: "missing" },
      },
      values: { state: "missing" },
      interests: { state: "missing" },
      lifestyle: {},
      communication: {},
    });
    expect(result.participant?.answers.lifestyle).toEqual({});
    expect(result.participant?.answers.communication).toEqual({});
    expect(JSON.stringify(result.participant)).not.toContain("no_preference");
    expect(JSON.stringify(result.participant)).not.toContain("not_applicable");
  });

  it("leaves every intentionally unscored valid answer without an adapter warning", () => {
    const baseline = normalized();
    const fields = [
      "relationshipIntention",
      "sharedInterestsImportance",
      "relationshipValues",
      "socialStyle",
      "childrenPlan",
      "affectionExpression",
      "redFlagPreference",
      "dateStyle",
      "holidayStyle",
      "marriageView",
    ] as const;
    for (const field of fields) {
      const modified = withSignals({ [field]: baseline.matchingSignals[field] });
      expect(adaptRealQuestionnaireParticipant(modified, context()).diagnostics).toEqual([]);
    }
    expect(adaptRealQuestionnaireParticipant(baseline, context()).diagnostics).toEqual([]);
  });

  it("keeps Q9 Bulgarian hobbies out of Interests and uses missing profession when absent", () => {
    const base = normalized();
    const source: NormalizedRealQuestionnaire = {
      ...base,
      profile: { ...base.profile, profession: null, hobbiesRaw: "пътувания" },
    };
    const output = participant(source);
    expect(output.answers.interests).toEqual({ state: "missing" });
    expect(output.answers.profession).toEqual({ state: "missing" });
    expect(JSON.stringify(output)).not.toContain("пътувания");
  });

  it("maps shared Q13 qualities with equal importance and code-unit sorting", () => {
    const output = participant(withSignals({
      desiredPartnerQualities: ["mysterious", "ambitious", "intelligent"],
    }));
    expect(output.answers.desiredQualities).toEqual({
      state: "answered",
      items: [
        { value: "ambitious", importance: 1 },
        { value: "intelligent", importance: 1 },
        { value: "mysterious", importance: 1 },
      ],
    });
    expect(REAL_V1_SHARED_QUALITIES).toEqual([
      "ambitious", "calm", "caring", "confident", "good_looking",
      "good_person", "intelligent", "mysterious",
    ]);
  });

  it.each([
    ["only humor", ["sense_of_humor"]],
    ["mixed humor and shared", ["intelligent", "sense_of_humor"]],
  ] as const)("makes the entire Q13 direction missing for %s", (_, values) => {
    const result = adaptRealQuestionnaireParticipant(
      withSignals({ desiredPartnerQualities: values }),
      context(),
    );
    expect(result.participant?.answers.desiredQualities).toEqual({ state: "missing" });
    expect(result.diagnostics).toEqual([{
      severity: "warning",
      code: "PARTIAL_DESIRED_QUALITY_EVIDENCE_UNSUPPORTED",
      path: "Q13.desiredPartnerQualities",
    }]);
  });

  it.each([null, []] as const)("keeps absent or empty Q13 as missing without warning", (values) => {
    const result = adaptRealQuestionnaireParticipant(
      withSignals({ desiredPartnerQualities: values }),
      context(),
    );
    expect(result.participant?.answers.desiredQualities).toEqual({ state: "missing" });
    expect(result.diagnostics).toEqual([]);
  });

  it("retains shared Q17 traits and drops distinct fun without warning", () => {
    const result = adaptRealQuestionnaireParticipant(
      withSignals({ selfDescribedQualities: ["intelligent", "fun", "ambitious"] }),
      context(),
    );
    expect(result.participant?.answers.selfQualities).toEqual({
      state: "answered",
      values: ["ambitious", "intelligent"],
    });
    expect(result.diagnostics).toEqual([]);
  });

  it("makes Q17-only-fun missing with one privacy-safe warning", () => {
    const result = adaptRealQuestionnaireParticipant(
      withSignals({ selfDescribedQualities: ["fun"] }),
      context(),
    );
    expect(result.participant?.answers.selfQualities).toEqual({ state: "missing" });
    expect(result.diagnostics).toEqual([{
      severity: "warning",
      code: "NO_REPRESENTABLE_SELF_QUALITIES",
      path: "Q17.selfDescribedQualities",
    }]);
    expect(JSON.stringify(result.diagnostics)).not.toContain("Забавен");
  });

  it.each([null, []] as const)("keeps absent or empty Q17 missing without warning", (values) => {
    const result = adaptRealQuestionnaireParticipant(
      withSignals({ selfDescribedQualities: values }),
      context(),
    );
    expect(result.participant?.answers.selfQualities).toEqual({ state: "missing" });
    expect(result.diagnostics).toEqual([]);
  });

  it("rejects unusable Q4 and Q5 without inventing structural defaults", () => {
    const base = normalized();
    const result = adaptRealQuestionnaireParticipant({
      ...base,
      profile: { ...base.profile, gender: null, age: null },
    }, context());
    expect(result.participant).toBeNull();
    expect(result.diagnostics).toEqual([
      { severity: "error", code: "INVALID_STRUCTURAL_INPUT", path: "Q4.gender" },
      { severity: "error", code: "INVALID_STRUCTURAL_INPUT", path: "Q5.age" },
    ]);
  });

  it("rejects invalid required caller context without copying questionnaire PII", () => {
    const result = adaptRealQuestionnaireParticipant(normalized(), {
      participantId: " ",
      eventId: "",
      status: "unknown" as ParticipantStatus,
      policyAcceptedGenders: [],
    });
    expect(result.participant).toBeNull();
    expect(result.diagnostics.map((item) => item.path)).toEqual([
      "context.eventId",
      "context.participantId",
      "context.policyAcceptedGenders",
      "context.status",
    ]);
    expect(JSON.stringify(result.diagnostics)).not.toContain("synthetic@example.test");
  });

  it("returns byte-equivalent output for repeated identical input", () => {
    const source = withSignals({ desiredPartnerQualities: ["sense_of_humor"] });
    expect(JSON.stringify(adaptRealQuestionnaireParticipant(source, context()))).toBe(
      JSON.stringify(adaptRealQuestionnaireParticipant(source, context())),
    );
  });
});

describe("safe real-v1 configuration and engine integration", () => {
  it("keeps a separate immutable configuration without changing existing defaults", () => {
    expect(REAL_V1_SAFE_MATCHING_CONFIG.configId).toBe("phase1-real-v1-safe-v1");
    expect(REAL_V1_SAFE_NORMALIZATION_CONFIG.questionnaireVersion).toBe(
      REAL_QUESTIONNAIRE_SCHEMA_VERSION,
    );
    expect(REAL_V1_SAFE_MATCHING_CONFIG.algorithmVersion).toBe(
      DEFAULT_MATCHING_CONFIG.algorithmVersion,
    );
    expect(REAL_V1_SAFE_NORMALIZATION_CONFIG.version).toBe(
      DEFAULT_NORMALIZATION_CONFIG.version,
    );
    expect(REAL_V1_SAFE_MATCHING_CONFIG.weights).toEqual(DEFAULT_MATCHING_CONFIG.weights);
    expect(REAL_V1_SAFE_MATCHING_CONFIG.lowCoverageThresholdBps).toBe(
      DEFAULT_MATCHING_CONFIG.lowCoverageThresholdBps,
    );
    expect(REAL_V1_SAFE_MATCHING_CONFIG.relationshipIntentMatrix).toEqual({});
    expect(REAL_V1_SAFE_MATCHING_CONFIG.familyPlanMatrix).toEqual({});
    for (const key of ["relationshipIntents", "familyPlans", "values", "interests"] as const) {
      expect(REAL_V1_SAFE_NORMALIZATION_CONFIG.catalog[key]).toEqual([]);
    }
    expect(REAL_V1_SAFE_NORMALIZATION_CONFIG.aliases).toEqual({});
    expect(REAL_V1_SAFE_NORMALIZATION_CONFIG.catalog.facts).toEqual({});
    expect(REAL_V1_SAFE_NORMALIZATION_CONFIG.catalog.lifestyleKeys).toEqual(
      DEFAULT_NORMALIZATION_CONFIG.catalog.lifestyleKeys,
    );
    expect(REAL_V1_SAFE_NORMALIZATION_CONFIG.catalog.communicationKeys).toEqual(
      DEFAULT_NORMALIZATION_CONFIG.catalog.communicationKeys,
    );
    expect(Object.isFrozen(REAL_V1_SAFE_MATCHING_CONFIG.weights)).toBe(true);
    expect(Object.isFrozen(REAL_V1_SAFE_NORMALIZATION_CONFIG.catalog.qualities)).toBe(true);
    expect(DEFAULT_MATCHING_CONFIG.configId).toBe("phase1-default-v1");
    expect(DEFAULT_NORMALIZATION_CONFIG.questionnaireVersion).toBe("synthetic-v2");
  });

  it("normalizes missing soft evidence without errors and gives it null scores and zero coverage", () => {
    const woman = participant(withSignals({
      desiredPartnerQualities: null,
      selfDescribedQualities: null,
    }));
    const man = participant(withSignals({
      desiredPartnerQualities: null,
      selfDescribedQualities: null,
    }, "man"), context("man"));
    const { subject, score } = normalizedPair(woman, man);
    expect(subject.answers.relationshipIntent).toEqual({
      self: { state: "missing" },
      preference: { state: "missing" },
    });
    expect(subject.answers.values).toEqual({ state: "missing", items: [] });
    expect(subject.answers.selfQualities).toEqual({ state: "missing", values: [] });
    expect(subject.answers.lifestyle).toEqual({});
    expect(subject.answers.communication).toEqual({});
    for (const dimension of score.dimensions) {
      expect(dimension.scoreBps).toBeNull();
      expect(dimension.inputCoverageBps).toBe(0);
      expect(dimension.effectiveWeightBps).toBe(0);
    }
    expect(score.scoreBps).toBeNull();
    expect(score.coverageBps).toBe(0);
  });

  it("scores fully shared Q13 but never inflated partial Q13 evidence", () => {
    const man = participant(withSignals({
      selfDescribedQualities: ["intelligent", "fun"],
    }, "man"), context("man"));
    const shared = participant(withSignals({ desiredPartnerQualities: ["intelligent"] }));
    const partial = participant(withSignals({
      desiredPartnerQualities: ["intelligent", "sense_of_humor"],
    }));
    const sharedScore = normalizedPair(shared, man).score;
    const partialScore = normalizedPair(partial, man).score;
    const desired = (score: typeof sharedScore) =>
      score.dimensions.find((item) => item.dimension === "desiredQualities")!;
    expect(desired(sharedScore)).toMatchObject({
      scoreBps: 10_000,
      inputCoverageBps: 10_000,
      effectiveWeightBps: 1_500,
    });
    expect(sharedScore.coverageBps).toBe(1_500);
    expect(desired(partialScore)).toMatchObject({
      scoreBps: null,
      inputCoverageBps: 0,
      effectiveWeightBps: 0,
    });
    expect(partialScore.scoreBps).toBeNull();
  });

  it("treats candidate-side fun as extra but only-fun as unavailable", () => {
    const woman = participant(withSignals({ desiredPartnerQualities: ["intelligent"] }));
    const manWithShared = participant(withSignals({
      selfDescribedQualities: ["intelligent", "fun"],
    }, "man"), context("man"));
    const manOnlyFun = participant(withSignals({
      selfDescribedQualities: ["fun"],
    }, "man"), context("man"));
    const dimension = (man: RawParticipantInput) => normalizedPair(woman, man).score
      .dimensions.find((item) => item.dimension === "desiredQualities")!;
    expect(dimension(manWithShared).scoreBps).toBe(10_000);
    expect(dimension(manOnlyFun)).toMatchObject({
      scoreBps: null,
      inputCoverageBps: 0,
    });
  });

  it("keeps profession zero-weight and age out of compatibility", () => {
    const woman = participant(normalized());
    const man = participant(normalized("man"), context("man"));
    const first = normalizedPair(woman, man).score;
    const changed: RawParticipantInput = {
      ...woman,
      age: 40,
      answers: {
        ...woman.answers,
        profession: { state: "answered", value: "друга синтетична професия" },
      },
    };
    const second = normalizedPair(changed, man).score;
    expect(second).toEqual(first);
    expect(first.dimensions.find((item) => item.dimension === "profession")).toMatchObject({
      scoreBps: null,
      weightBps: 0,
      effectiveWeightBps: 0,
      inputCoverageBps: 0,
    });
  });

  it("runs a synthetic Bulgarian questionnaire pair through the existing engine deterministically", () => {
    const woman = participant(normalized());
    const man = participant(normalized("man"), context("man"));
    const input = {
      runId: "synthetic-run",
      eventId: "synthetic-event",
      eventDate: "2026-09-13",
      eventAgeEligibility: {
        woman: { minAge: 20, maxAge: 50 },
        man: { minAge: 20, maxAge: 50 },
      },
      participants: [woman, man],
      normalizationConfig: REAL_V1_SAFE_NORMALIZATION_CONFIG,
      matchingConfig: REAL_V1_SAFE_MATCHING_CONFIG,
    };
    const first = runPreEventMatching(input);
    const second = runPreEventMatching(input);
    expect(first.participantDiagnostics).toEqual([]);
    expect(first.excludedPairs).toHaveLength(0);
    expect(first.eligiblePairs).toHaveLength(1);
    expect(first.eligiblePairs[0].aToB.coverageBps).toBe(1_500);
    expect(first.eligiblePairs[0].bToA.coverageBps).toBe(1_500);
    expect(first.metadata.configHash).toBe(second.metadata.configHash);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });
});

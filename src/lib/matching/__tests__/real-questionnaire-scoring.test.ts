import { describe, expect, it } from "vitest";

import {
  DEFAULT_MATCHING_CONFIG,
  DEFAULT_NORMALIZATION_CONFIG,
  MatchingInputError,
  runPreEventMatching,
  type RawParticipantInput,
  type RawQuestionnaireAnswers,
} from "../index";
import { normalizeParticipants } from "../normalization";
import { scoreDirection } from "../scoring";
import {
  REAL_V1_SCORING_MATCHING_CONFIG as matching,
  REAL_V1_SCORING_NORMALIZATION_CONFIG as normalization,
} from "../../questionnaire-matching-adapter";

const missing = { state: "missing" } as const;

function participant(
  id: string,
  gender: "woman" | "man",
  answers: Partial<RawQuestionnaireAnswers> = {},
): RawParticipantInput {
  return {
    participantId: id,
    eventId: "synthetic-event",
    questionnaireVersion: "real-v1",
    scoringMode: matching.scoringMode,
    gender,
    age: 30,
    status: "eligible",
    acceptedGenders: [gender === "woman" ? "man" : "woman"],
    answers: {
      relationshipIntent: { self: missing, preference: missing },
      familyPlan: { self: missing, preference: missing },
      familyFuture: { childrenPlan: missing, marriageView: missing },
      values: missing,
      desiredQualities: missing,
      selfQualities: missing,
      lifestyle: {},
      lifestyleCategories: {
        socialStyle: missing,
        dateStyle: missing,
        holidayStyle: missing,
      },
      interests: missing,
      communication: {},
      profession: missing,
      ...answers,
    },
  };
}

function score(
  womanAnswers: Partial<RawQuestionnaireAnswers>,
  manAnswers: Partial<RawQuestionnaireAnswers>,
) {
  const normalized = normalizeParticipants(
    [participant("synthetic-w", "woman", womanAnswers), participant("synthetic-m", "man", manAnswers)],
    normalization,
  );
  expect(normalized.diagnostics).toEqual([]);
  const woman = normalized.participants.find((item) => item.gender === "woman")!;
  const man = normalized.participants.find((item) => item.gender === "man")!;
  return {
    forward: scoreDirection(woman, man, matching, normalization),
    reverse: scoreDirection(man, woman, matching, normalization),
  };
}

function dimension(result: ReturnType<typeof score>["forward"], key: string) {
  return result.dimensions.find((item) => item.dimension === key)!;
}

const self = (value: string) => ({ state: "answered" as const, value });
const relationship = (value: string) => ({ self: self(value), preference: missing });
const values = (...tokens: string[]) => ({
  state: "answered" as const,
  items: tokens.map((value) => ({ value, importance: 1 })),
});
const family = (childrenPlan?: string, marriageView?: string) => ({
  childrenPlan: childrenPlan ? self(childrenPlan) : missing,
  marriageView: marriageView ? self(marriageView) : missing,
});
const lifestyle = (socialStyle?: string, dateStyle?: string, holidayStyle?: string) => ({
  socialStyle: socialStyle ? self(socialStyle) : missing,
  dateStyle: dateStyle ? self(dateStyle) : missing,
  holidayStyle: holidayStyle ? self(holidayStyle) : missing,
});

describe("approved real-v1 scoring", () => {
  it("pins every Q10 matrix cell, symmetry, and answered uncertainty", () => {
    const tokens = ["serious", "casual_flirt", "not_sure"];
    const matrix = [[10_000, 0, 5_000], [0, 10_000, 5_000], [5_000, 5_000, 6_000]];
    for (const [i, left] of tokens.entries()) {
      for (const [j, right] of tokens.entries()) {
        const result = score({ relationshipIntent: relationship(left) }, { relationshipIntent: relationship(right) });
        expect(dimension(result.forward, "relationshipIntent").scoreBps).toBe(matrix[i][j]);
        expect(dimension(result.reverse, "relationshipIntent").scoreBps).toBe(matrix[j][i]);
        expect(dimension(result.forward, "relationshipIntent").inputCoverageBps).toBe(10_000);
      }
    }
    const conflict = score({ relationshipIntent: relationship("serious") }, { relationshipIntent: relationship("casual_flirt") });
    expect(dimension(conflict.forward, "relationshipIntent").reasonCodes).toEqual(["RELATIONSHIP_INTENT_CONFLICT"]);
    expect(dimension(score({ relationshipIntent: relationship("not_sure") }, { relationshipIntent: relationship("not_sure") }).forward, "relationshipIntent").reasonCodes).toEqual(["RELATIONSHIP_INTENT_UNCERTAIN"]);
  });

  it("pins symmetric Dice, exact rounding, and missing versus known zero", () => {
    const cases = [
      { left: ["trust", "support", "independence"], right: ["trust", "support", "independence"], expected: 10_000 },
      { left: ["trust", "support", "independence"], right: ["trust", "support", "attraction"], expected: 6_667 },
      { left: ["trust", "support", "independence"], right: ["trust", "attraction", "fun_together"], expected: 3_333 },
      { left: ["trust"], right: ["support"], expected: 0 },
      { left: ["trust"], right: ["trust", "support", "independence"], expected: 5_000 },
      { left: ["trust", "support"], right: ["trust", "support", "independence"], expected: 8_000 },
    ];
    for (const item of cases) {
      const result = score({ values: values(...item.left) }, { values: values(...item.right) });
      expect(dimension(result.forward, "values").scoreBps).toBe(item.expected);
      expect(dimension(result.reverse, "values").scoreBps).toBe(item.expected);
      expect(dimension(result.forward, "values").inputCoverageBps).toBe(10_000);
    }
    const absent = score({ values: missing }, { values: values("trust") });
    expect(dimension(absent.forward, "values")).toMatchObject({ scoreBps: null, inputCoverageBps: 0 });
    expect(dimension(score({ values: values("trust") }, { values: values("support") }).forward, "values").reasonCodes).toEqual(["VALUES_NONE_SHARED"]);
  });

  it("pins every Q14, Q15, and Q21 matrix cell", () => {
    const specs = [
      { dimension: "lifestyle", field: "socialStyle", tokens: ["extrovert", "middle", "introvert"], matrix: [[10_000, 8_000, 6_500], [8_000, 10_000, 8_000], [6_500, 8_000, 10_000]] },
      { dimension: "familyPlan", field: "childrenPlan", tokens: ["within_3_years", "someday_not_soon", "not_sure", "do_not_want"], matrix: [[10_000, 4_500, 3_500, 0], [4_500, 10_000, 6_500, 1_000], [3_500, 6_500, 7_000, 4_000], [0, 1_000, 4_000, 10_000]] },
      { dimension: "familyPlan", field: "marriageView", tokens: ["want_marriage", "open_to_marriage", "marriage_not_necessary"], matrix: [[10_000, 9_000, 6_000], [9_000, 10_000, 8_000], [6_000, 8_000, 10_000]] },
    ] as const;
    for (const spec of specs) {
      for (const [i, left] of spec.tokens.entries()) {
        for (const [j, right] of spec.tokens.entries()) {
          const a = spec.dimension === "lifestyle"
            ? { lifestyleCategories: lifestyle(left) }
            : { familyFuture: family(spec.field === "childrenPlan" ? left : undefined, spec.field === "marriageView" ? left : undefined) };
          const b = spec.dimension === "lifestyle"
            ? { lifestyleCategories: lifestyle(right) }
            : { familyFuture: family(spec.field === "childrenPlan" ? right : undefined, spec.field === "marriageView" ? right : undefined) };
          const result = score(a, b);
          expect(dimension(result.forward, spec.dimension).scoreBps).toBe(spec.matrix[i][j]);
          expect(dimension(result.reverse, spec.dimension).scoreBps).toBe(spec.matrix[j][i]);
        }
      }
    }
  });

  it("scores Q19 and Q20 exact sameness versus every different answer", () => {
    const groups = [
      { field: "dateStyle", tokens: ["cozy_dinner_tv_conversation", "restaurant_dinner", "club_together", "cultural_event"] },
      { field: "holidayStyle", tokens: ["relaxing_on_beach", "mountains_hiking", "exploring_cities", "home_with_family_friends"] },
    ] as const;
    for (const group of groups) {
      for (const left of group.tokens) {
        for (const right of group.tokens) {
          const a = { lifestyleCategories: lifestyle(undefined, group.field === "dateStyle" ? left : undefined, group.field === "holidayStyle" ? left : undefined) };
          const b = { lifestyleCategories: lifestyle(undefined, group.field === "dateStyle" ? right : undefined, group.field === "holidayStyle" ? right : undefined) };
          expect(dimension(score(a, b).forward, "lifestyle").scoreBps).toBe(left === right ? 10_000 : 6_500);
        }
      }
    }
  });

  it("uses exact Lifestyle partial coverage and available-only weighted score", () => {
    const left = lifestyle("extrovert", "restaurant_dinner", "relaxing_on_beach");
    const right = lifestyle("introvert", "restaurant_dinner", "mountains_hiking");
    const expected = [0, 4_000, 3_000, 7_000, 3_000, 7_000, 6_000, 10_000];
    for (let mask = 0; mask < 8; mask++) {
      const present = (key: keyof typeof left, bit: number) => mask & bit ? right[key] : missing;
      const candidate = {
        socialStyle: present("socialStyle", 1),
        dateStyle: present("dateStyle", 2),
        holidayStyle: present("holidayStyle", 4),
      };
      const breakdown = dimension(score({ lifestyleCategories: left }, { lifestyleCategories: candidate }).forward, "lifestyle");
      expect(breakdown.inputCoverageBps).toBe(expected[mask]);
      if (mask === 0) expect(breakdown.scoreBps).toBeNull();
    }
    const partial = dimension(score(
      { lifestyleCategories: left },
      { lifestyleCategories: { ...right, holidayStyle: missing } },
    ).forward, "lifestyle");
    expect(partial).toMatchObject({ scoreBps: 8_000, inputCoverageBps: 7_000, effectiveWeightBps: 700 });
    expect(dimension(score(
      { lifestyleCategories: left },
      { lifestyleCategories: right },
    ).forward, "lifestyle").reasonCodes).toEqual([
      "SOCIAL_STYLE_DIFFERENT",
      "DATE_STYLE_SAME",
      "HOLIDAY_STYLE_DIFFERENT",
    ]);
  });

  it("uses 70/30 Family coverage and never converts missing into disagreement", () => {
    const both = dimension(score(
      { familyFuture: family("within_3_years", "want_marriage") },
      { familyFuture: family("do_not_want", "marriage_not_necessary") },
    ).forward, "familyPlan");
    expect(both).toMatchObject({ scoreBps: 1_800, inputCoverageBps: 10_000 });
    expect(both.reasonCodes).toEqual(["CHILDREN_PLAN_MAJOR_DIFFERENCE", "MARRIAGE_VIEW_DIFFERENT"]);
    const childOnly = dimension(score(
      { familyFuture: family("within_3_years") },
      { familyFuture: family("do_not_want") },
    ).forward, "familyPlan");
    expect(childOnly).toMatchObject({ scoreBps: 0, inputCoverageBps: 7_000 });
    expect(dimension(score({ familyFuture: family(undefined, "want_marriage") }, { familyFuture: family(undefined, "open_to_marriage") }).forward, "familyPlan")).toMatchObject({ scoreBps: 9_000, inputCoverageBps: 3_000 });
    expect(dimension(score({}, {}).forward, "familyPlan")).toMatchObject({ scoreBps: null, inputCoverageBps: 0 });
  });

  it("caps fully answered real-v1 directional coverage at 85% without scoring Q9/Q16", () => {
    const answers = {
      relationshipIntent: relationship("serious"),
      values: values("trust", "support"),
      familyFuture: family("within_3_years", "want_marriage"),
      lifestyleCategories: lifestyle("middle", "restaurant_dinner", "relaxing_on_beach"),
      desiredQualities: values("ambitious"),
      selfQualities: { state: "answered" as const, values: ["ambitious"] },
    };
    const result = score(answers, answers);
    expect(result.forward.coverageBps).toBe(8_500);
    expect(result.reverse.coverageBps).toBe(8_500);
    for (const key of ["interests", "communication"]) {
      expect(dimension(result.forward, key)).toMatchObject({ scoreBps: null, inputCoverageBps: 0, applicable: true });
    }
    expect(result.forward.dimensions.reduce((sum, item) => sum + (item.contributionBps ?? 0), 0)).toBe(result.forward.scoreBps);
  });

  it("keeps known zero disagreements soft in the full runner and stamps new versions", () => {
    const input = {
      runId: "synthetic-real-scoring-run",
      eventId: "synthetic-event",
      eventDate: "2026-09-13",
      eventAgeEligibility: { woman: { minAge: 20, maxAge: 40 }, man: { minAge: 20, maxAge: 40 } },
      participants: [
        participant("synthetic-w", "woman", { relationshipIntent: relationship("serious"), familyFuture: family("within_3_years", "want_marriage") }),
        participant("synthetic-m", "man", { relationshipIntent: relationship("casual_flirt"), familyFuture: family("do_not_want", "marriage_not_necessary") }),
      ],
      normalizationConfig: normalization,
      matchingConfig: matching,
    };
    const first = runPreEventMatching(input);
    const second = runPreEventMatching(input);
    expect(first.excludedPairs).toHaveLength(0);
    expect(first.eligiblePairs).toHaveLength(1);
    expect(first.eligiblePairs[0].scoringStatus).toBe("SCORED");
    expect(first.metadata).toMatchObject({ algorithmVersion: "1.2.0", normalizationVersion: "1.2.0", questionnaireVersion: "real-v1", configId: "phase1-real-v1-scoring-v1" });
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first.metadata.configHash).not.toBe("");
    expect(DEFAULT_MATCHING_CONFIG.algorithmVersion).toBe("1.1.0");
    expect(DEFAULT_NORMALIZATION_CONFIG.version).toBe("1.1.0");
  });

  it("does not echo a malformed runtime scoring mode in mismatch errors", () => {
    const canary = "private-canary@example.invalid";
    const malformed = {
      ...participant("synthetic-w", "woman"),
      scoringMode: canary,
    } as unknown as RawParticipantInput;
    const input = {
      runId: "synthetic-invalid-mode",
      eventId: "synthetic-event",
      eventDate: "2026-09-13",
      eventAgeEligibility: { woman: { minAge: 20, maxAge: 40 }, man: { minAge: 20, maxAge: 40 } },
      participants: [malformed],
      normalizationConfig: DEFAULT_NORMALIZATION_CONFIG,
      matchingConfig: DEFAULT_MATCHING_CONFIG,
    };
    const capture = (): MatchingInputError => {
      try {
        runPreEventMatching(input);
      } catch (error) {
        expect(error).toBeInstanceOf(MatchingInputError);
        return error as MatchingInputError;
      }
      throw new Error("Expected a scoring-mode mismatch");
    };
    const first = capture();
    const second = capture();
    expect(first.code).toBe("PARTICIPANT_SCORING_MODE_MISMATCH");
    expect(first.details).toEqual({
      participantIndex: 0,
      participantMode: "invalid",
      configMode: "legacy",
    });
    expect(first.message).not.toContain(canary);
    expect(JSON.stringify(Object.entries(first))).not.toContain(canary);
    expect(JSON.stringify(first)).not.toContain(canary);
    expect(String(first)).not.toContain(canary);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it("rejects mismatched modes and malformed approved subweights", () => {
    const base = {
      runId: "synthetic-run",
      eventId: "synthetic-event",
      eventDate: "2026-09-13",
      eventAgeEligibility: { woman: { minAge: 20, maxAge: 40 }, man: { minAge: 20, maxAge: 40 } },
      participants: [] as RawParticipantInput[],
    };
    expect(() => runPreEventMatching({ ...base, normalizationConfig: normalization, matchingConfig: DEFAULT_MATCHING_CONFIG })).toThrow();
    expect(() => runPreEventMatching({ ...base, normalizationConfig: DEFAULT_NORMALIZATION_CONFIG, matchingConfig: matching })).toThrow();
    expect(() => runPreEventMatching({
      ...base,
      normalizationConfig: {
        ...normalization,
        catalog: {
          ...normalization.catalog,
          familyFutureCategories: {
            ...normalization.catalog.familyFutureCategories!,
            childrenPlan: [],
          },
        },
      },
      matchingConfig: matching,
    })).toThrow();
    expect(() => runPreEventMatching({
      ...base,
      normalizationConfig: normalization,
      matchingConfig: {
        ...matching,
        relationshipIntentMatrix: {
          ...matching.relationshipIntentMatrix,
          unsupported: { unsupported: 10_000 },
        },
      },
    })).toThrow();
    expect(() => runPreEventMatching({
      ...base,
      normalizationConfig: normalization,
      matchingConfig: {
        ...matching,
        relationshipIntentMatrix: {
          ...matching.relationshipIntentMatrix,
          serious: { serious: 10_000 },
        },
      },
    })).toThrow();
    expect(() => runPreEventMatching({
      ...base,
      normalizationConfig: normalization,
      matchingConfig: {
        ...matching,
        relationshipIntentMatrix: {
          ...matching.relationshipIntentMatrix,
          serious: { ...matching.relationshipIntentMatrix.serious, not_sure: 5_001 },
        },
      },
    })).toThrow();
    expect(() => runPreEventMatching({
      ...base,
      normalizationConfig: normalization,
      matchingConfig: {
        ...matching,
        realV1Scoring: {
          ...matching.realV1Scoring!,
          familyFuture: {
            ...matching.realV1Scoring!.familyFuture,
            subweightsBps: { childrenPlan: 6_000, marriageView: 4_000 },
          },
        },
      },
    })).toThrow();
  });
});

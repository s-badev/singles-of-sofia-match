import { describe, expect, it } from "vitest";

import {
  AFFECTION_EXPRESSION_LABELS,
  CHILDREN_PLAN_LABELS,
  DATE_STYLE_LABELS,
  DESIRED_PARTNER_QUALITY_LABELS,
  GENDER_LABELS,
  HOLIDAY_STYLE_LABELS,
  MARRIAGE_VIEW_LABELS,
  REAL_QUESTIONNAIRE_SCHEMA_VERSION,
  RED_FLAG_LABELS,
  RELATIONSHIP_INTENTION_LABELS,
  RELATIONSHIP_VALUE_LABELS,
  SELF_DESCRIBED_QUALITY_LABELS,
  SOCIAL_STYLE_LABELS,
  normalizeRealQuestionnaire,
  type RawRealQuestionnaireResponse,
  type RealQuestionnaireNormalizationResult,
} from "../index";

function requiredResponse(
  overrides: Partial<RawRealQuestionnaireResponse> = {},
): RawRealQuestionnaireResponse {
  return {
    name: "Synthetic Person",
    email: "synthetic.person@example.test",
    socialHandle: "@synthetic-person",
    gender: "Woman",
    age: 30,
    height: 170,
    ...overrides,
  };
}

function completeResponse(): RawRealQuestionnaireResponse {
  return requiredResponse({
    name: "  Synthetic Person  ",
    email: "  synthetic.person@example.test  ",
    socialHandle: "  @synthetic-person  ",
    age: "30",
    height: "170",
    threeWordDescription: "  thoughtful curious calm  ",
    profession: "  synthetic profession  ",
    hobbies: "  hiking and reading  ",
    relationshipIntention: "Serious relationship",
    sharedInterestsImportance: "7",
    relationshipValues: ["Trust", "Good communication"],
    desiredPartnerQualities: [
      "Mysterious",
      "Confidence",
      "Good looking",
    ],
    socialStyle: "Something in the middle",
    childrenPlan: "Someday, but not soon",
    affectionExpression: "Quality time",
    selfDescribedQualities: ["Intelligent", "Fun", "Good person"],
    biggestRedFlag: "Lack of respect",
    perfectDateNight: "Cultural event",
    holidayPreference: "Mountains / hiking",
    marriageView: "Open to it if it happens",
  });
}

function diagnosticCodes(result: RealQuestionnaireNormalizationResult) {
  return result.diagnostics.map(({ code }) => code);
}

const categoricalCases = [
  {
    rawField: "gender",
    labels: GENDER_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.profile.gender,
  },
  {
    rawField: "relationshipIntention",
    labels: RELATIONSHIP_INTENTION_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.relationshipIntention,
  },
  {
    rawField: "socialStyle",
    labels: SOCIAL_STYLE_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.socialStyle,
  },
  {
    rawField: "childrenPlan",
    labels: CHILDREN_PLAN_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.childrenPlan,
  },
  {
    rawField: "affectionExpression",
    labels: AFFECTION_EXPRESSION_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.affectionExpression,
  },
  {
    rawField: "biggestRedFlag",
    labels: RED_FLAG_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.redFlagPreference,
  },
  {
    rawField: "perfectDateNight",
    labels: DATE_STYLE_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.dateStyle,
  },
  {
    rawField: "holidayPreference",
    labels: HOLIDAY_STYLE_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.holidayStyle,
  },
  {
    rawField: "marriageView",
    labels: MARRIAGE_VIEW_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.marriageView,
  },
] as const;

const everyCategoricalLabel = categoricalCases.flatMap(
  ({ rawField, labels, read }) =>
    Object.entries(labels).map(([label, token]) => ({
      label,
      rawField,
      read,
      token,
    })),
);

const everyMultiSelectLabel = [
  {
    rawField: "relationshipValues",
    labels: RELATIONSHIP_VALUE_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.relationshipValues,
  },
  {
    rawField: "desiredPartnerQualities",
    labels: DESIRED_PARTNER_QUALITY_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.desiredPartnerQualities,
  },
  {
    rawField: "selfDescribedQualities",
    labels: SELF_DESCRIBED_QUALITY_LABELS,
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.selfDescribedQualities,
  },
] as const;

const everyMultiSelectOption = everyMultiSelectLabel.flatMap(
  ({ rawField, labels, read }) =>
    Object.entries(labels).map(([label, token]) => ({
      label,
      rawField,
      read,
      token,
    })),
);

const numericFieldCases = [
  {
    name: "age",
    rawField: "age",
    path: "age",
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.profile.age,
  },
  {
    name: "height",
    rawField: "height",
    path: "height",
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.profile.heightCm,
  },
  {
    name: "Q11",
    rawField: "sharedInterestsImportance",
    path: "sharedInterestsImportance",
    read: (result: RealQuestionnaireNormalizationResult) =>
      result.normalized.matchingSignals.sharedInterestsImportance,
  },
] as const;

describe("real questionnaire normalization", () => {
  it("normalizes a complete synthetic response with all 21 fields", () => {
    const result = normalizeRealQuestionnaire(completeResponse());

    expect(result).toEqual({
      schemaVersion: "real-v1",
      valid: true,
      diagnostics: [],
      normalized: {
        identity: {
          name: "Synthetic Person",
          email: "synthetic.person@example.test",
          socialHandle: "@synthetic-person",
        },
        profile: {
          gender: "woman",
          age: 30,
          heightCm: 170,
          threeWordDescriptionRaw: "thoughtful curious calm",
          profession: "synthetic profession",
          hobbiesRaw: "hiking and reading",
        },
        matchingSignals: {
          relationshipIntention: "serious",
          sharedInterestsImportance: 7,
          relationshipValues: ["good_communication", "trust"],
          desiredPartnerQualities: [
            "confident",
            "good_looking",
            "mysterious",
          ],
          socialStyle: "middle",
          childrenPlan: "someday_not_soon",
          affectionExpression: "quality_time",
          selfDescribedQualities: ["fun", "good_person", "intelligent"],
          redFlagPreference: "lack_of_respect",
          dateStyle: "cultural_event",
          holidayStyle: "mountains_hiking",
          marriageView: "open_to_marriage",
        },
      },
    });
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["string", "not an object"],
    ["number", 42],
    ["boolean", false],
    ["array", []],
  ])("handles a root %s without throwing or cascading diagnostics", (_, input) => {
    const result = normalizeRealQuestionnaire(input);

    expect(result.valid).toBe(false);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: "error",
        code: "INVALID_RESPONSE_TYPE",
        path: "$",
      }),
    ]);
    expect(result.normalized.identity).toEqual({
      name: null,
      email: null,
      socialHandle: null,
    });
    expect(result.normalized.matchingSignals.relationshipValues).toBeNull();
  });

  it.each([
    ["name", "name"],
    ["email", "email"],
    ["socialHandle", "socialHandle"],
    ["gender", "gender"],
    ["age", "age"],
    ["height", "height"],
  ] as const)("requires Q1-Q6 field %s", (field, path) => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({ [field]: undefined }),
    );

    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        code: "REQUIRED_FIELD_MISSING",
        path,
      }),
    );
    expect(result.valid).toBe(false);
  });

  it("treats null and whitespace-only Q1-Q6 values as missing", () => {
    const result = normalizeRealQuestionnaire({
      name: "   ",
      email: null,
      socialHandle: "",
      gender: "  ",
      age: null,
      height: "   ",
    });

    expect(diagnosticCodes(result)).toEqual([
      "REQUIRED_FIELD_MISSING",
      "REQUIRED_FIELD_MISSING",
      "REQUIRED_FIELD_MISSING",
      "REQUIRED_FIELD_MISSING",
      "REQUIRED_FIELD_MISSING",
      "REQUIRED_FIELD_MISSING",
    ]);
  });

  it("allows every Q7-Q21 field to be missing without a requiredness error", () => {
    const result = normalizeRealQuestionnaire(requiredResponse());

    expect(result.valid).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.normalized.profile).toEqual(
      expect.objectContaining({
        threeWordDescriptionRaw: null,
        profession: null,
        hobbiesRaw: null,
      }),
    );
    expect(Object.values(result.normalized.matchingSignals)).toEqual(
      Array(12).fill(null),
    );
  });

  it("diagnoses supplied malformed Q7-Q21 values without requiredness errors", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        threeWordDescription: 7,
        profession: false,
        hobbies: {},
        relationshipIntention: [],
        sharedInterestsImportance: true,
        relationshipValues: "Trust",
        desiredPartnerQualities: {},
        socialStyle: 1,
        childrenPlan: [],
        affectionExpression: false,
        selfDescribedQualities: "Fun",
        biggestRedFlag: {},
        perfectDateNight: 2,
        holidayPreference: false,
        marriageView: [],
      }),
    );

    expect(result.valid).toBe(false);
    expect(result.diagnostics).not.toContainEqual(
      expect.objectContaining({ code: "REQUIRED_FIELD_MISSING" }),
    );
    expect(result.diagnostics).toHaveLength(15);
  });

  it("trims identity values and never echoes submitted PII in diagnostics", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        name: "  Synthetic Secret Name  ",
        email: 42,
        socialHandle: "  @synthetic-secret  ",
      }),
    );

    expect(result.normalized.identity.name).toBe("Synthetic Secret Name");
    expect(result.normalized.identity.socialHandle).toBe("@synthetic-secret");
    expect(JSON.stringify(result.diagnostics)).not.toContain(
      "synthetic-secret",
    );
    expect(JSON.stringify(result.diagnostics)).not.toContain(
      "Synthetic Secret Name",
    );
  });

  it("preserves trimmed Q7-Q9 text without semantic transformation", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        threeWordDescription: "  thoughtful   curious\ncalm  ",
        profession: "  Synthetic Role / Research  ",
        hobbies: "  Hiking, reading & music  ",
      }),
    );

    expect(result.normalized.profile).toEqual(
      expect.objectContaining({
        threeWordDescriptionRaw: "thoughtful   curious\ncalm",
        profession: "Synthetic Role / Research",
        hobbiesRaw: "Hiking, reading & music",
      }),
    );
  });

  it.each([
    ["safe integer number", 31, 31],
    ["integer string", "31", 31],
    ["explicit positive integer string", "+31", 31],
    ["negative integer string", "-31", -31],
    ["trimmed explicit positive integer string", "  +31  ", 31],
    ["trimmed negative integer string", "  -31  ", -31],
    ["zero integer string", "0", 0],
    ["explicit positive zero integer string", "+0", 0],
    ["negative zero integer string", "-0", -0],
    ["negative safe integer", -1, -1],
  ])("accepts age as a %s without a global range", (_, value, expected) => {
    const result = normalizeRealQuestionnaire(requiredResponse({ age: value }));
    expect(result.normalized.profile.age).toBe(expected);
    expect(result.valid).toBe(true);
  });

  it.each([
    ["decimal", 30.5],
    ["malformed string", "30 years"],
    ["NaN", Number.NaN],
    ["positive infinity", Number.POSITIVE_INFINITY],
    ["negative infinity", Number.NEGATIVE_INFINITY],
    ["unsafe integer", Number.MAX_SAFE_INTEGER + 1],
  ])("rejects %s age safely", (_, age) => {
    const result = normalizeRealQuestionnaire(requiredResponse({ age }));
    expect(result.normalized.profile.age).toBeNull();
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ code: "INVALID_INTEGER", path: "age" }),
    );
  });

  it.each([
    ["safe integer number", 175, 175],
    ["trimmed integer string", " 175 ", 175],
    ["trimmed explicit positive integer string", "  +175  ", 175],
    ["trimmed negative integer string", "  -175  ", -175],
    ["negative safe integer", -5, -5],
  ])("accepts height as a %s without a global range", (_, value, expected) => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({ height: value }),
    );
    expect(result.normalized.profile.heightCm).toBe(expected);
    expect(result.valid).toBe(true);
  });

  it.each([
    ["decimal", 175.5],
    ["malformed string", "175cm"],
    ["NaN", Number.NaN],
    ["positive infinity", Number.POSITIVE_INFINITY],
    ["negative infinity", Number.NEGATIVE_INFINITY],
    ["unsafe integer", Number.MAX_SAFE_INTEGER + 1],
  ])("rejects %s height safely", (_, height) => {
    const result = normalizeRealQuestionnaire(requiredResponse({ height }));
    expect(result.normalized.profile.heightCm).toBeNull();
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ code: "INVALID_INTEGER", path: "height" }),
    );
  });

  it("preserves Q11 zero and emits a non-invalidating ambiguity warning", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({ sharedInterestsImportance: 0 }),
    );

    expect(result.normalized.matchingSignals.sharedInterestsImportance).toBe(0);
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        severity: "warning",
        code: "Q11_ZERO_RANGE_AMBIGUITY",
      }),
    ]);
    expect(result.valid).toBe(true);
  });

  it.each([
    ["one", 1, 1],
    ["ten", 10, 10],
    ["numeric string", " 7 ", 7],
    ["explicit positive numeric string", "  +7  ", 7],
  ])("normalizes Q11 $s", (_, value, expected) => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({ sharedInterestsImportance: value }),
    );
    expect(result.normalized.matchingSignals.sharedInterestsImportance).toBe(
      expected,
    );
    expect(result.valid).toBe(true);
  });

  it("allows Q11 to be missing", () => {
    const result = normalizeRealQuestionnaire(requiredResponse());
    expect(
      result.normalized.matchingSignals.sharedInterestsImportance,
    ).toBeNull();
    expect(result.diagnostics).toEqual([]);
  });

  it.each([-1, 11])("rejects out-of-range Q11 value %s", (value) => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({ sharedInterestsImportance: value }),
    );
    expect(
      result.normalized.matchingSignals.sharedInterestsImportance,
    ).toBeNull();
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ code: "INTEGER_OUT_OF_RANGE" }),
    );
  });

  it.each(numericFieldCases)(
    "rejects unsafe integer strings for $name without rounding",
    ({ rawField, path, read }) => {
      for (const value of [
        "9007199254740993",
        "+9007199254740993",
        "-9007199254740993",
      ]) {
        const result = normalizeRealQuestionnaire(
          requiredResponse({ [rawField]: value }),
        );

        expect(read(result)).toBeNull();
        expect(result.diagnostics).toContainEqual(
          expect.objectContaining({ code: "INVALID_INTEGER", path }),
        );
      }
    },
  );

  it.each(numericFieldCases)(
    "rejects non-decimal and malformed integer strings for $name",
    ({ rawField, path, read }) => {
      for (const value of [
        "1e3",
        "1E3",
        "+1e3",
        "-1e3",
        "0x10",
        "0X10",
        "+0x10",
        "-0x10",
        "31.5",
        "abc",
        "31abc",
      ]) {
        const result = normalizeRealQuestionnaire(
          requiredResponse({ [rawField]: value }),
        );

        expect(read(result)).toBeNull();
        expect(result.diagnostics).toContainEqual(
          expect.objectContaining({ code: "INVALID_INTEGER", path }),
        );
      }
    },
  );

  it.each(numericFieldCases)(
    "rejects wrong runtime types for $name without throwing",
    ({ rawField, path, read }) => {
      for (const value of [true, false, [], {}, [31], { value: 31 }]) {
        const result = normalizeRealQuestionnaire(
          requiredResponse({ [rawField]: value }),
        );

        expect(read(result)).toBeNull();
        expect(result.diagnostics).toContainEqual(
          expect.objectContaining({ code: "INVALID_FIELD_TYPE", path }),
        );
      }
    },
  );

  it.each(["", "   "])(
    "treats empty Q11 integer string %j as missing",
    (value) => {
      const result = normalizeRealQuestionnaire(
        requiredResponse({ sharedInterestsImportance: value }),
      );

      expect(
        result.normalized.matchingSignals.sharedInterestsImportance,
      ).toBeNull();
      expect(result.diagnostics).toEqual([]);
    },
  );

  it.each(everyCategoricalLabel)(
    "maps authoritative label $label",
    ({ rawField, label, token, read }) => {
      const result = normalizeRealQuestionnaire(
        requiredResponse({ [rawField]: `  ${label.normalize("NFKD")}  ` }),
      );
      expect(read(result)).toBe(token);
      expect(result.valid).toBe(true);
    },
  );

  it.each(everyMultiSelectOption)(
    "maps authoritative multi-select label $label",
    ({ rawField, label, token, read }) => {
      const result = normalizeRealQuestionnaire(
        requiredResponse({ [rawField]: [`  ${label.normalize("NFKD")}  `] }),
      );
      expect(read(result)).toEqual([token]);
      expect(result.valid).toBe(true);
    },
  );

  it("accepts explicit straight and curly apostrophe aliases", () => {
    for (const [childrenPlan, marriageView] of [
      ["Don't want kids", "Don't think it's necessary"],
      ["Don’t want kids", "Don’t think it’s necessary"],
    ]) {
      const result = normalizeRealQuestionnaire(
        requiredResponse({ childrenPlan, marriageView }),
      );
      expect(result.normalized.matchingSignals.childrenPlan).toBe(
        "do_not_want",
      );
      expect(result.normalized.matchingSignals.marriageView).toBe(
        "marriage_not_necessary",
      );
    }
  });

  it.each([
    ["unknown label", "relationshipIntention", "Unknown intention"],
    ["wrong case", "relationshipIntention", "serious relationship"],
    ["unapproved punctuation", "childrenPlan", "Donʼt want kids"],
  ])("rejects an %s without guessing", (_, field, value) => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({ [field]: value }),
    );
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ code: "UNKNOWN_OPTION", path: field }),
    );
    expect(result.valid).toBe(false);
  });

  it("sorts unordered multi-select values deterministically", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        relationshipValues: ["Trust", "Attraction", "Good communication"],
      }),
    );
    expect(result.normalized.matchingSignals.relationshipValues).toEqual([
      "attraction",
      "good_communication",
      "trust",
    ]);
  });

  it("collapses duplicate multi-select tokens with a warning", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({ relationshipValues: ["Trust", "Trust", "Support"] }),
    );
    expect(result.normalized.matchingSignals.relationshipValues).toEqual([
      "support",
      "trust",
    ]);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        severity: "warning",
        code: "DUPLICATE_SELECTION_COLLAPSED",
        details: { canonicalToken: "trust" },
      }),
    );
    expect(result.valid).toBe(true);
  });

  it("collapses Q12 duplicates before checking its unique-selection limit", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        relationshipValues: ["Trust", "Trust", "Support", "Independence"],
      }),
    );

    expect(result.normalized.matchingSignals.relationshipValues).toEqual([
      "independence",
      "support",
      "trust",
    ]);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        severity: "warning",
        code: "DUPLICATE_SELECTION_COLLAPSED",
        path: "relationshipValues",
        details: { canonicalToken: "trust" },
      }),
    );
    expect(diagnosticCodes(result)).not.toContain("SELECTION_LIMIT_EXCEEDED");
    expect(result.valid).toBe(true);
  });

  it("retains valid multi-select elements and diagnoses malformed ones", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        relationshipValues: ["Trust", 42, "Unknown value", "Support"],
      }),
    );
    expect(result.normalized.matchingSignals.relationshipValues).toEqual([
      "support",
      "trust",
    ]);
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "INVALID_MULTI_SELECT_ITEM",
          path: "relationshipValues[1]",
        }),
        expect.objectContaining({
          code: "UNKNOWN_OPTION",
          path: "relationshipValues[2]",
        }),
      ]),
    );
  });

  it("distinguishes missing and null multi-selects from explicit empty arrays", () => {
    const missing = normalizeRealQuestionnaire(requiredResponse());
    const explicitNull = normalizeRealQuestionnaire(
      requiredResponse({ relationshipValues: null }),
    );
    const empty = normalizeRealQuestionnaire(
      requiredResponse({ relationshipValues: [] }),
    );
    expect(missing.normalized.matchingSignals.relationshipValues).toBeNull();
    expect(explicitNull.normalized.matchingSignals.relationshipValues).toBeNull();
    expect(empty.normalized.matchingSignals.relationshipValues).toEqual([]);
  });

  it("preserves more than three Q12 selections and emits an error", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        relationshipValues: [
          "Trust",
          "Support",
          "Attraction",
          "Independence",
        ],
      }),
    );
    expect(result.normalized.matchingSignals.relationshipValues).toHaveLength(4);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ code: "SELECTION_LIMIT_EXCEEDED" }),
    );
    expect(result.valid).toBe(false);
  });

  it("does not enforce the unresolved Q13 selection limit", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        desiredPartnerQualities: [
          "Good looking",
          "Confidence",
          "Intelligent",
          "Calm",
        ],
      }),
    );
    expect(
      result.normalized.matchingSignals.desiredPartnerQualities,
    ).toHaveLength(4);
    expect(diagnosticCodes(result)).not.toContain("SELECTION_LIMIT_EXCEEDED");
  });

  it("does not invent a Q17 selection limit", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        selfDescribedQualities: Object.keys(SELF_DESCRIBED_QUALITY_LABELS),
      }),
    );
    expect(
      result.normalized.matchingSignals.selfDescribedQualities,
    ).toHaveLength(9);
    expect(diagnosticCodes(result)).not.toContain("SELECTION_LIMIT_EXCEEDED");
  });

  it("keeps fun distinct from sense_of_humor", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({
        desiredPartnerQualities: ["Has a sense of humor"],
        selfDescribedQualities: ["Fun"],
      }),
    );
    expect(result.normalized.matchingSignals.desiredPartnerQualities).toEqual([
      "sense_of_humor",
    ]);
    expect(result.normalized.matchingSignals.selfDescribedQualities).toEqual([
      "fun",
    ]);
  });

  it("orders diagnostics deterministically and returns byte-equivalent results", () => {
    const input = requiredResponse({
      name: 1,
      age: "not-an-age",
      relationshipValues: ["Unknown", 7, "Trust", "Trust"],
      sharedInterestsImportance: 0,
    });
    const first = normalizeRealQuestionnaire(input);
    const second = normalizeRealQuestionnaire(input);
    const paths = first.diagnostics.map(({ path }) => path);

    expect(paths).toEqual([...paths].sort());
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it("exports the standalone schema and no matching runtime API", async () => {
    const publicApi = await import("../index");

    expect(REAL_QUESTIONNAIRE_SCHEMA_VERSION).toBe("real-v1");
    expect(publicApi).toEqual(
      expect.objectContaining({
        REAL_QUESTIONNAIRE_SCHEMA_VERSION: "real-v1",
        normalizeRealQuestionnaire: expect.any(Function),
        RELATIONSHIP_VALUE_LABELS,
      }),
    );
    expect(publicApi).not.toHaveProperty("runPreEventMatching");
  });

  it("reports normalization validity without producing matching policy output", () => {
    const result = normalizeRealQuestionnaire(requiredResponse({ name: null }));

    expect(result.valid).toBe(false);
    expect(result).not.toHaveProperty("eligible");
    expect(result).not.toHaveProperty("excluded");
    expect(result).not.toHaveProperty("rankings");
    expect(result).not.toHaveProperty("participants");
  });
});

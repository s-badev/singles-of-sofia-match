import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_MATCHING_CONFIG,
  DEFAULT_NORMALIZATION_CONFIG,
} from "../config";
import { MatchingInputError, runPreEventMatching } from "../engine";
import { createPairId } from "../constraints";
import { harmonicMean } from "../scoring";
import type {
  DimensionKey,
  NormalizationConfig,
  PairEvaluation,
  PreEventMatchingInput,
  RawDealBreakerRule,
  RawParticipantInput,
  RawQuestionnaireAnswers,
} from "../types";
import {
  buildDirectionalScoringFixture,
  buildHandAuthoredFixture,
  buildScaleFixture,
  makeParticipant,
} from "./fixtures";

function makeInput(
  participants: readonly RawParticipantInput[],
  overrides: Partial<PreEventMatchingInput> = {},
): PreEventMatchingInput {
  return {
    runId: "run-1",
    eventId: "event-1",
    eventDate: "2026-09-13",
    participants,
    normalizationConfig: DEFAULT_NORMALIZATION_CONFIG,
    matchingConfig: DEFAULT_MATCHING_CONFIG,
    topN: 5,
    ...overrides,
  };
}

function getOnlyPair(participants: readonly RawParticipantInput[]): PairEvaluation {
  const result = runPreEventMatching(makeInput(participants));
  expect(result.excludedPairs).toHaveLength(0);
  expect(result.eligiblePairs).toHaveLength(1);
  return result.eligiblePairs[0];
}

function getDimension(
  pair: PairEvaluation,
  direction: "aToB" | "bToA",
  dimension: DimensionKey,
) {
  const result = pair[direction].dimensions.find(
    (item) => item.dimension === dimension,
  );
  if (!result) {
    throw new Error(`Missing ${dimension} breakdown.`);
  }
  return result;
}

function notApplicableScales(keys: readonly string[]) {
  return Object.fromEntries(
    keys.map((key) => [
      key,
      {
        self: { state: "not_applicable" as const },
        preference: { state: "not_applicable" as const },
      },
    ]),
  );
}

function relationshipOnlyAnswers(
  self: string,
  utilities: readonly { value: string; scoreBps: number }[],
): RawQuestionnaireAnswers {
  return {
    relationshipIntent: {
      self: { state: "answered", value: self },
      preference: { state: "answered", utilities },
    },
    familyPlan: {
      self: { state: "not_applicable" },
      preference: { state: "not_applicable" },
    },
    values: { state: "not_applicable" },
    selfQualities: { state: "not_applicable" },
    desiredQualities: { state: "not_applicable" },
    lifestyle: notApplicableScales(
      DEFAULT_NORMALIZATION_CONFIG.catalog.lifestyleKeys,
    ),
    interests: { state: "not_applicable" },
    communication: notApplicableScales(
      DEFAULT_NORMALIZATION_CONFIG.catalog.communicationKeys,
    ),
    profession: { state: "not_applicable" },
  };
}

function allMissingAnswers(): RawQuestionnaireAnswers {
  return {
    relationshipIntent: {
      self: { state: "missing" },
      preference: { state: "missing" },
    },
    familyPlan: {
      self: { state: "missing" },
      preference: { state: "missing" },
    },
    values: { state: "missing" },
    selfQualities: { state: "missing" },
    desiredQualities: { state: "missing" },
    lifestyle: {},
    interests: { state: "missing" },
    communication: {},
    profession: { state: "missing" },
  };
}

const NORMALIZATION_CONFIG_WITH_TYPED_FACTS: NormalizationConfig = {
  ...DEFAULT_NORMALIZATION_CONFIG,
  catalog: {
    ...DEFAULT_NORMALIZATION_CONFIG.catalog,
    facts: {
      ...DEFAULT_NORMALIZATION_CONFIG.catalog.facts,
      activities: {
        kind: "array",
        allowedValues: ["hiking", "music"],
      },
      energy: {
        kind: "number",
        allowedValues: [1, 2, 3, 4, 5],
      },
    },
  },
};

const INVALID_DEAL_BREAKER_CASES: readonly {
  readonly name: string;
  readonly rule: RawDealBreakerRule;
  readonly diagnosticCode: string;
}[] = [
  {
    name: "an array operator on a scalar fact",
    rule: { factKey: "smoking", operator: "includes", value: "never" },
    diagnosticCode: "INVALID_DEAL_BREAKER_OPERATOR",
  },
  {
    name: "a scalar operator on an array fact",
    rule: { factKey: "activities", operator: "equals", value: "hiking" },
    diagnosticCode: "INVALID_DEAL_BREAKER_OPERATOR",
  },
  {
    name: "a nonnumeric threshold on a numeric fact",
    rule: { factKey: "energy", operator: "greater_than", value: "3" },
    diagnosticCode: "INVALID_DEAL_BREAKER_VALUE",
  },
];

describe("run validation", () => {
  it("rejects invalid dates, top N values, duplicate IDs, and mixed events", () => {
    const pair = [makeParticipant("W1", "woman"), makeParticipant("M1", "man")];

    expect(() =>
      runPreEventMatching(makeInput(pair, { eventDate: "2026-02-30" })),
    ).toThrowError(MatchingInputError);
    expect(() => runPreEventMatching(makeInput(pair, { topN: 21 }))).toThrow(
      "topN must be an integer",
    );
    expect(() =>
      runPreEventMatching(makeInput([pair[0], { ...pair[1], participantId: " W1 " }])),
    ).toThrow("Participant IDs must be unique");
    expect(() =>
      runPreEventMatching(
        makeInput([pair[0], { ...pair[1], eventId: "event-2" }]),
      ),
    ).toThrow("Every participant must belong");
  });

  it("requires exact total weights and keeps profession at zero", () => {
    const pair = [makeParticipant("W1", "woman"), makeParticipant("M1", "man")];
    const invalidTotal = {
      ...DEFAULT_MATCHING_CONFIG,
      weights: { ...DEFAULT_MATCHING_CONFIG.weights, values: 1_999 },
    };
    const professionWeighted = {
      ...DEFAULT_MATCHING_CONFIG,
      weights: {
        ...DEFAULT_MATCHING_CONFIG.weights,
        relationshipIntent: 1_999,
        profession: 1,
      },
    };

    expect(() =>
      runPreEventMatching(makeInput(pair, { matchingConfig: invalidTotal })),
    ).toThrow("total exactly 10,000");
    expect(() =>
      runPreEventMatching(makeInput(pair, { matchingConfig: professionWeighted })),
    ).toThrow("Profession must have zero weight");
  });
});

describe("normalization and constraints", () => {
  it("normalizes aliases, strings, and duplicate multiselect options deterministically", () => {
    const woman = makeParticipant("W1", "woman", {
      answers: {
        relationshipIntent: {
          self: { state: "answered", value: " Serious Relationship " },
          preference: { state: "missing" },
        },
        values: {
          state: "answered",
          items: [
            { value: " Family ", importance: 1 },
            { value: "family", importance: 3 },
          ],
        },
      },
    });
    const result = runPreEventMatching(
      makeInput([woman, makeParticipant("M1", "man")]),
    );

    expect(result.eligiblePairs).toHaveLength(1);
    expect(result.participantDiagnostics).toContainEqual(
      expect.objectContaining({
        participantId: "W1",
        severity: "warning",
        code: "DUPLICATE_OPTION_COLLAPSED",
      }),
    );
    expect(
      getDimension(result.eligiblePairs[0], "aToB", "relationshipIntent")
        .reasonCodes,
    ).toContain("RELATIONSHIP_INTENT_EXACT");
  });

  it("turns unknown canonical options into participant diagnostics and pair exclusions", () => {
    const woman = makeParticipant("W1", "woman", {
      answers: {
        relationshipIntent: {
          self: { state: "answered", value: "unknown-intention" },
          preference: { state: "missing" },
        },
      },
    });
    const result = runPreEventMatching(
      makeInput([woman, makeParticipant("M1", "man")]),
    );

    expect(result.eligiblePairs).toHaveLength(0);
    expect(result.excludedPairs[0].exclusionReasons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: "PARTICIPANT_INPUT_INVALID",
          direction: "A_TO_B",
        }),
      ]),
    );
    expect(result.participantDiagnostics).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "UNKNOWN_OPTION" })]),
    );
  });

  it("accepts inclusive age boundaries", () => {
    const pair = [
      makeParticipant("W1", "woman", {
        age: 30,
        preferredAgeRange: { min: 30, max: 30 },
      }),
      makeParticipant("M1", "man", {
        age: 30,
        preferredAgeRange: { min: 30, max: 30 },
      }),
    ];
    const result = runPreEventMatching(makeInput(pair));

    expect(result.eligiblePairs).toHaveLength(1);
    expect(result.excludedPairs).toHaveLength(0);
  });

  it("reports multiple bidirectional constraint failures without scoring", () => {
    const woman = makeParticipant("W1", "woman", {
      age: 30,
      acceptedGenders: ["woman"],
      preferredAgeRange: { min: 18, max: 29 },
      dealBreakers: [
        { factKey: "smoking", operator: "equals", value: "regularly" },
      ],
    });
    const man = makeParticipant("M1", "man", {
      age: 31,
      acceptedGenders: ["man"],
      preferredAgeRange: { min: 18, max: 29 },
      facts: {
        smoking: "regularly",
        has_children: false,
        has_pets: false,
      },
    });
    const result = runPreEventMatching(makeInput([woman, man]));
    const excluded = result.excludedPairs[0];

    expect(excluded.scoringStatus).toBe("NOT_SCORED_CONSTRAINT_FAILURE");
    expect(excluded.aToBScoreBps).toBeNull();
    expect(excluded.exclusionReasons.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        "GENDER_PREFERENCE_MISMATCH",
        "AGE_OUTSIDE_PREFERRED_RANGE",
        "EXPLICIT_DEAL_BREAKER",
      ]),
    );
  });

  it("excludes withdrawn participants from every affected pair", () => {
    const result = runPreEventMatching(
      makeInput([
        makeParticipant("W1", "woman", { status: "withdrawn" }),
        makeParticipant("M1", "man"),
        makeParticipant("M2", "man"),
      ]),
    );

    expect(result.eligiblePairs).toHaveLength(0);
    expect(result.excludedPairs).toHaveLength(2);
    expect(
      result.excludedPairs.every((pair) =>
        pair.exclusionReasons.some(({ code }) => code === "PARTICIPANT_WITHDRAWN"),
      ),
    ).toBe(true);
  });

  it("evaluates valid array and numeric deal breakers in both directions", () => {
    const sharedFacts = {
      smoking: "never",
      has_children: false,
      has_pets: false,
      activities: ["hiking"],
      energy: 4,
    } as const;
    const woman = makeParticipant("W1", "woman", {
      facts: sharedFacts,
      dealBreakers: [
        { factKey: "activities", operator: "includes", value: "hiking" },
      ],
    });
    const man = makeParticipant("M1", "man", {
      facts: sharedFacts,
      dealBreakers: [
        { factKey: "energy", operator: "greater_than", value: 3 },
      ],
    });
    const result = runPreEventMatching(
      makeInput([woman, man], {
        normalizationConfig: NORMALIZATION_CONFIG_WITH_TYPED_FACTS,
      }),
    );

    expect(result.eligiblePairs).toHaveLength(0);
    expect(
      result.excludedPairs[0].exclusionReasons
        .filter(({ code }) => code === "EXPLICIT_DEAL_BREAKER")
        .map(({ direction }) => direction),
    ).toEqual(["A_TO_B", "B_TO_A"]);
  });

  it.each(INVALID_DEAL_BREAKER_CASES)(
    "rejects $name during participant validation",
    ({ rule, diagnosticCode }) => {
      const woman = makeParticipant("W1", "woman", {
        facts: {
          smoking: "never",
          has_children: false,
          has_pets: false,
          activities: ["hiking"],
          energy: 4,
        },
        dealBreakers: [rule],
      });
      const result = runPreEventMatching(
        makeInput([woman, makeParticipant("M1", "man")], {
          normalizationConfig: NORMALIZATION_CONFIG_WITH_TYPED_FACTS,
        }),
      );

      expect(result.eligiblePairs).toHaveLength(0);
      expect(result.excludedPairs[0].exclusionReasons).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: "PARTICIPANT_INPUT_INVALID",
            direction: "A_TO_B",
          }),
        ]),
      );
      expect(result.participantDiagnostics).toContainEqual(
        expect.objectContaining({
          participantId: "W1",
          severity: "error",
          code: diagnosticCode,
        }),
      );
    },
  );
});

describe("directional scoring and explanations", () => {
  it("scores all seven dimensions directionally and reconciles contributions", () => {
    const pair = getOnlyPair(buildDirectionalScoringFixture());

    expect(pair.aToB.scoreBps).toBe(8_500);
    expect(pair.bToA.scoreBps).toBe(8_875);
    expect(pair.mutualScoreBps).toBe(8_683);
    expect(pair.aToB.coverageBps).toBe(10_000);
    expect(pair.bToA.coverageBps).toBe(10_000);

    expect(getDimension(pair, "aToB", "relationshipIntent").scoreBps).toBe(
      10_000,
    );
    expect(getDimension(pair, "aToB", "values").scoreBps).toBe(7_500);
    expect(getDimension(pair, "aToB", "familyPlan").scoreBps).toBe(10_000);
    expect(getDimension(pair, "aToB", "desiredQualities").scoreBps).toBe(
      7_500,
    );
    expect(getDimension(pair, "aToB", "lifestyle").scoreBps).toBe(7_500);
    expect(getDimension(pair, "aToB", "interests").scoreBps).toBe(7_500);
    expect(getDimension(pair, "aToB", "communication").scoreBps).toBe(7_500);

    const contributionTotal = pair.aToB.dimensions.reduce(
      (total, dimension) => total + (dimension.contributionBps ?? 0),
      0,
    );
    expect(contributionTotal).toBe(pair.aToB.scoreBps);
  });

  it("uses explicit directional utilities before compatibility matrices", () => {
    const woman = makeParticipant("W1", "woman", {
      answers: {
        relationshipIntent: {
          self: { state: "answered", value: "long_term" },
          preference: {
            state: "answered",
            utilities: [{ value: "casual", scoreBps: 9_000 }],
          },
        },
      },
    });
    const man = makeParticipant("M1", "man", {
      answers: {
        relationshipIntent: {
          self: { state: "answered", value: "casual" },
          preference: { state: "missing" },
        },
      },
    });
    const dimension = getDimension(getOnlyPair([woman, man]), "aToB", "relationshipIntent");

    expect(dimension.scoreBps).toBe(9_000);
    expect(dimension.reasonCodes).toContain("RELATIONSHIP_INTENT_COMPATIBLE");
  });

  it("tracks partial compound-dimension coverage", () => {
    const woman = makeParticipant("W1", "woman", {
      answers: {
        lifestyle: {
          activity: {
            self: { state: "answered", value: 3 },
            preference: { state: "answered", min: 3, max: 3 },
          },
        },
      },
    });
    const pair = getOnlyPair([woman, makeParticipant("M1", "man")]);
    const lifestyle = getDimension(pair, "aToB", "lifestyle");

    expect(lifestyle.inputCoverageBps).toBe(2_500);
    expect(pair.aToB.coverageBps).toBe(9_250);
  });

  it.each([
    { dimension: "lifestyle" as const, key: "activity" },
    { dimension: "communication" as const, key: "affection" },
  ])(
    "does not infer a $dimension preference from the subject self-rating",
    ({ dimension, key }) => {
      const woman = makeParticipant("W1", "woman", {
        answers: {
          [dimension]: {
            [key]: {
              self: { state: "answered", value: 3 },
              preference: { state: "missing" },
            },
          },
        },
      });
      const pair = getOnlyPair([woman, makeParticipant("M1", "man")]);
      const breakdown = getDimension(pair, "aToB", dimension);

      expect(breakdown.scoreBps).toBeNull();
      expect(breakdown.inputCoverageBps).toBe(0);
      expect(breakdown.reasonCodes).toContain("ANSWER_MISSING");
    },
  );

  it("lets candidate not-applicable override categorical no-preference", () => {
    const woman = makeParticipant("W1", "woman", {
      answers: {
        relationshipIntent: {
          self: { state: "answered", value: "long_term" },
          preference: { state: "no_preference" },
        },
        familyPlan: {
          self: { state: "answered", value: "wants_children" },
          preference: { state: "no_preference" },
        },
      },
    });
    const man = makeParticipant("M1", "man", {
      answers: {
        relationshipIntent: {
          self: { state: "not_applicable" },
          preference: { state: "missing" },
        },
        familyPlan: {
          self: { state: "not_applicable" },
          preference: { state: "missing" },
        },
      },
    });
    const pair = getOnlyPair([woman, man]);

    for (const dimension of ["relationshipIntent", "familyPlan"] as const) {
      const breakdown = getDimension(pair, "aToB", dimension);
      expect(breakdown.applicable).toBe(false);
      expect(breakdown.scoreBps).toBeNull();
      expect(breakdown.inputCoverageBps).toBe(0);
    }
  });

  it.each(["values", "interests", "desiredQualities"] as const)(
    "normalizes an empty answered $0 priority list to missing",
    (dimension) => {
      const answers: Partial<RawQuestionnaireAnswers> = {
        [dimension]: { state: "answered", items: [] },
      };
      const result = runPreEventMatching(
        makeInput([
          makeParticipant("W1", "woman", { answers }),
          makeParticipant("M1", "man"),
        ]),
      );
      const breakdown = getDimension(result.eligiblePairs[0], "aToB", dimension);

      expect(breakdown.scoreBps).toBeNull();
      expect(breakdown.inputCoverageBps).toBe(0);
      expect(result.participantDiagnostics).toContainEqual(
        expect.objectContaining({
          participantId: "W1",
          severity: "warning",
          code: "EMPTY_ANSWERED_PRIORITY_LIST_NORMALIZED_TO_MISSING",
        }),
      );
    },
  );

  it("distinguishes no preference, not applicable, and missing answers", () => {
    const woman = makeParticipant("W1", "woman", {
      answers: {
        values: { state: "not_applicable" },
        desiredQualities: { state: "no_preference" },
      },
    });
    const man = makeParticipant("M1", "man", {
      answers: { selfQualities: { state: "missing" } },
    });
    const pair = getOnlyPair([woman, man]);
    const values = getDimension(pair, "aToB", "values");
    const qualities = getDimension(pair, "aToB", "desiredQualities");

    expect(values.applicable).toBe(false);
    expect(values.scoreBps).toBeNull();
    expect(qualities.scoreBps).toBe(10_000);
    expect(qualities.inputCoverageBps).toBe(10_000);
  });

  it("warns on low coverage without excluding a scoreable pair", () => {
    const sparseAnswers: RawQuestionnaireAnswers = {
      ...allMissingAnswers(),
      relationshipIntent: {
        self: { state: "answered", value: "long_term" },
        preference: { state: "missing" },
      },
      familyPlan: {
        self: { state: "answered", value: "wants_children" },
        preference: { state: "missing" },
      },
    };
    const pair = getOnlyPair([
      makeParticipant("W1", "woman", { answers: sparseAnswers }),
      makeParticipant("M1", "man", { answers: sparseAnswers }),
    ]);

    expect(pair.scoringStatus).toBe("SCORED");
    expect(pair.aToB.coverageBps).toBe(4_000);
    expect(pair.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "LOW_COVERAGE", direction: "A_TO_B" }),
        expect.objectContaining({ code: "LOW_COVERAGE", direction: "B_TO_A" }),
      ]),
    );
  });

  it("keeps constraint-eligible but unscorable pairs out of rankings", () => {
    const pair = [
      makeParticipant("W1", "woman", { answers: allMissingAnswers() }),
      makeParticipant("M1", "man", { answers: allMissingAnswers() }),
    ];
    const result = runPreEventMatching(makeInput(pair));

    expect(result.eligiblePairs[0].scoringStatus).toBe(
      "NOT_SCORED_INSUFFICIENT_DATA",
    );
    expect(result.eligiblePairs[0].mutualScoreBps).toBeNull();
    expect(result.rankings.W1.candidates).toHaveLength(0);
    expect(result.rankings.M1.candidates).toHaveLength(0);
  });

  it("uses the agreed harmonic mean and handles zero/null boundaries", () => {
    expect(harmonicMean(9_200, 7_600)).toBe(8_324);
    expect(harmonicMean(0, 0)).toBe(0);
    expect(harmonicMean(0, 10_000)).toBe(0);
    expect(harmonicMean(null, 10_000)).toBeNull();
  });

  it("keeps profession at zero weight and outside scoring", () => {
    const pair = getOnlyPair([
      makeParticipant("W1", "woman", {
        answers: { profession: { state: "answered", value: "doctor" } },
      }),
      makeParticipant("M1", "man", {
        answers: { profession: { state: "answered", value: "designer" } },
      }),
    ]);
    const profession = getDimension(pair, "aToB", "profession");

    expect(profession.weightBps).toBe(0);
    expect(profession.scoreBps).toBeNull();
    expect(profession.contributionBps).toBeNull();
    expect(profession.reasonCodes).toEqual(["PROFESSION_ZERO_WEIGHT"]);
  });
});

describe("ranking and scale behavior", () => {
  it("produces precise eligible, excluded, and ranking output for the 4x4 fixture", () => {
    const result = runPreEventMatching(
      makeInput(buildHandAuthoredFixture(), { topN: 3 }),
    );

    expect(result.metadata.structuralPairCount).toBe(16);
    expect(result.eligiblePairs).toHaveLength(11);
    expect(result.excludedPairs).toHaveLength(5);
    expect(
      result.excludedPairs.find(
        ({ pairId }) => pairId === createPairId("M4", "W1"),
      )?.exclusionReasons,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "EXPLICIT_DEAL_BREAKER" }),
      ]),
    );
    expect(result.rankings.W4.candidates).toHaveLength(0);
    expect(result.rankings.W2.candidates[0].candidateParticipantId).toBe("M2");
    expect(result.rankings.M2.candidates[0].candidateParticipantId).toBe("W2");
  });

  it("uses subject direction after equal mutual scores", () => {
    const woman = makeParticipant("W1", "woman", {
      answers: relationshipOnlyAnswers("long_term", [
        { value: "marriage", scoreBps: 9_000 },
        { value: "casual", scoreBps: 8_000 },
      ]),
    });
    const firstMan = makeParticipant("M-Z", "man", {
      answers: relationshipOnlyAnswers("marriage", [
        { value: "long_term", scoreBps: 8_000 },
      ]),
    });
    const secondMan = makeParticipant("M-A", "man", {
      answers: relationshipOnlyAnswers("casual", [
        { value: "long_term", scoreBps: 9_000 },
      ]),
    });
    const result = runPreEventMatching(
      makeInput([woman, secondMan, firstMan], { topN: 2 }),
    );

    expect(result.eligiblePairs[0].mutualScoreBps).toBe(
      result.eligiblePairs[1].mutualScoreBps,
    );
    expect(result.rankings.W1.candidates.map(({ candidateParticipantId }) =>
      candidateParticipantId)).toEqual(["M-Z", "M-A"]);
  });

  it("uses coverage before candidate ID when scores tie", () => {
    const woman = makeParticipant("W1", "woman");
    const fullCoverage = makeParticipant("M-Z", "man");
    const lowerCoverage = makeParticipant("M-A", "man", {
      answers: { values: { state: "missing" } },
    });
    const result = runPreEventMatching(
      makeInput([woman, lowerCoverage, fullCoverage], { topN: 2 }),
    );

    expect(result.rankings.W1.candidates.map(({ candidateParticipantId }) =>
      candidateParticipantId)).toEqual(["M-Z", "M-A"]);
  });

  it("uses candidate ID as the final deterministic tie-break", () => {
    const result = runPreEventMatching(
      makeInput(
        [
          makeParticipant("W1", "woman"),
          makeParticipant("M-03", "man"),
          makeParticipant("M-01", "man"),
          makeParticipant("M-02", "man"),
        ],
        { topN: 2 },
      ),
    );

    expect(result.rankings.W1.candidates.map(({ candidateParticipantId }) =>
      candidateParticipantId)).toEqual(["M-01", "M-02"]);
  });

  it("uses collision-free canonical pair IDs for delimiter-containing IDs", () => {
    const firstId = createPairId("A::B", "C");
    const secondId = createPairId("A", "B::C");
    const result = runPreEventMatching(
      makeInput([
        makeParticipant("A::B", "woman"),
        makeParticipant("A", "woman"),
        makeParticipant("C", "man"),
        makeParticipant("B::C", "man"),
      ]),
    );
    const pairIds = result.eligiblePairs.map(({ pairId }) => pairId);

    expect(firstId).not.toBe(secondId);
    expect(new Set(pairIds).size).toBe(4);
    expect(JSON.parse(firstId)).toEqual(["A::B", "C"]);
    expect(JSON.parse(secondId)).toEqual(["A", "B::C"]);
  });

  it("orders punctuation, accented Latin, and Cyrillic IDs without locale APIs", () => {
    const participants = [
      makeParticipant("W-Я", "woman"),
      makeParticipant("M-Я", "man"),
      makeParticipant("W-é", "woman"),
      makeParticipant("M-é", "man"),
      makeParticipant("W-!", "woman"),
      makeParticipant("M-!", "man"),
    ];
    const localeCompare = vi
      .spyOn(String.prototype, "localeCompare")
      .mockImplementation(() => {
        throw new Error("localeCompare must not be used by the matching engine");
      });

    let first: ReturnType<typeof runPreEventMatching>;
    let reordered: ReturnType<typeof runPreEventMatching>;
    try {
      first = runPreEventMatching(makeInput(participants, { topN: 3 }));
      reordered = runPreEventMatching(
        makeInput([...participants].reverse(), { topN: 3 }),
      );
    } finally {
      localeCompare.mockRestore();
    }

    expect(JSON.stringify(first)).toBe(JSON.stringify(reordered));
    expect(Object.keys(first.rankings)).toEqual([
      "M-!",
      "M-é",
      "M-Я",
      "W-!",
      "W-é",
      "W-Я",
    ]);
    expect(
      first.rankings["W-!"].candidates.map(
        ({ candidateParticipantId }) => candidateParticipantId,
      ),
    ).toEqual(["M-!", "M-é", "M-Я"]);
  });

  it("evaluates 50 women against 50 men as 2,500 unique pairs", () => {
    const result = runPreEventMatching(
      makeInput(buildScaleFixture(), { topN: 7 }),
    );
    const allPairIds = [
      ...result.eligiblePairs.map(({ pairId }) => pairId),
      ...result.excludedPairs.map(({ pairId }) => pairId),
    ];

    expect(result.metadata.participantCount).toBe(100);
    expect(result.metadata.structuralPairCount).toBe(2_500);
    expect(result.eligiblePairs.length + result.excludedPairs.length).toBe(2_500);
    expect(new Set(allPairIds).size).toBe(2_500);
    expect(Object.values(result.rankings)).toHaveLength(100);
    expect(
      Object.values(result.rankings).every(
        (ranking) => ranking.candidates.length <= 7,
      ),
    ).toBe(true);
    expect(
      result.eligiblePairs.filter(
        (pair) => pair.participantAId === "W01" && pair.mutualScoreBps! >= 8_000,
      ).length,
    ).toBeGreaterThan(1);
  });

  it("returns stable ordering, hashes, versions, and byte-equivalent output", () => {
    const input = makeInput(buildHandAuthoredFixture(), { topN: 3 });
    const first = runPreEventMatching(input);
    const second = runPreEventMatching(input);
    const reordered = runPreEventMatching({
      ...input,
      participants: [...input.participants].reverse(),
    });

    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.stringify(first)).toBe(JSON.stringify(reordered));
    expect(first.metadata).toEqual(
      expect.objectContaining({
        algorithmVersion: "1.0.0",
        normalizationVersion: "1.0.0",
        questionnaireVersion: "synthetic-v1",
        configId: "phase1-default-v1",
        hashAlgorithm: "fnv1a32",
      }),
    );
    expect(first.metadata.configHash).toMatch(/^[0-9a-f]{8}$/);
    expect(first.metadata.inputHash).toMatch(/^[0-9a-f]{8}$/);
    expect(first.eligiblePairs.every((pair) =>
      pair.versions.inputHash === first.metadata.inputHash)).toBe(true);
    expect(first.excludedPairs.every((pair) =>
      pair.versions.configHash === first.metadata.configHash)).toBe(true);
  });

  it("defaults Top N to five", () => {
    const input = makeInput(buildScaleFixture());
    const result = runPreEventMatching({ ...input, topN: undefined });

    expect(result.metadata.topN).toBe(5);
    expect(result.rankings.W01.candidates).toHaveLength(5);
  });

  it("exports only the pre-event runtime API", async () => {
    const publicApi = await import("../index");

    expect(Object.keys(publicApi).sort()).toEqual([
      "DEFAULT_MATCHING_CONFIG",
      "DEFAULT_NORMALIZATION_CONFIG",
      "MatchingInputError",
      "runPreEventMatching",
    ]);
  });

  it("keeps all scores, coverages, and contributions inside basis-point bounds", () => {
    const result = runPreEventMatching(makeInput(buildScaleFixture()));

    for (const pair of result.eligiblePairs) {
      expect(pair.mutualScoreBps).toBeGreaterThanOrEqual(0);
      expect(pair.mutualScoreBps).toBeLessThanOrEqual(10_000);
      for (const direction of [pair.aToB, pair.bToA]) {
        expect(direction.scoreBps).toBeGreaterThanOrEqual(0);
        expect(direction.scoreBps).toBeLessThanOrEqual(10_000);
        expect(direction.coverageBps).toBeGreaterThanOrEqual(0);
        expect(direction.coverageBps).toBeLessThanOrEqual(10_000);
        expect(
          direction.dimensions.reduce(
            (total, dimension) => total + (dimension.contributionBps ?? 0),
            0,
          ),
        ).toBe(direction.scoreBps);
      }
    }
  });
});

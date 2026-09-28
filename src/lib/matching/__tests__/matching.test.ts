import { describe, expect, it, vi } from "vitest";

import {
  DEFAULT_MATCHING_CONFIG,
  DEFAULT_NORMALIZATION_CONFIG,
} from "../config";
import { MatchingInputError, isMatchingPairWarningCode, runPreEventMatching } from "../engine";
import { createPairId, isMatchingConstraintCode, isMatchingExclusionCode } from "../constraints";
import { harmonicMean } from "../scoring";
import type {
  DimensionKey,
  EventAgeEligibility,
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

const DEFAULT_EVENT_AGE_ELIGIBILITY: EventAgeEligibility = {
  woman: { minAge: 0, maxAge: 200 },
  man: { minAge: 0, maxAge: 200 },
};

function makeInput(
  participants: readonly RawParticipantInput[],
  overrides: Partial<PreEventMatchingInput> = {},
): PreEventMatchingInput {
  return {
    runId: "run-1",
    eventId: "event-1",
    eventDate: "2026-09-13",
    eventAgeEligibility: DEFAULT_EVENT_AGE_ELIGIBILITY,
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

describe("opaque participant IDs in rankings", () => {
  it("preserves prototype-sensitive IDs as own enumerable ranking entries", () => {
    const result = runPreEventMatching(makeInput([
      makeParticipant("__proto__", "woman"),
      makeParticipant("constructor", "man"),
      makeParticipant("ordinary", "man"),
    ]));

    expect(result.metadata.participantCount).toBe(3);
    expect(result.eligiblePairs).toHaveLength(2);
    expect(result.rankings["__proto__"]).toMatchObject({
      participantId: "__proto__",
      totalEligibleCandidates: 2,
    });
    expect(Object.hasOwn(result.rankings, "__proto__")).toBe(true);
    expect(Object.entries(result.rankings).map(([id]) => id)).toEqual([
      "__proto__", "constructor", "ordinary",
    ]);
    expect(JSON.parse(JSON.stringify(result)).rankings["__proto__"].participantId).toBe("__proto__");
    expect(Object.getPrototypeOf(result.rankings)).toBe(Object.prototype);
    expect(Object.entries(result.rankings).find(([id]) => id === "constructor")?.[1].participantId).toBe("constructor");
    expect(result.rankings.ordinary.participantId).toBe("ordinary");
  });
});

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

const INVALID_EVENT_AGE_ELIGIBILITY_CASES: readonly {
  readonly name: string;
  readonly value: unknown;
}[] = [
  { name: "missing configuration", value: undefined },
  {
    name: "missing woman band",
    value: { man: { minAge: 21, maxAge: 38 } },
  },
  {
    name: "missing man band",
    value: { woman: { minAge: 21, maxAge: 38 } },
  },
  {
    name: "missing range field",
    value: {
      woman: { minAge: 21 },
      man: { minAge: 21, maxAge: 38 },
    },
  },
  {
    name: "non-integer range value",
    value: {
      woman: { minAge: 21.5, maxAge: 38 },
      man: { minAge: 21, maxAge: 38 },
    },
  },
  {
    name: "NaN range value",
    value: {
      woman: { minAge: Number.NaN, maxAge: 38 },
      man: { minAge: 21, maxAge: 38 },
    },
  },
  {
    name: "positive infinite range value",
    value: {
      woman: { minAge: 21, maxAge: Number.POSITIVE_INFINITY },
      man: { minAge: 21, maxAge: 38 },
    },
  },
  {
    name: "negative infinite range value",
    value: {
      woman: { minAge: 21, maxAge: 38 },
      man: { minAge: Number.NEGATIVE_INFINITY, maxAge: 38 },
    },
  },
  {
    name: "reversed range",
    value: {
      woman: { minAge: 39, maxAge: 38 },
      man: { minAge: 21, maxAge: 38 },
    },
  },
  {
    name: "unsafe minimum range value",
    value: {
      woman: {
        minAge: Number.MAX_SAFE_INTEGER + 1,
        maxAge: Number.MAX_SAFE_INTEGER + 1,
      },
      man: { minAge: 21, maxAge: 38 },
    },
  },
  {
    name: "unsafe maximum range value",
    value: {
      woman: { minAge: 21, maxAge: Number.MAX_SAFE_INTEGER + 1 },
      man: { minAge: 21, maxAge: 38 },
    },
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

  it.each(INVALID_EVENT_AGE_ELIGIBILITY_CASES)(
    "rejects $name as invalid event age eligibility",
    ({ value }) => {
      const participants = [
        makeParticipant("W1", "woman"),
        makeParticipant("M1", "man"),
      ];
      const input = {
        ...makeInput(participants),
        eventAgeEligibility: value,
      } as unknown as PreEventMatchingInput;

      let thrown: unknown;
      try {
        runPreEventMatching(input);
      } catch (error) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(MatchingInputError);
      expect((thrown as MatchingInputError).code).toBe(
        "INVALID_EVENT_AGE_ELIGIBILITY",
      );
    },
  );

  it("accepts structurally valid event bands without global age limits", () => {
    const result = runPreEventMatching(
      makeInput(
        [
          makeParticipant("W1", "woman", { age: -10 }),
          makeParticipant("M1", "man", { age: 1_000 }),
        ],
        {
          eventAgeEligibility: {
            woman: { minAge: Number.MIN_SAFE_INTEGER, maxAge: -1 },
            man: { minAge: 500, maxAge: Number.MAX_SAFE_INTEGER },
          },
        },
      ),
    );

    expect(result.eligiblePairs).toHaveLength(1);
    expect(result.participantDiagnostics).toHaveLength(0);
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

  it("rejects age as a configurable deal-breaker fact", () => {
    const participants = [
      makeParticipant("W1", "woman"),
      makeParticipant("M1", "man"),
    ];
    const normalizationConfig: NormalizationConfig = {
      ...DEFAULT_NORMALIZATION_CONFIG,
      catalog: {
        ...DEFAULT_NORMALIZATION_CONFIG.catalog,
        facts: {
          ...DEFAULT_NORMALIZATION_CONFIG.catalog.facts,
          age: { kind: "number", allowedValues: [30] },
        },
      },
    };

    let thrown: unknown;
    try {
      runPreEventMatching(makeInput(participants, { normalizationConfig }));
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(MatchingInputError);
    expect((thrown as MatchingInputError).code).toBe("AGE_FACT_NOT_ALLOWED");
  });

  it("rejects age as an alias for a generic fact and deal breaker", () => {
    const normalizationConfig: NormalizationConfig = {
      ...DEFAULT_NORMALIZATION_CONFIG,
      aliases: {
        ...DEFAULT_NORMALIZATION_CONFIG.aliases,
        age: "has_children",
      },
    };
    const participant = makeParticipant("W1", "woman", {
      facts: { age: true },
      dealBreakers: [{ factKey: "age", operator: "equals", value: true }],
    });

    let thrown: unknown;
    try {
      runPreEventMatching(
        makeInput([participant, makeParticipant("M1", "man")], {
          normalizationConfig,
        }),
      );
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(MatchingInputError);
    expect((thrown as MatchingInputError).code).toBe("AGE_FACT_NOT_ALLOWED");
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

  it("accepts inclusive event-age boundaries for asymmetric gender bands", () => {
    const participants = [
      makeParticipant("W-min", "woman", { age: 25 }),
      makeParticipant("W-max", "woman", { age: 38 }),
      makeParticipant("M-min", "man", { age: 26 }),
      makeParticipant("M-max", "man", { age: 39 }),
    ];
    const result = runPreEventMatching(
      makeInput(participants, {
        eventAgeEligibility: {
          woman: { minAge: 25, maxAge: 38 },
          man: { minAge: 26, maxAge: 39 },
        },
      }),
    );

    expect(result.eligiblePairs).toHaveLength(4);
    expect(result.excludedPairs).toHaveLength(0);
    expect(
      result.eligiblePairs
        .flatMap(({ constraints }) => constraints)
        .filter(({ code }) => code === "PARTICIPANT_IN_EVENT_AGE_RANGE")
        .every(({ direction, passed }) => direction === "PAIR" && passed),
    ).toBe(true);
  });

  it("reports multiple constraints including pair-scoped event-age failures", () => {
    const woman = makeParticipant("W1", "woman", {
      age: 20,
      acceptedGenders: ["woman"],
      dealBreakers: [
        { factKey: "smoking", operator: "equals", value: "regularly" },
      ],
    });
    const man = makeParticipant("M1", "man", {
      age: 40,
      acceptedGenders: ["man"],
      facts: {
        smoking: "regularly",
        has_children: false,
        has_pets: false,
      },
    });
    const result = runPreEventMatching(
      makeInput([woman, man], {
        eventAgeEligibility: {
          woman: { minAge: 21, maxAge: 38 },
          man: { minAge: 21, maxAge: 38 },
        },
      }),
    );
    const excluded = result.excludedPairs[0];

    expect(excluded.scoringStatus).toBe("NOT_SCORED_CONSTRAINT_FAILURE");
    expect(excluded.aToBScoreBps).toBeNull();
    expect(excluded.exclusionReasons.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        "GENDER_PREFERENCE_MISMATCH",
        "PARTICIPANT_OUTSIDE_EVENT_AGE_RANGE",
        "EXPLICIT_DEAL_BREAKER",
      ]),
    );
    expect(
      excluded.exclusionReasons.filter(
        ({ code }) => code === "PARTICIPANT_OUTSIDE_EVENT_AGE_RANGE",
      ),
    ).toEqual([
      expect.objectContaining({
        direction: "PAIR",
        details: expect.objectContaining({
          participantId: "W1",
          gender: "woman",
          age: 20,
          minAge: 21,
          maxAge: 38,
        }),
      }),
      expect.objectContaining({
        direction: "PAIR",
        details: expect.objectContaining({
          participantId: "M1",
          gender: "man",
          age: 40,
          minAge: 21,
          maxAge: 38,
        }),
      }),
    ]);
  });

  it("keeps every out-of-range participant pair structurally observable", () => {
    const result = runPreEventMatching(
      makeInput(
        [
          makeParticipant("W1", "woman", { age: 20 }),
          makeParticipant("M1", "man", { age: 30 }),
          makeParticipant("M2", "man", { age: 31 }),
        ],
        {
          eventAgeEligibility: {
            woman: { minAge: 21, maxAge: 38 },
            man: { minAge: 21, maxAge: 38 },
          },
        },
      ),
    );

    expect(result.metadata.structuralPairCount).toBe(2);
    expect(result.eligiblePairs).toHaveLength(0);
    expect(result.excludedPairs).toHaveLength(2);
    expect(
      result.excludedPairs.every((pair) =>
        pair.exclusionReasons.some(
          ({ code, direction }) =>
            code === "PARTICIPANT_OUTSIDE_EVENT_AGE_RANGE" &&
            direction === "PAIR",
        ),
      ),
    ).toBe(true);
  });

  it.each([
    { name: "missing", value: undefined },
    { name: "null", value: null },
    { name: "empty string", value: "" },
    { name: "whitespace-only string", value: "   " },
    { name: "NaN", value: Number.NaN },
    { name: "positive infinity", value: Number.POSITIVE_INFINITY },
    { name: "negative infinity", value: Number.NEGATIVE_INFINITY },
    { name: "non-integer number", value: 30.5 },
    { name: "invalid string", value: "not-an-age" },
    { name: "unsafe integer number", value: Number.MAX_SAFE_INTEGER + 1 },
    { name: "unsafe integer string", value: "9007199254740993" },
  ])(
    "reports $name participant age as insufficient event-age data",
    ({ value }) => {
      const participant = {
        ...makeParticipant("W1", "woman"),
        age: value,
      } as unknown as RawParticipantInput;
      const result = runPreEventMatching(
        makeInput([participant, makeParticipant("M1", "man")]),
      );

      expect(result.metadata.structuralPairCount).toBe(1);
      expect(result.participantDiagnostics).toContainEqual(
        expect.objectContaining({ participantId: "W1", code: "INVALID_AGE" }),
      );
      expect(result.eligiblePairs).toHaveLength(0);
      expect(result.excludedPairs).toHaveLength(1);
      expect(result.excludedPairs[0]).toEqual(
        expect.objectContaining({
          aToBScoreBps: null,
          bToAScoreBps: null,
          mutualScoreBps: null,
          exclusionReasons: expect.arrayContaining([
            expect.objectContaining({
              code: "INSUFFICIENT_EVENT_AGE_DATA",
              direction: "PAIR",
              details: expect.objectContaining({ participantId: "W1" }),
            }),
          ]),
        }),
      );
      expect(result.rankings.W1.candidates).toHaveLength(0);
      expect(result.rankings.M1.candidates).toHaveLength(0);
    },
  );

  it("keeps age and age gaps out of compatibility scoring and ranking ties", () => {
    const result = runPreEventMatching(
      makeInput(
        [
          makeParticipant("W1", "woman", { age: 30 }),
          makeParticipant("M-Z", "man", { age: 30 }),
          makeParticipant("M-A", "man", { age: 60 }),
        ],
        {
          topN: 2,
          eventAgeEligibility: {
            woman: { minAge: 20, maxAge: 70 },
            man: { minAge: 20, maxAge: 70 },
          },
        },
      ),
    );
    const pairs = result.eligiblePairs.filter(
      ({ participantAId }) => participantAId === "W1",
    );

    expect(pairs).toHaveLength(2);
    expect(pairs[0].aToB.scoreBps).toBe(pairs[1].aToB.scoreBps);
    expect(pairs[0].bToA.scoreBps).toBe(pairs[1].bToA.scoreBps);
    expect(pairs[0].mutualScoreBps).toBe(pairs[1].mutualScoreBps);
    expect(pairs[0].aToB.coverageBps).toBe(pairs[1].aToB.coverageBps);
    expect(pairs[0].aToB.dimensions).toEqual(pairs[1].aToB.dimensions);
    expect(result.rankings.W1.candidates.map(({ candidateParticipantId }) =>
      candidateParticipantId)).toEqual(["M-A", "M-Z"]);
  });

  it("hashes and reports event age eligibility as run input only", () => {
    const participants = [
      makeParticipant("W1", "woman"),
      makeParticipant("M1", "man"),
    ];
    const first = runPreEventMatching(makeInput(participants));
    const secondAgeEligibility: EventAgeEligibility = {
      woman: { minAge: 21, maxAge: 44 },
      man: { minAge: 22, maxAge: 45 },
    };
    const second = runPreEventMatching(
      makeInput(participants, { eventAgeEligibility: secondAgeEligibility }),
    );

    expect(first.metadata.inputHash).not.toBe(second.metadata.inputHash);
    expect(first.metadata.configHash).toBe(second.metadata.configHash);
    expect(second.metadata.configId).toBe("phase1-default-v1");
    expect(second.metadata.eventAgeEligibility).toEqual(secondAgeEligibility);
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

  it("keeps actual deal-breaker pass and failure codes within their producer contracts", () => {
    const woman = makeParticipant("synthetic-w", "woman", {
      dealBreakers: [{ factKey: "smoking", operator: "equals", value: "regularly" }],
    });
    const clear = runPreEventMatching(makeInput([
      woman,
      makeParticipant("synthetic-m", "man", { facts: { smoking: "never" } }),
    ]));
    const passing = clear.eligiblePairs[0].constraints.find(
      ({ code }) => code === "DEAL_BREAKER_CLEAR",
    );
    expect(passing).toMatchObject({ direction: "A_TO_B", passed: true });
    expect(isMatchingConstraintCode(passing?.code)).toBe(true);
    expect(isMatchingExclusionCode(passing?.code)).toBe(false);

    const noRules = clear.eligiblePairs[0].constraints.find(
      ({ code }) => code === "NO_EXPLICIT_DEAL_BREAKERS",
    );
    expect(noRules).toMatchObject({ direction: "B_TO_A", passed: true });
    expect(isMatchingConstraintCode(noRules?.code)).toBe(true);
    expect(isMatchingExclusionCode(noRules?.code)).toBe(false);

    const blocked = runPreEventMatching(makeInput([
      woman,
      makeParticipant("synthetic-m", "man", { facts: { smoking: "regularly" } }),
    ]));
    const failing = blocked.excludedPairs[0].constraints.find(
      ({ code }) => code === "EXPLICIT_DEAL_BREAKER",
    );
    expect(failing).toMatchObject({ direction: "A_TO_B", passed: false });
    expect(isMatchingConstraintCode(failing?.code)).toBe(true);
    expect(isMatchingExclusionCode(failing?.code)).toBe(true);
    expect(blocked.excludedPairs[0].exclusionReasons).toContainEqual(
      expect.objectContaining({ code: "EXPLICIT_DEAL_BREAKER", direction: "A_TO_B" }),
    );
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

  it("validates both warning codes from actual engine emissions", () => {
    const sparseAnswers: RawQuestionnaireAnswers = {
      ...allMissingAnswers(),
      relationshipIntent: {
        self: { state: "answered", value: "long_term" },
        preference: { state: "missing" },
      },
    };
    const lowCoverage = getOnlyPair([
      makeParticipant("synthetic-w", "woman", { answers: sparseAnswers }),
      makeParticipant("synthetic-m", "man", { answers: sparseAnswers }),
    ]);
    expect(lowCoverage.warnings.map(({ code, direction }) => [code, direction])).toEqual([
      ["LOW_COVERAGE", "A_TO_B"], ["LOW_COVERAGE", "B_TO_A"],
    ]);

    const noScorable = getOnlyPair([
      makeParticipant("synthetic-w", "woman", { answers: allMissingAnswers() }),
      makeParticipant("synthetic-m", "man", { answers: allMissingAnswers() }),
    ]);
    expect(noScorable.warnings.map(({ code, direction }) => [code, direction])).toEqual([
      ["LOW_COVERAGE", "A_TO_B"], ["LOW_COVERAGE", "B_TO_A"],
      ["NO_SCORABLE_DIMENSIONS", "A_TO_B"], ["NO_SCORABLE_DIMENSIONS", "B_TO_A"],
    ]);
    for (const warning of [...lowCoverage.warnings, ...noScorable.warnings]) {
      expect(isMatchingPairWarningCode(warning.code)).toBe(true);
    }
    expect(isMatchingPairWarningCode("PRIVATE_CANARY")).toBe(false);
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
        algorithmVersion: "1.1.0",
        normalizationVersion: "1.1.0",
        questionnaireVersion: "synthetic-v2",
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

  it("exports the pre-event runtime API and producer-owned code contracts", async () => {
    const publicApi = await import("../index");

    expect(Object.keys(publicApi).sort()).toEqual([
      "ALL_DIMENSIONS",
      "DEFAULT_MATCHING_CONFIG",
      "DEFAULT_NORMALIZATION_CONFIG",
      "MATCHING_CONSTRAINT_CODES",
      "MATCHING_DIMENSION_REASON_CODES",
      "MATCHING_EXCLUSION_CODES",
      "MATCHING_NORMALIZATION_DIAGNOSTIC_CODES",
      "MATCHING_PAIR_WARNING_CODES",
      "MatchingInputError",
      "SCORED_DIMENSIONS",
      "isMatchingConstraintCode",
      "isMatchingDimensionReasonCode",
      "isMatchingExclusionCode",
      "isMatchingNormalizationDiagnosticCode",
      "isMatchingPairWarningCode",
      "isRealV1OrganizerSafeMatchingDiagnosticPath",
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

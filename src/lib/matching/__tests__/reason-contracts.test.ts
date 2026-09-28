import { describe, expect, it } from "vitest";
import {
  ALL_DIMENSIONS, DEFAULT_MATCHING_CONFIG, DEFAULT_NORMALIZATION_CONFIG,
  MATCHING_DIMENSION_REASON_CODES, isMatchingDimensionReasonCode,
  type NormalizedParticipant,
} from "../index";
import { scoreDirection } from "../scoring";
import {
  REAL_V1_SCORING_MATCHING_CONFIG, REAL_V1_SCORING_NORMALIZATION_CONFIG,
} from "../../questionnaire-matching-adapter";

type Answers = NormalizedParticipant["answers"];
type Mode = "legacy" | "real-v1-scoring";
const missing = { state: "missing" } as const;
const self = (value: string) => ({ state: "answered" as const, value });
const items = (...values: string[]) => ({ state: "answered" as const,
  items: values.map((value) => ({ value, importance: 1 as const })) });
const categorical = (value: string) => ({ self: self(value), preference: missing });

function participant(id: string, overrides: Partial<Answers>): NormalizedParticipant {
  return {
    participantId: id, eventId: "synthetic-event", questionnaireVersion: "synthetic-v2",
    gender: id === "synthetic-a" ? "woman" : "man", age: 30, status: "eligible",
    acceptedGenders: [id === "synthetic-a" ? "man" : "woman"],
    dealBreakers: [], facts: {}, normalizationValid: true,
    answers: {
      relationshipIntent: { self: missing, preference: missing },
      familyPlan: { self: missing, preference: missing },
      values: { state: "missing", items: [] },
      selfQualities: { state: "missing", values: [] },
      desiredQualities: { state: "missing", items: [] },
      lifestyle: {}, interests: { state: "missing", items: [] },
      communication: {}, profession: missing,
      ...overrides,
    },
  };
}

describe("actual scorer reasons against the producer-owned finite catalog", () => {
  it("emits every cataloged reason in its mode/dimension and no uncataloged reason", () => {
    const observed = new Map<string, Set<string>>();
    const capture = (mode: Mode, subject: Partial<Answers> = {}, candidate: Partial<Answers> = {}) => {
      const matching = mode === "legacy" ? DEFAULT_MATCHING_CONFIG : REAL_V1_SCORING_MATCHING_CONFIG;
      const normalization = mode === "legacy" ? DEFAULT_NORMALIZATION_CONFIG : REAL_V1_SCORING_NORMALIZATION_CONFIG;
      const result = scoreDirection(participant("synthetic-a", subject), participant("synthetic-b", candidate),
        matching, normalization);
      for (const dimension of result.dimensions) {
        const key = `${mode}.${dimension.dimension}`;
        const codes = observed.get(key) ?? new Set<string>();
        for (const code of dimension.reasonCodes) {
          expect(isMatchingDimensionReasonCode(dimension.dimension, mode, code)).toBe(true);
          codes.add(code);
        }
        observed.set(key, codes);
      }
    };

    for (const mode of ["legacy", "real-v1-scoring"] as const) capture(mode);

    for (const [dimension, exact, compatible, conflict] of [
      ["relationshipIntent", "marriage", "long_term", "casual"],
      ["familyPlan", "wants_children", "open_to_children", "does_not_want_children"],
    ] as const) {
      const one = (answer: Answers[typeof dimension]): Partial<Answers> => ({ [dimension]: answer });
      capture("legacy", one({ self: missing, preference: { state: "not_applicable" } }));
      capture("legacy", one({ self: missing, preference: { state: "no_preference" } }),
        one(categorical(exact)));
      capture("legacy", one(categorical(exact)));
      capture("legacy", {}, one(categorical(exact)));
      capture("legacy", one(categorical(exact)), one(categorical(exact)));
      capture("legacy", one(categorical(exact)), one(categorical(compatible)));
      capture("legacy", one(categorical(exact)), one(categorical(conflict)));
      capture("legacy", one({ self: missing, preference: {
        state: "answered", utilities: { [exact]: 10_000, [compatible]: 5_000, [conflict]: 0 },
      } }), one(categorical(compatible)));
    }

    for (const [dimension, first, second] of [
      ["values", "honesty", "growth"], ["interests", "travel", "hiking"],
    ] as const) {
      const one = (answer: Answers[typeof dimension]): Partial<Answers> => ({ [dimension]: answer });
      capture("legacy", one({ state: "not_applicable", items: [] }));
      capture("legacy", one({ state: "no_preference", items: [] }));
      capture("legacy", one({ state: "answered", items: [] }), one(items(first)));
      capture("legacy", one(items(first)), one(items(first)));
      capture("legacy", one(items(first)), one(items(second)));
    }

    const desired = (answer: Answers["desiredQualities"]): Partial<Answers> => ({ desiredQualities: answer });
    const qualities = (values: readonly string[]): Partial<Answers> => ({
      selfQualities: { state: "answered", values },
    });
    capture("legacy", desired({ state: "not_applicable", items: [] }));
    capture("legacy", desired({ state: "no_preference", items: [] }));
    capture("legacy", desired({ state: "answered", items: [] }), qualities(["calm"]));
    capture("legacy", desired(items("calm")), qualities(["calm"]));
    capture("legacy", desired(items("calm")), qualities(["ambitious"]));

    for (const dimension of ["lifestyle", "communication"] as const) {
      const key = dimension === "lifestyle"
        ? DEFAULT_NORMALIZATION_CONFIG.catalog.lifestyleKeys[0]
        : DEFAULT_NORMALIZATION_CONFIG.catalog.communicationKeys[0];
      const one = (selfState: Answers[typeof dimension][string]["self"],
        preference: Answers[typeof dimension][string]["preference"]): Partial<Answers> => ({
        [dimension]: { [key]: { self: selfState, preference } },
      });
      capture("legacy", one(missing, { state: "not_applicable" }));
      capture("legacy", one(missing, { state: "no_preference" }), one({ state: "answered", value: 3 }, missing));
      capture("legacy", one({ state: "answered", value: 3 }, { state: "answered", min: 2, max: 4 }));
      capture("legacy", one(missing, missing), one({ state: "answered", value: 3 }, missing));
      capture("legacy", one(missing, { state: "answered", min: 2, max: 4 }),
        one({ state: "answered", value: 3 }, missing));
      capture("legacy", one(missing, { state: "answered", min: 2, max: 4 }),
        one({ state: "answered", value: 5 }, missing));
    }

    capture("real-v1-scoring", { relationshipIntent: categorical("serious") },
      { relationshipIntent: categorical("serious") });
    capture("real-v1-scoring", { relationshipIntent: categorical("not_sure") },
      { relationshipIntent: categorical("serious") });
    capture("real-v1-scoring", { relationshipIntent: categorical("serious") },
      { relationshipIntent: categorical("casual_flirt") });
    capture("real-v1-scoring", { values: items("trust") }, { values: items("trust") });
    capture("real-v1-scoring", { values: items("trust") }, { values: items("support") });
    capture("real-v1-scoring", { values: items("trust", "support") }, { values: items("trust") });

    const family = (childrenPlan?: string, marriageView?: string): Partial<Answers> => ({
      familyFuture: { childrenPlan: childrenPlan ? self(childrenPlan) : missing,
        marriageView: marriageView ? self(marriageView) : missing },
    });
    capture("real-v1-scoring", family("within_3_years", "want_marriage"),
      family("within_3_years", "want_marriage"));
    capture("real-v1-scoring", family("within_3_years", "want_marriage"),
      family("someday_not_soon", "open_to_marriage"));
    capture("real-v1-scoring", family("not_sure"), family("within_3_years"));
    capture("real-v1-scoring", family("do_not_want"), family("within_3_years"));

    const lifestyle = (socialStyle?: string, dateStyle?: string, holidayStyle?: string): Partial<Answers> => ({
      lifestyleCategories: { socialStyle: socialStyle ? self(socialStyle) : missing,
        dateStyle: dateStyle ? self(dateStyle) : missing,
        holidayStyle: holidayStyle ? self(holidayStyle) : missing },
    });
    capture("real-v1-scoring", lifestyle("extrovert", "restaurant_dinner", "relaxing_on_beach"),
      lifestyle("extrovert", "restaurant_dinner", "relaxing_on_beach"));
    capture("real-v1-scoring", lifestyle("middle", "restaurant_dinner", "relaxing_on_beach"),
      lifestyle("extrovert", "club_together", "mountains_hiking"));
    capture("real-v1-scoring", lifestyle("extrovert"), lifestyle("introvert"));

    capture("real-v1-scoring", desired({ state: "not_applicable", items: [] }));
    capture("real-v1-scoring", desired({ state: "no_preference", items: [] }));
    capture("real-v1-scoring", desired({ state: "answered", items: [] }), qualities(["calm"]));
    capture("real-v1-scoring", desired(items("calm")), qualities(["calm"]));
    capture("real-v1-scoring", desired(items("calm")), qualities(["ambitious"]));

    for (const mode of ["legacy", "real-v1-scoring"] as const) {
      for (const dimension of ALL_DIMENSIONS) {
        expect([...observed.get(`${mode}.${dimension}`) ?? []].sort()).toEqual(
          [...MATCHING_DIMENSION_REASON_CODES[mode][dimension]].sort(),
        );
      }
    }
    expect(isMatchingDimensionReasonCode("familyPlan", "real-v1-scoring", "VALUES_ALL_SHARED")).toBe(false);
    expect(isMatchingDimensionReasonCode("relationshipIntent", "legacy", "SOCIAL_STYLE_SAME")).toBe(false);
    expect(isMatchingDimensionReasonCode("values", "legacy", "VALUES_ALL_SHARED")).toBe(false);
    expect(isMatchingDimensionReasonCode("values", "real-v1-scoring", "PRIVATE_CANARY")).toBe(false);
  });
});

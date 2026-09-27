import {
  CHILDREN_PLAN_LABELS,
  DATE_STYLE_LABELS,
  HOLIDAY_STYLE_LABELS,
  MARRIAGE_VIEW_LABELS,
  REAL_QUESTIONNAIRE_SCHEMA_VERSION,
  RELATIONSHIP_INTENTION_LABELS,
  RELATIONSHIP_VALUE_LABELS,
  SOCIAL_STYLE_LABELS,
} from "../questionnaire";
import {
  DEFAULT_MATCHING_CONFIG,
  DEFAULT_NORMALIZATION_CONFIG,
} from "../matching/config";
import type { MatchingConfig, NormalizationConfig } from "../matching/types";
import { deepFreeze, uniqueSorted } from "../matching/utils";

/** The exact qualities shared by real-v1 Q13 and Q17. */
export const REAL_V1_SHARED_QUALITIES = deepFreeze([
  "ambitious",
  "calm",
  "caring",
  "confident",
  "good_looking",
  "good_person",
  "intelligent",
  "mysterious",
] as const);

export const REAL_V1_SAFE_NORMALIZATION_CONFIG: NormalizationConfig = deepFreeze({
  version: DEFAULT_NORMALIZATION_CONFIG.version,
  questionnaireVersion: REAL_QUESTIONNAIRE_SCHEMA_VERSION,
  aliases: {},
  catalog: {
    relationshipIntents: [],
    familyPlans: [],
    values: [],
    qualities: [...REAL_V1_SHARED_QUALITIES],
    interests: [],
    // Current engine validation requires nonempty scale catalogs. No adapter
    // participant answers are emitted for either of these dimensions.
    lifestyleKeys: [...DEFAULT_NORMALIZATION_CONFIG.catalog.lifestyleKeys],
    communicationKeys: [
      ...DEFAULT_NORMALIZATION_CONFIG.catalog.communicationKeys,
    ],
    facts: {},
  },
});

export const REAL_V1_SAFE_MATCHING_CONFIG: MatchingConfig = deepFreeze({
  configId: "phase1-real-v1-safe-v1",
  algorithmVersion: DEFAULT_MATCHING_CONFIG.algorithmVersion,
  lowCoverageThresholdBps: DEFAULT_MATCHING_CONFIG.lowCoverageThresholdBps,
  weights: { ...DEFAULT_MATCHING_CONFIG.weights },
  relationshipIntentMatrix: {},
  familyPlanMatrix: {},
});

const tokens = (labels: Readonly<Record<string, string>>): string[] =>
  uniqueSorted(Object.values(labels));

const dateStyles = tokens(DATE_STYLE_LABELS);
const holidayStyles = tokens(HOLIDAY_STYLE_LABELS);
const sameDifferentMatrix = (values: readonly string[]) =>
  Object.fromEntries(values.map((left) => [left, Object.fromEntries(
    values.map((right) => [right, left === right ? 10_000 : 6_500]),
  )]));

/** Opt-in approved business contract; the historical safe config remains unchanged. */
export const REAL_V1_SCORING_NORMALIZATION_CONFIG: NormalizationConfig = deepFreeze({
  scoringMode: "real-v1-scoring",
  version: "1.2.0",
  questionnaireVersion: REAL_QUESTIONNAIRE_SCHEMA_VERSION,
  aliases: {},
  catalog: {
    relationshipIntents: tokens(RELATIONSHIP_INTENTION_LABELS),
    familyPlans: [],
    values: tokens(RELATIONSHIP_VALUE_LABELS),
    qualities: [...REAL_V1_SHARED_QUALITIES],
    interests: [],
    lifestyleKeys: [...DEFAULT_NORMALIZATION_CONFIG.catalog.lifestyleKeys],
    communicationKeys: [...DEFAULT_NORMALIZATION_CONFIG.catalog.communicationKeys],
    facts: {},
    familyFutureCategories: {
      childrenPlan: tokens(CHILDREN_PLAN_LABELS),
      marriageView: tokens(MARRIAGE_VIEW_LABELS),
    },
    lifestyleCategories: {
      socialStyle: tokens(SOCIAL_STYLE_LABELS),
      dateStyle: dateStyles,
      holidayStyle: holidayStyles,
    },
  },
});

export const REAL_V1_SCORING_MATCHING_CONFIG: MatchingConfig = deepFreeze({
  scoringMode: "real-v1-scoring",
  configId: "phase1-real-v1-scoring-v1",
  algorithmVersion: "1.2.0",
  lowCoverageThresholdBps: DEFAULT_MATCHING_CONFIG.lowCoverageThresholdBps,
  weights: { ...DEFAULT_MATCHING_CONFIG.weights },
  relationshipIntentMatrix: {
    serious: { serious: 10_000, casual_flirt: 0, not_sure: 5_000 },
    casual_flirt: { serious: 0, casual_flirt: 10_000, not_sure: 5_000 },
    not_sure: { serious: 5_000, casual_flirt: 5_000, not_sure: 6_000 },
  },
  familyPlanMatrix: {},
  realV1Scoring: {
    valuesMetric: "sorensen-dice",
    familyFuture: {
      subweightsBps: { childrenPlan: 7_000, marriageView: 3_000 },
      matrices: {
        childrenPlan: {
          within_3_years: { within_3_years: 10_000, someday_not_soon: 4_500, not_sure: 3_500, do_not_want: 0 },
          someday_not_soon: { within_3_years: 4_500, someday_not_soon: 10_000, not_sure: 6_500, do_not_want: 1_000 },
          not_sure: { within_3_years: 3_500, someday_not_soon: 6_500, not_sure: 7_000, do_not_want: 4_000 },
          do_not_want: { within_3_years: 0, someday_not_soon: 1_000, not_sure: 4_000, do_not_want: 10_000 },
        },
        marriageView: {
          want_marriage: { want_marriage: 10_000, open_to_marriage: 9_000, marriage_not_necessary: 6_000 },
          open_to_marriage: { want_marriage: 9_000, open_to_marriage: 10_000, marriage_not_necessary: 8_000 },
          marriage_not_necessary: { want_marriage: 6_000, open_to_marriage: 8_000, marriage_not_necessary: 10_000 },
        },
      },
    },
    lifestyle: {
      subweightsBps: { socialStyle: 4_000, dateStyle: 3_000, holidayStyle: 3_000 },
      matrices: {
        socialStyle: {
          extrovert: { extrovert: 10_000, middle: 8_000, introvert: 6_500 },
          middle: { extrovert: 8_000, middle: 10_000, introvert: 8_000 },
          introvert: { extrovert: 6_500, middle: 8_000, introvert: 10_000 },
        },
        dateStyle: sameDifferentMatrix(dateStyles),
        holidayStyle: sameDifferentMatrix(holidayStyles),
      },
    },
  },
});

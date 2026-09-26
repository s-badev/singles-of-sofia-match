import { REAL_QUESTIONNAIRE_SCHEMA_VERSION } from "../questionnaire";
import {
  DEFAULT_MATCHING_CONFIG,
  DEFAULT_NORMALIZATION_CONFIG,
} from "../matching/config";
import type { MatchingConfig, NormalizationConfig } from "../matching/types";
import { deepFreeze } from "../matching/utils";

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

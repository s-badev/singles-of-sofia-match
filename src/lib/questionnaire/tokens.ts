export const REAL_QUESTIONNAIRE_SCHEMA_VERSION = "real-v1" as const;

export const GENDER_LABELS = Object.freeze({
  Man: "man",
  Woman: "woman",
} as const);

export const RELATIONSHIP_INTENTION_LABELS = Object.freeze({
  "Serious relationship": "serious",
  "Casual / Flirt": "casual_flirt",
  "I am not sure yet": "not_sure",
} as const);

export const RELATIONSHIP_VALUE_LABELS = Object.freeze({
  "Good communication": "good_communication",
  Trust: "trust",
  "Fun together": "fun_together",
  "Shared values and goals": "shared_values_and_goals",
  Attraction: "attraction",
  Support: "support",
  Independence: "independence",
} as const);

export const DESIRED_PARTNER_QUALITY_LABELS = Object.freeze({
  "Good looking": "good_looking",
  Confidence: "confident",
  Intelligent: "intelligent",
  "Has a sense of humor": "sense_of_humor",
  "Is a good person": "good_person",
  Care: "caring",
  Ambition: "ambitious",
  Calm: "calm",
  Mysterious: "mysterious",
} as const);

export const SOCIAL_STYLE_LABELS = Object.freeze({
  Extrovert: "extrovert",
  Introvert: "introvert",
  "Something in the middle": "middle",
} as const);

export const CHILDREN_PLAN_LABELS = Object.freeze({
  "Within next 3 years": "within_3_years",
  "Someday, but not soon": "someday_not_soon",
  "Not sure": "not_sure",
  "Don't want kids": "do_not_want",
  "Don’t want kids": "do_not_want",
} as const);

export const AFFECTION_EXPRESSION_LABELS = Object.freeze({
  "With words": "with_words",
  "Physical touch": "physical_touch",
  "With actions": "with_actions",
  "Quality time": "quality_time",
} as const);

export const SELF_DESCRIBED_QUALITY_LABELS = Object.freeze({
  Fun: "fun",
  "Good person": "good_person",
  Confident: "confident",
  Caring: "caring",
  "Good looking": "good_looking",
  Calm: "calm",
  Mysterious: "mysterious",
  Ambitious: "ambitious",
  Intelligent: "intelligent",
} as const);

export const RED_FLAG_LABELS = Object.freeze({
  "Lack of respect": "lack_of_respect",
  "Lack of responsibility": "lack_of_responsibility",
  "Lack of ambition": "lack_of_ambition",
  "Jealousy / controlling": "jealousy_controlling",
  Messy: "messy",
} as const);

export const DATE_STYLE_LABELS = Object.freeze({
  "Cozy dinner & conversation in front of TV":
    "cozy_dinner_tv_conversation",
  "Dinner at a restaurant": "restaurant_dinner",
  "Going to a club together": "club_together",
  "Cultural event": "cultural_event",
} as const);

export const HOLIDAY_STYLE_LABELS = Object.freeze({
  "Relaxing on the beach": "relaxing_on_beach",
  "Mountains / hiking": "mountains_hiking",
  "Exploring cities": "exploring_cities",
  "Staying home with family / friends": "home_with_family_friends",
} as const);

export const MARRIAGE_VIEW_LABELS = Object.freeze({
  "Believe in it and want it": "want_marriage",
  "Open to it if it happens": "open_to_marriage",
  "Don't think it's necessary": "marriage_not_necessary",
  "Don’t think it’s necessary": "marriage_not_necessary",
} as const);

export type GenderToken =
  (typeof GENDER_LABELS)[keyof typeof GENDER_LABELS];
export type RelationshipIntentionToken =
  (typeof RELATIONSHIP_INTENTION_LABELS)[keyof typeof RELATIONSHIP_INTENTION_LABELS];
export type RelationshipValueToken =
  (typeof RELATIONSHIP_VALUE_LABELS)[keyof typeof RELATIONSHIP_VALUE_LABELS];
export type DesiredPartnerQualityToken =
  (typeof DESIRED_PARTNER_QUALITY_LABELS)[keyof typeof DESIRED_PARTNER_QUALITY_LABELS];
export type SocialStyleToken =
  (typeof SOCIAL_STYLE_LABELS)[keyof typeof SOCIAL_STYLE_LABELS];
export type ChildrenPlanToken =
  (typeof CHILDREN_PLAN_LABELS)[keyof typeof CHILDREN_PLAN_LABELS];
export type AffectionExpressionToken =
  (typeof AFFECTION_EXPRESSION_LABELS)[keyof typeof AFFECTION_EXPRESSION_LABELS];
export type SelfDescribedQualityToken =
  (typeof SELF_DESCRIBED_QUALITY_LABELS)[keyof typeof SELF_DESCRIBED_QUALITY_LABELS];
export type RedFlagToken =
  (typeof RED_FLAG_LABELS)[keyof typeof RED_FLAG_LABELS];
export type DateStyleToken =
  (typeof DATE_STYLE_LABELS)[keyof typeof DATE_STYLE_LABELS];
export type HolidayStyleToken =
  (typeof HOLIDAY_STYLE_LABELS)[keyof typeof HOLIDAY_STYLE_LABELS];
export type MarriageViewToken =
  (typeof MARRIAGE_VIEW_LABELS)[keyof typeof MARRIAGE_VIEW_LABELS];

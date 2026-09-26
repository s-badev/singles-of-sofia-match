export const REAL_QUESTIONNAIRE_SCHEMA_VERSION = "real-v1" as const;

export const GENDER_LABELS = Object.freeze({
  "Мъж | Men": "man",
  "Жена | Women": "woman",
  // Legacy English compatibility aliases.
  Man: "man",
  Woman: "woman",
} as const);

export const RELATIONSHIP_INTENTION_LABELS = Object.freeze({
  "Сериозна връзка | Serious relationship 💕": "serious",
  "По-неангажираща връзка | Casual/ Flirt🙂": "casual_flirt",
  "Все още не знам | I am not sure yet": "not_sure",
  // Legacy English compatibility aliases.
  "Serious relationship": "serious",
  "Casual / Flirt": "casual_flirt",
  "I am not sure yet": "not_sure",
} as const);

export const RELATIONSHIP_VALUE_LABELS = Object.freeze({
  "Добра комуникация | Good communication": "good_communication",
  "Доверие | Trust": "trust",
  "Забавление | Fun together": "fun_together",
  "Споделени ценности и цели | Shared values and goals":
    "shared_values_and_goals",
  "Привличане | Attraction": "attraction",
  "Подкрепа | Support": "support",
  "Свобода | Independence": "independence",
  // Legacy English compatibility aliases.
  "Good communication": "good_communication",
  Trust: "trust",
  "Fun together": "fun_together",
  "Shared values and goals": "shared_values_and_goals",
  Attraction: "attraction",
  Support: "support",
  Independence: "independence",
} as const);

export const DESIRED_PARTNER_QUALITY_LABELS = Object.freeze({
  "Визия|Добър външен вид": "good_looking",
  "Увереност| Confidence": "confident",
  "Интелигентност| Intelligent": "intelligent",
  "Чуство за хумор | Has a sense of humor": "sense_of_humor",
  "Доброта | Is a good person": "good_person",
  "Грижа | Care": "caring",
  "Амбиция | Ambition": "ambitious",
  "Спокойствие | To be Calm": "calm",
  "Мистерия/Загадачност | Mysterious": "mysterious",
  // Legacy English compatibility aliases.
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
  "Екстроверт | Extrovert": "extrovert",
  "Интроверт | Introvert": "introvert",
  "Нещо средно между интроверт и екстроверт | Something in the middle":
    "middle",
  // Legacy English compatibility aliases.
  Extrovert: "extrovert",
  Introvert: "introvert",
  "Something in the middle": "middle",
} as const);

export const CHILDREN_PLAN_LABELS = Object.freeze({
  "Искам деца в следващите 3 години | Within the next 3 years":
    "within_3_years",
  "Някой ден, но не скоро | Someday, but not soon": "someday_not_soon",
  "Не съм сигурен | Not sure": "not_sure",
  "Не искам | Don’t want kids": "do_not_want",
  // Legacy English compatibility aliases.
  "Within next 3 years": "within_3_years",
  "Someday, but not soon": "someday_not_soon",
  "Not sure": "not_sure",
  "Don't want kids": "do_not_want",
  "Don’t want kids": "do_not_want",
} as const);

export const AFFECTION_EXPRESSION_LABELS = Object.freeze({
  "С думи | With words": "with_words",
  "С докосване | Physical touch": "physical_touch",
  "С действия | With actions": "with_actions",
  "С време | Quality time": "quality_time",
  // Legacy English compatibility aliases.
  "With words": "with_words",
  "Physical touch": "physical_touch",
  "With actions": "with_actions",
  "Quality time": "quality_time",
} as const);

export const SELF_DESCRIBED_QUALITY_LABELS = Object.freeze({
  "Забавен| Fun": "fun",
  "Добър| Good person": "good_person",
  "Уверен| Confident": "confident",
  "Грижовен | Caring": "caring",
  "Хубавица/Хубавец | Good looking": "good_looking",
  "Спокоен | Calm": "calm",
  "Загадачен/Загадъчна| Mysterious": "mysterious",
  Амбициозен: "ambitious",
  "Интелигентен| Intelligent": "intelligent",
  // Legacy English compatibility aliases.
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
  "Не уважава мнението ми | Lack of respect": "lack_of_respect",
  "Липса на отговорност | Lack of responsibility":
    "lack_of_responsibility",
  "Липса на амбиция | Lack of ambition": "lack_of_ambition",
  "Ревност/контрол | Jealousy/controlling": "jealousy_controlling",
  "Неподреден| Messy": "messy",
  // Legacy English compatibility aliases.
  "Lack of respect": "lack_of_respect",
  "Lack of responsibility": "lack_of_responsibility",
  "Lack of ambition": "lack_of_ambition",
  "Jealousy / controlling": "jealousy_controlling",
  Messy: "messy",
} as const);

export const DATE_STYLE_LABELS = Object.freeze({
  "Уютна вечер вкъщи пред телевизора | Cozy dinner & conversation in front of the TV":
    "cozy_dinner_tv_conversation",
  "Вечеря на ресторант | Dinner at a restaurant": "restaurant_dinner",
  "Излизане на клуб заедно | Going to a club together": "club_together",
  "Културно мероприятие | Cultural event": "cultural_event",
  // Legacy English compatibility aliases.
  "Cozy dinner & conversation in front of TV":
    "cozy_dinner_tv_conversation",
  "Dinner at a restaurant": "restaurant_dinner",
  "Going to a club together": "club_together",
  "Cultural event": "cultural_event",
} as const);

export const HOLIDAY_STYLE_LABELS = Object.freeze({
  "На плажа | Relaxing on the beach": "relaxing_on_beach",
  "В планината | In the mountains / hiking": "mountains_hiking",
  "В градска среда | Exploring cities": "exploring_cities",
  "У дома, с близки | Staying home with family/friends":
    "home_with_family_friends",
  // Legacy English compatibility aliases.
  "Relaxing on the beach": "relaxing_on_beach",
  "Mountains / hiking": "mountains_hiking",
  "Exploring cities": "exploring_cities",
  "Staying home with family / friends": "home_with_family_friends",
} as const);

export const MARRIAGE_VIEW_LABELS = Object.freeze({
  "Вярвам в него и го искам | I believe in it and want it": "want_marriage",
  "Отворен/а съм, ако се случи | Open to it, if it happens":
    "open_to_marriage",
  "Не смятам, че е нужно | Don’t think it’s necessary":
    "marriage_not_necessary",
  // Legacy English compatibility aliases.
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

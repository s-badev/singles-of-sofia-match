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
    name: "Синтетичен участник",
    email: "synthetic.person@example.test",
    socialHandle: "@synthetic-person",
    gender: "Жена | Women",
    age: 30,
    height: 170,
    ...overrides,
  };
}

function completeResponse(): RawRealQuestionnaireResponse {
  return requiredResponse({
    name: "  Синтетичен участник  ",
    email: "  synthetic.person@example.test  ",
    socialHandle: "  @synthetic-person  ",
    age: "30",
    height: "170",
    threeWordDescription: "  любопитен внимателен спокоен  ",
    profession: "  синтетична професия  ",
    hobbies: "  пътувания и книги  ",
    relationshipIntention: "Сериозна връзка | Serious relationship 💕",
    sharedInterestsImportance: "7",
    relationshipValues: [
      "Доверие | Trust",
      "Добра комуникация | Good communication",
    ],
    desiredPartnerQualities: [
      "Мистерия/Загадачност | Mysterious",
      "Увереност| Confidence",
      "Визия|Добър външен вид",
    ],
    socialStyle:
      "Нещо средно между интроверт и екстроверт | Something in the middle",
    childrenPlan: "Някой ден, но не скоро | Someday, but not soon",
    affectionExpression: "С време | Quality time",
    selfDescribedQualities: [
      "Интелигентен| Intelligent",
      "Забавен| Fun",
      "Добър| Good person",
    ],
    biggestRedFlag: "Не уважава мнението ми | Lack of respect",
    perfectDateNight: "Културно мероприятие | Cultural event",
    holidayPreference: "В планината | In the mountains / hiking",
    marriageView:
      "Отворен/а съм, ако се случи | Open to it, if it happens",
  });
}

function diagnosticCodes(result: RealQuestionnaireNormalizationResult) {
  return result.diagnostics.map(({ code }) => code);
}

type StructuredField =
  | "gender"
  | "relationshipIntention"
  | "relationshipValues"
  | "desiredPartnerQualities"
  | "socialStyle"
  | "childrenPlan"
  | "affectionExpression"
  | "selfDescribedQualities"
  | "biggestRedFlag"
  | "perfectDateNight"
  | "holidayPreference"
  | "marriageView";

interface StructuredLabelContract {
  readonly question: string;
  readonly rawField: StructuredField;
  readonly kind: "single" | "multi";
  readonly label: string;
  readonly token: string;
}

const PRODUCTION_LABEL_CONTRACT = [
  { question: "Q4", rawField: "gender", kind: "single", label: "Мъж | Men", token: "man" },
  { question: "Q4", rawField: "gender", kind: "single", label: "Жена | Women", token: "woman" },
  { question: "Q10", rawField: "relationshipIntention", kind: "single", label: "Сериозна връзка | Serious relationship 💕", token: "serious" },
  { question: "Q10", rawField: "relationshipIntention", kind: "single", label: "По-неангажираща връзка | Casual/ Flirt🙂", token: "casual_flirt" },
  { question: "Q10", rawField: "relationshipIntention", kind: "single", label: "Все още не знам | I am not sure yet", token: "not_sure" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Добра комуникация | Good communication", token: "good_communication" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Доверие | Trust", token: "trust" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Забавление | Fun together", token: "fun_together" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Споделени ценности и цели | Shared values and goals", token: "shared_values_and_goals" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Привличане | Attraction", token: "attraction" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Подкрепа | Support", token: "support" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Свобода | Independence", token: "independence" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Визия|Добър външен вид", token: "good_looking" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Увереност| Confidence", token: "confident" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Интелигентност| Intelligent", token: "intelligent" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Чуство за хумор | Has a sense of humor", token: "sense_of_humor" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Доброта | Is a good person", token: "good_person" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Грижа | Care", token: "caring" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Амбиция | Ambition", token: "ambitious" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Спокойствие | To be Calm", token: "calm" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Мистерия/Загадачност | Mysterious", token: "mysterious" },
  { question: "Q14", rawField: "socialStyle", kind: "single", label: "Екстроверт | Extrovert", token: "extrovert" },
  { question: "Q14", rawField: "socialStyle", kind: "single", label: "Интроверт | Introvert", token: "introvert" },
  { question: "Q14", rawField: "socialStyle", kind: "single", label: "Нещо средно между интроверт и екстроверт | Something in the middle", token: "middle" },
  { question: "Q15", rawField: "childrenPlan", kind: "single", label: "Искам деца в следващите 3 години | Within the next 3 years", token: "within_3_years" },
  { question: "Q15", rawField: "childrenPlan", kind: "single", label: "Някой ден, но не скоро | Someday, but not soon", token: "someday_not_soon" },
  { question: "Q15", rawField: "childrenPlan", kind: "single", label: "Не съм сигурен | Not sure", token: "not_sure" },
  { question: "Q15", rawField: "childrenPlan", kind: "single", label: "Не искам | Don’t want kids", token: "do_not_want" },
  { question: "Q16", rawField: "affectionExpression", kind: "single", label: "С думи | With words", token: "with_words" },
  { question: "Q16", rawField: "affectionExpression", kind: "single", label: "С докосване | Physical touch", token: "physical_touch" },
  { question: "Q16", rawField: "affectionExpression", kind: "single", label: "С действия | With actions", token: "with_actions" },
  { question: "Q16", rawField: "affectionExpression", kind: "single", label: "С време | Quality time", token: "quality_time" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Забавен| Fun", token: "fun" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Добър| Good person", token: "good_person" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Уверен| Confident", token: "confident" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Грижовен | Caring", token: "caring" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Хубавица/Хубавец | Good looking", token: "good_looking" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Спокоен | Calm", token: "calm" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Загадачен/Загадъчна| Mysterious", token: "mysterious" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Амбициозен", token: "ambitious" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Интелигентен| Intelligent", token: "intelligent" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Не уважава мнението ми | Lack of respect", token: "lack_of_respect" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Липса на отговорност | Lack of responsibility", token: "lack_of_responsibility" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Липса на амбиция | Lack of ambition", token: "lack_of_ambition" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Ревност/контрол | Jealousy/controlling", token: "jealousy_controlling" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Неподреден| Messy", token: "messy" },
  { question: "Q19", rawField: "perfectDateNight", kind: "single", label: "Уютна вечер вкъщи пред телевизора | Cozy dinner & conversation in front of the TV", token: "cozy_dinner_tv_conversation" },
  { question: "Q19", rawField: "perfectDateNight", kind: "single", label: "Вечеря на ресторант | Dinner at a restaurant", token: "restaurant_dinner" },
  { question: "Q19", rawField: "perfectDateNight", kind: "single", label: "Излизане на клуб заедно | Going to a club together", token: "club_together" },
  { question: "Q19", rawField: "perfectDateNight", kind: "single", label: "Културно мероприятие | Cultural event", token: "cultural_event" },
  { question: "Q20", rawField: "holidayPreference", kind: "single", label: "На плажа | Relaxing on the beach", token: "relaxing_on_beach" },
  { question: "Q20", rawField: "holidayPreference", kind: "single", label: "В планината | In the mountains / hiking", token: "mountains_hiking" },
  { question: "Q20", rawField: "holidayPreference", kind: "single", label: "В градска среда | Exploring cities", token: "exploring_cities" },
  { question: "Q20", rawField: "holidayPreference", kind: "single", label: "У дома, с близки | Staying home with family/friends", token: "home_with_family_friends" },
  { question: "Q21", rawField: "marriageView", kind: "single", label: "Вярвам в него и го искам | I believe in it and want it", token: "want_marriage" },
  { question: "Q21", rawField: "marriageView", kind: "single", label: "Отворен/а съм, ако се случи | Open to it, if it happens", token: "open_to_marriage" },
  { question: "Q21", rawField: "marriageView", kind: "single", label: "Не смятам, че е нужно | Don’t think it’s necessary", token: "marriage_not_necessary" },
] as const satisfies readonly StructuredLabelContract[];

const ENGLISH_COMPATIBILITY_CONTRACT = [
  { question: "Q4", rawField: "gender", kind: "single", label: "Man", token: "man" },
  { question: "Q4", rawField: "gender", kind: "single", label: "Woman", token: "woman" },
  { question: "Q10", rawField: "relationshipIntention", kind: "single", label: "Serious relationship", token: "serious" },
  { question: "Q10", rawField: "relationshipIntention", kind: "single", label: "Casual / Flirt", token: "casual_flirt" },
  { question: "Q10", rawField: "relationshipIntention", kind: "single", label: "I am not sure yet", token: "not_sure" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Good communication", token: "good_communication" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Trust", token: "trust" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Fun together", token: "fun_together" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Shared values and goals", token: "shared_values_and_goals" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Attraction", token: "attraction" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Support", token: "support" },
  { question: "Q12", rawField: "relationshipValues", kind: "multi", label: "Independence", token: "independence" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Good looking", token: "good_looking" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Confidence", token: "confident" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Intelligent", token: "intelligent" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Has a sense of humor", token: "sense_of_humor" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Is a good person", token: "good_person" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Care", token: "caring" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Ambition", token: "ambitious" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Calm", token: "calm" },
  { question: "Q13", rawField: "desiredPartnerQualities", kind: "multi", label: "Mysterious", token: "mysterious" },
  { question: "Q14", rawField: "socialStyle", kind: "single", label: "Extrovert", token: "extrovert" },
  { question: "Q14", rawField: "socialStyle", kind: "single", label: "Introvert", token: "introvert" },
  { question: "Q14", rawField: "socialStyle", kind: "single", label: "Something in the middle", token: "middle" },
  { question: "Q15", rawField: "childrenPlan", kind: "single", label: "Within next 3 years", token: "within_3_years" },
  { question: "Q15", rawField: "childrenPlan", kind: "single", label: "Someday, but not soon", token: "someday_not_soon" },
  { question: "Q15", rawField: "childrenPlan", kind: "single", label: "Not sure", token: "not_sure" },
  { question: "Q15", rawField: "childrenPlan", kind: "single", label: "Don't want kids", token: "do_not_want" },
  { question: "Q15", rawField: "childrenPlan", kind: "single", label: "Don’t want kids", token: "do_not_want" },
  { question: "Q16", rawField: "affectionExpression", kind: "single", label: "With words", token: "with_words" },
  { question: "Q16", rawField: "affectionExpression", kind: "single", label: "Physical touch", token: "physical_touch" },
  { question: "Q16", rawField: "affectionExpression", kind: "single", label: "With actions", token: "with_actions" },
  { question: "Q16", rawField: "affectionExpression", kind: "single", label: "Quality time", token: "quality_time" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Fun", token: "fun" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Good person", token: "good_person" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Confident", token: "confident" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Caring", token: "caring" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Good looking", token: "good_looking" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Calm", token: "calm" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Mysterious", token: "mysterious" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Ambitious", token: "ambitious" },
  { question: "Q17", rawField: "selfDescribedQualities", kind: "multi", label: "Intelligent", token: "intelligent" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Lack of respect", token: "lack_of_respect" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Lack of responsibility", token: "lack_of_responsibility" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Lack of ambition", token: "lack_of_ambition" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Jealousy / controlling", token: "jealousy_controlling" },
  { question: "Q18", rawField: "biggestRedFlag", kind: "single", label: "Messy", token: "messy" },
  { question: "Q19", rawField: "perfectDateNight", kind: "single", label: "Cozy dinner & conversation in front of TV", token: "cozy_dinner_tv_conversation" },
  { question: "Q19", rawField: "perfectDateNight", kind: "single", label: "Dinner at a restaurant", token: "restaurant_dinner" },
  { question: "Q19", rawField: "perfectDateNight", kind: "single", label: "Going to a club together", token: "club_together" },
  { question: "Q19", rawField: "perfectDateNight", kind: "single", label: "Cultural event", token: "cultural_event" },
  { question: "Q20", rawField: "holidayPreference", kind: "single", label: "Relaxing on the beach", token: "relaxing_on_beach" },
  { question: "Q20", rawField: "holidayPreference", kind: "single", label: "Mountains / hiking", token: "mountains_hiking" },
  { question: "Q20", rawField: "holidayPreference", kind: "single", label: "Exploring cities", token: "exploring_cities" },
  { question: "Q20", rawField: "holidayPreference", kind: "single", label: "Staying home with family / friends", token: "home_with_family_friends" },
  { question: "Q21", rawField: "marriageView", kind: "single", label: "Believe in it and want it", token: "want_marriage" },
  { question: "Q21", rawField: "marriageView", kind: "single", label: "Open to it if it happens", token: "open_to_marriage" },
  { question: "Q21", rawField: "marriageView", kind: "single", label: "Don't think it's necessary", token: "marriage_not_necessary" },
  { question: "Q21", rawField: "marriageView", kind: "single", label: "Don’t think it’s necessary", token: "marriage_not_necessary" },
] as const satisfies readonly StructuredLabelContract[];

const RUNTIME_LOOKUP_TABLES: Readonly<
  Record<StructuredField, Readonly<Record<string, string>>>
> = {
  gender: GENDER_LABELS,
  relationshipIntention: RELATIONSHIP_INTENTION_LABELS,
  relationshipValues: RELATIONSHIP_VALUE_LABELS,
  desiredPartnerQualities: DESIRED_PARTNER_QUALITY_LABELS,
  socialStyle: SOCIAL_STYLE_LABELS,
  childrenPlan: CHILDREN_PLAN_LABELS,
  affectionExpression: AFFECTION_EXPRESSION_LABELS,
  selfDescribedQualities: SELF_DESCRIBED_QUALITY_LABELS,
  biggestRedFlag: RED_FLAG_LABELS,
  perfectDateNight: DATE_STYLE_LABELS,
  holidayPreference: HOLIDAY_STYLE_LABELS,
  marriageView: MARRIAGE_VIEW_LABELS,
};

function normalizeContractCase(testCase: StructuredLabelContract) {
  const value = testCase.kind === "multi" ? [testCase.label] : testCase.label;
  return normalizeRealQuestionnaire(
    requiredResponse({ [testCase.rawField]: value }),
  );
}

function readContractToken(
  result: RealQuestionnaireNormalizationResult,
  rawField: StructuredField,
): string | null {
  switch (rawField) {
    case "gender":
      return result.normalized.profile.gender;
    case "relationshipIntention":
      return result.normalized.matchingSignals.relationshipIntention;
    case "relationshipValues":
      return result.normalized.matchingSignals.relationshipValues?.[0] ?? null;
    case "desiredPartnerQualities":
      return (
        result.normalized.matchingSignals.desiredPartnerQualities?.[0] ?? null
      );
    case "socialStyle":
      return result.normalized.matchingSignals.socialStyle;
    case "childrenPlan":
      return result.normalized.matchingSignals.childrenPlan;
    case "affectionExpression":
      return result.normalized.matchingSignals.affectionExpression;
    case "selfDescribedQualities":
      return (
        result.normalized.matchingSignals.selfDescribedQualities?.[0] ?? null
      );
    case "biggestRedFlag":
      return result.normalized.matchingSignals.redFlagPreference;
    case "perfectDateNight":
      return result.normalized.matchingSignals.dateStyle;
    case "holidayPreference":
      return result.normalized.matchingSignals.holidayStyle;
    case "marriageView":
      return result.normalized.matchingSignals.marriageView;
  }
}

function compareContractCases(
  left: Pick<StructuredLabelContract, "rawField" | "label" | "token">,
  right: Pick<StructuredLabelContract, "rawField" | "label" | "token">,
): number {
  const leftKey = `${left.rawField}\u0000${left.label}\u0000${left.token}`;
  const rightKey = `${right.rawField}\u0000${right.label}\u0000${right.token}`;
  return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
}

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
          name: "Синтетичен участник",
          email: "synthetic.person@example.test",
          socialHandle: "@synthetic-person",
        },
        profile: {
          gender: "woman",
          age: 30,
          heightCm: 170,
          threeWordDescriptionRaw: "любопитен внимателен спокоен",
          profession: "синтетична професия",
          hobbiesRaw: "пътувания и книги",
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
        threeWordDescription: "  любопитен   внимателен\nспокоен  ",
        profession: "  Синтетична професия / Изследвания  ",
        hobbies: "  пътувания, книги и музика  ",
      }),
    );

    expect(result.normalized.profile).toEqual(
      expect.objectContaining({
        threeWordDescriptionRaw: "любопитен   внимателен\nспокоен",
        profession: "Синтетична професия / Изследвания",
        hobbiesRaw: "пътувания, книги и музика",
      }),
    );
    expect(JSON.stringify(result.normalized.matchingSignals)).not.toContain(
      "travel",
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

  it("pins the exact production and compatibility lookup contracts", () => {
    const runtimePairs = Object.entries(RUNTIME_LOOKUP_TABLES).flatMap(
      ([rawField, labels]) =>
        Object.entries(labels).map(([label, token]) => ({
          rawField: rawField as StructuredField,
          label,
          token,
        })),
    );
    const runtimeProductionPairs = runtimePairs.filter(({ label }) =>
      /[\u0400-\u04ff]/.test(label),
    );
    const runtimeCompatibilityPairs = runtimePairs.filter(
      ({ label }) => !/[\u0400-\u04ff]/.test(label),
    );
    const expectedProductionPairs = PRODUCTION_LABEL_CONTRACT.map(
      ({ rawField, label, token }) => ({ rawField, label, token }),
    );
    const expectedCompatibilityPairs = ENGLISH_COMPATIBILITY_CONTRACT.map(
      ({ rawField, label, token }) => ({ rawField, label, token }),
    );

    expect(PRODUCTION_LABEL_CONTRACT).toHaveLength(57);
    expect(ENGLISH_COMPATIBILITY_CONTRACT).toHaveLength(59);
    expect(runtimeProductionPairs.sort(compareContractCases)).toEqual(
      [...expectedProductionPairs].sort(compareContractCases),
    );
    expect(runtimeCompatibilityPairs.sort(compareContractCases)).toEqual(
      [...expectedCompatibilityPairs].sort(compareContractCases),
    );
    expect(
      expectedProductionPairs.filter(({ label }) => label.includes("|")),
    ).toHaveLength(56);
    expect(
      expectedProductionPairs.every(({ label }) => !label.includes("\\|")),
    ).toBe(true);
  });

  it.each(PRODUCTION_LABEL_CONTRACT)(
    "maps authoritative production contract $question $label",
    (testCase) => {
      expect(RUNTIME_LOOKUP_TABLES[testCase.rawField][testCase.label]).toBe(
        testCase.token,
      );

      const result = normalizeContractCase(testCase);
      expect(readContractToken(result, testCase.rawField)).toBe(testCase.token);
      expect(result.valid).toBe(true);
    },
  );

  it.each(ENGLISH_COMPATIBILITY_CONTRACT)(
    "retains independent English compatibility contract $question $label",
    (testCase) => {
      expect(RUNTIME_LOOKUP_TABLES[testCase.rawField][testCase.label]).toBe(
        testCase.token,
      );

      const result = normalizeContractCase(testCase);
      expect(readContractToken(result, testCase.rawField)).toBe(testCase.token);
      expect(result.valid).toBe(true);
    },
  );

  it.each(PRODUCTION_LABEL_CONTRACT)(
    "matches production contract $question $label to approved English aliases",
    (testCase) => {
      const aliases = ENGLISH_COMPATIBILITY_CONTRACT.filter(
        ({ rawField, token }) =>
          rawField === testCase.rawField && token === testCase.token,
      );

      expect(aliases.length).toBeGreaterThan(0);
      expect(readContractToken(normalizeContractCase(testCase), testCase.rawField)).toBe(
        testCase.token,
      );
      for (const alias of aliases) {
        expect(
          readContractToken(normalizeContractCase(alias), alias.rawField),
        ).toBe(testCase.token);
      }
    },
  );

  it.each([
    {
      question: "Q12",
      rawField: "relationshipValues",
      values: ["Доверие | Trust", "Trust"],
      token: "trust",
    },
    {
      question: "Q13",
      rawField: "desiredPartnerQualities",
      values: ["Визия|Добър външен вид", "Good looking"],
      token: "good_looking",
    },
    {
      question: "Q17",
      rawField: "selfDescribedQualities",
      values: ["Забавен| Fun", "Fun"],
      token: "fun",
    },
  ] as const)(
    "collapses production and English alias duplicates for $question",
    ({ rawField, values, token }) => {
      const result = normalizeRealQuestionnaire(
        requiredResponse({ [rawField]: values }),
      );
      const normalizedValues =
        rawField === "relationshipValues"
          ? result.normalized.matchingSignals.relationshipValues
          : rawField === "desiredPartnerQualities"
            ? result.normalized.matchingSignals.desiredPartnerQualities
            : result.normalized.matchingSignals.selfDescribedQualities;

      expect(normalizedValues).toEqual([token]);
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({
          severity: "warning",
          code: "DUPLICATE_SELECTION_COLLAPSED",
          details: { canonicalToken: token },
        }),
      );
    },
  );

  it("applies NFKC normalization to production labels", () => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({ gender: "  Мъж ｜ Ｍｅｎ  " }),
    );

    expect(result.normalized.profile.gender).toBe("man");
    expect(result.valid).toBe(true);
  });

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
    ["wrong-case Bulgarian label", "gender", "мъж | Men"],
    ["standalone Bulgarian fragment", "gender", "Мъж"],
    [
      "production label without its emoji",
      "relationshipIntention",
      "Сериозна връзка | Serious relationship",
    ],
    [
      "production label with altered slash spacing",
      "relationshipIntention",
      "По-неангажираща връзка | Casual / Flirt🙂",
    ],
    [
      "corrected production typo",
      "desiredPartnerQualities",
      ["Чувство за хумор | Has a sense of humor"],
    ],
    [
      "production label with altered pipe spacing",
      "desiredPartnerQualities",
      ["Визия | Добър външен вид"],
    ],
  ])("rejects an %s without guessing", (_, field, value) => {
    const result = normalizeRealQuestionnaire(
      requiredResponse({ [field]: value }),
    );
    const expectedPath = Array.isArray(value) ? `${field}[0]` : field;
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ code: "UNKNOWN_OPTION", path: expectedPath }),
    );
    expect(result.valid).toBe(false);
    expect(JSON.stringify(result.diagnostics)).not.toContain(
      Array.isArray(value) ? value[0]! : value,
    );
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
        desiredPartnerQualities: [
          "Чуство за хумор | Has a sense of humor",
        ],
        selfDescribedQualities: ["Забавен| Fun"],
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

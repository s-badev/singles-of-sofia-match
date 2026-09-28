import type {
  AffectionExpressionToken,
  ChildrenPlanToken,
  DateStyleToken,
  DesiredPartnerQualityToken,
  GenderToken,
  HolidayStyleToken,
  MarriageViewToken,
  RedFlagToken,
  RelationshipIntentionToken,
  RelationshipValueToken,
  SelfDescribedQualityToken,
  SocialStyleToken,
} from "./tokens";

export interface RawRealQuestionnaireResponse {
  readonly name?: unknown;
  readonly email?: unknown;
  readonly socialHandle?: unknown;
  readonly gender?: unknown;
  readonly age?: unknown;
  readonly height?: unknown;
  readonly threeWordDescription?: unknown;
  readonly profession?: unknown;
  readonly hobbies?: unknown;
  readonly relationshipIntention?: unknown;
  readonly sharedInterestsImportance?: unknown;
  readonly relationshipValues?: unknown;
  readonly desiredPartnerQualities?: unknown;
  readonly socialStyle?: unknown;
  readonly childrenPlan?: unknown;
  readonly affectionExpression?: unknown;
  readonly selfDescribedQualities?: unknown;
  readonly biggestRedFlag?: unknown;
  readonly perfectDateNight?: unknown;
  readonly holidayPreference?: unknown;
  readonly marriageView?: unknown;
}

export interface NormalizedRealQuestionnaire {
  readonly identity: {
    readonly name: string | null;
    readonly email: string | null;
    readonly socialHandle: string | null;
  };
  readonly profile: {
    readonly gender: GenderToken | null;
    readonly age: number | null;
    readonly heightCm: number | null;
    readonly threeWordDescriptionRaw: string | null;
    readonly profession: string | null;
    readonly hobbiesRaw: string | null;
  };
  readonly matchingSignals: {
    readonly relationshipIntention: RelationshipIntentionToken | null;
    readonly sharedInterestsImportance: number | null;
    readonly relationshipValues: readonly RelationshipValueToken[] | null;
    readonly desiredPartnerQualities:
      | readonly DesiredPartnerQualityToken[]
      | null;
    readonly socialStyle: SocialStyleToken | null;
    readonly childrenPlan: ChildrenPlanToken | null;
    readonly affectionExpression: AffectionExpressionToken | null;
    readonly selfDescribedQualities:
      | readonly SelfDescribedQualityToken[]
      | null;
    readonly redFlagPreference: RedFlagToken | null;
    readonly dateStyle: DateStyleToken | null;
    readonly holidayStyle: HolidayStyleToken | null;
    readonly marriageView: MarriageViewToken | null;
  };
}

export type QuestionnaireDiagnosticSeverity = "error" | "warning";

/** Codes emitted by the real-v1 questionnaire normalizer. */
export const QUESTIONNAIRE_DIAGNOSTIC_CODES = Object.freeze([
  "INVALID_RESPONSE_TYPE", "REQUIRED_FIELD_MISSING", "INVALID_FIELD_TYPE",
  "INVALID_INTEGER", "INTEGER_OUT_OF_RANGE", "UNKNOWN_OPTION",
  "INVALID_MULTI_SELECT_ITEM", "DUPLICATE_SELECTION_COLLAPSED",
  "SELECTION_LIMIT_EXCEEDED", "Q11_ZERO_RANGE_AMBIGUITY",
] as const);
export type QuestionnaireDiagnosticCode = (typeof QUESTIONNAIRE_DIAGNOSTIC_CODES)[number];

export const QUESTIONNAIRE_DIAGNOSTIC_FIELDS = Object.freeze([
  "name", "email", "socialHandle", "gender", "age", "height",
  "threeWordDescription", "profession", "hobbies", "relationshipIntention",
  "sharedInterestsImportance", "relationshipValues", "desiredPartnerQualities",
  "socialStyle", "childrenPlan", "affectionExpression", "selfDescribedQualities",
  "biggestRedFlag", "perfectDateNight", "holidayPreference", "marriageView",
] as const);
export const QUESTIONNAIRE_MULTI_SELECT_FIELDS = Object.freeze([
  "relationshipValues", "desiredPartnerQualities", "selfDescribedQualities",
] as const);

const questionnaireCodeSet: ReadonlySet<string> = new Set(QUESTIONNAIRE_DIAGNOSTIC_CODES);
const questionnaireFieldSet: ReadonlySet<string> = new Set(QUESTIONNAIRE_DIAGNOSTIC_FIELDS);
const questionnaireMultiSelectSet: ReadonlySet<string> = new Set(QUESTIONNAIRE_MULTI_SELECT_FIELDS);

export function isQuestionnaireDiagnosticCode(value: unknown): value is QuestionnaireDiagnosticCode {
  return typeof value === "string" && questionnaireCodeSet.has(value);
}

/** Only root, known fields, and indexed multi-select items can be emitted. */
export function isQuestionnaireDiagnosticPath(value: unknown): value is string {
  if (value === "$") return true;
  if (typeof value !== "string") return false;
  if (questionnaireFieldSet.has(value)) return true;
  const match = /^(relationshipValues|desiredPartnerQualities|selfDescribedQualities)\[(0|[1-9]\d*)\]$/.exec(value);
  return match !== null && questionnaireMultiSelectSet.has(match[1]);
}

export interface QuestionnaireDiagnostic {
  readonly severity: QuestionnaireDiagnosticSeverity;
  readonly code: QuestionnaireDiagnosticCode;
  readonly path: string;
  readonly details?: Readonly<Record<string, string | number | boolean>>;
}

export interface RealQuestionnaireNormalizationResult {
  readonly schemaVersion: "real-v1";
  readonly normalized: NormalizedRealQuestionnaire;
  readonly diagnostics: readonly QuestionnaireDiagnostic[];
  /** Reports normalization errors only; it is not a matching eligibility policy. */
  readonly valid: boolean;
}

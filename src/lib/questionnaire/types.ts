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

export type QuestionnaireDiagnosticCode =
  | "INVALID_RESPONSE_TYPE"
  | "REQUIRED_FIELD_MISSING"
  | "INVALID_FIELD_TYPE"
  | "INVALID_INTEGER"
  | "INTEGER_OUT_OF_RANGE"
  | "UNKNOWN_OPTION"
  | "INVALID_MULTI_SELECT_ITEM"
  | "DUPLICATE_SELECTION_COLLAPSED"
  | "SELECTION_LIMIT_EXCEEDED"
  | "Q11_ZERO_RANGE_AMBIGUITY";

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

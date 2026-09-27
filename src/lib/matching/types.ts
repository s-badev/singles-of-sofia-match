export const SCORED_DIMENSIONS = [
  "relationshipIntent",
  "values",
  "familyPlan",
  "desiredQualities",
  "lifestyle",
  "interests",
  "communication",
] as const;

export const ALL_DIMENSIONS = [...SCORED_DIMENSIONS, "profession"] as const;

export type ScoredDimensionKey = (typeof SCORED_DIMENSIONS)[number];
export type DimensionKey = (typeof ALL_DIMENSIONS)[number];
export type Gender = "woman" | "man";
export type ParticipantStatus = "eligible" | "ineligible" | "withdrawn";
export type AnswerState =
  | "answered"
  | "no_preference"
  | "not_applicable"
  | "missing";
export type Scale = 1 | 2 | 3 | 4 | 5;
export type Importance = 1 | 2 | 3;

/** Integer from 0 (0.00) through 10,000 (100.00). */
export type ScoreBps = number;
export type WeightBps = number;
export type FactValue = string | number | boolean | readonly string[];
export type FactKind = "scalar" | "array" | "number";

export interface FactDefinition {
  readonly kind: FactKind;
  readonly allowedValues: readonly (string | number | boolean)[];
}

export interface RawValueAnswer<T> {
  readonly state?: AnswerState;
  readonly value?: T | null;
}

export interface RawPreferenceUtility {
  readonly value: string;
  readonly scoreBps: number | string;
}

export interface RawCategoricalPreference {
  readonly state?: AnswerState;
  readonly utilities?: readonly RawPreferenceUtility[];
}

export interface RawCategoricalMatchAnswer {
  readonly self?: RawValueAnswer<string>;
  readonly preference?: RawCategoricalPreference;
}

export interface RawWeightedTag {
  readonly value: string;
  readonly importance: number | string;
}

export interface RawWeightedTagsAnswer {
  readonly state?: AnswerState;
  readonly items?: readonly RawWeightedTag[];
}

export interface RawTagsAnswer {
  readonly state?: AnswerState;
  readonly values?: readonly string[];
}

export interface RawRangePreference {
  readonly state?: AnswerState;
  readonly min?: number | string | null;
  readonly max?: number | string | null;
}

export interface RawScaleMatchAnswer {
  readonly self?: RawValueAnswer<number | string>;
  readonly preference?: RawRangePreference;
}

export type DealBreakerOperator =
  | "equals"
  | "not_equals"
  | "includes"
  | "not_includes"
  | "greater_than"
  | "less_than";

export interface RawDealBreakerRule {
  readonly factKey: string;
  readonly operator: DealBreakerOperator;
  readonly value: FactValue;
}

export interface RawQuestionnaireAnswers {
  readonly relationshipIntent?: RawCategoricalMatchAnswer;
  readonly familyPlan?: RawCategoricalMatchAnswer;
  readonly familyFuture?: {
    readonly childrenPlan?: RawValueAnswer<string>;
    readonly marriageView?: RawValueAnswer<string>;
  };
  readonly values?: RawWeightedTagsAnswer;
  readonly selfQualities?: RawTagsAnswer;
  readonly desiredQualities?: RawWeightedTagsAnswer;
  readonly lifestyle?: Readonly<Record<string, RawScaleMatchAnswer>>;
  readonly lifestyleCategories?: {
    readonly socialStyle?: RawValueAnswer<string>;
    readonly dateStyle?: RawValueAnswer<string>;
    readonly holidayStyle?: RawValueAnswer<string>;
  };
  readonly interests?: RawWeightedTagsAnswer;
  readonly communication?: Readonly<Record<string, RawScaleMatchAnswer>>;
  readonly profession?: RawValueAnswer<string>;
}

export interface RawParticipantInput {
  readonly participantId: string;
  readonly eventId: string;
  readonly questionnaireVersion: string;
  /** Absent for historical input; opt-in scoring input must declare its mode. */
  readonly scoringMode?: MatchingConfig["scoringMode"];
  readonly gender: string;
  readonly age: number | string;
  readonly status: string;
  readonly acceptedGenders: readonly string[];
  readonly dealBreakers?: readonly RawDealBreakerRule[];
  readonly facts?: Readonly<Record<string, FactValue>>;
  readonly answers: RawQuestionnaireAnswers;
}

export type NormalizedValueAnswer<T> =
  | { readonly state: "answered"; readonly value: T }
  | { readonly state: "missing" | "not_applicable" };

export type NormalizedCategoricalPreference =
  | {
      readonly state: "answered";
      readonly utilities: Readonly<Record<string, ScoreBps>>;
    }
  | { readonly state: "no_preference" | "missing" | "not_applicable" };

export interface NormalizedCategoricalMatchAnswer {
  readonly self: NormalizedValueAnswer<string>;
  readonly preference: NormalizedCategoricalPreference;
}

export interface WeightedTag {
  readonly value: string;
  readonly importance: Importance;
}

export interface NormalizedWeightedTagsAnswer {
  readonly state: AnswerState;
  readonly items: readonly WeightedTag[];
}

export interface NormalizedTagsAnswer {
  readonly state: AnswerState;
  readonly values: readonly string[];
}

export type NormalizedRangePreference =
  | {
      readonly state: "answered";
      readonly min: Scale;
      readonly max: Scale;
    }
  | { readonly state: "no_preference" | "missing" | "not_applicable" };

export interface NormalizedScaleMatchAnswer {
  readonly self: NormalizedValueAnswer<Scale>;
  readonly preference: NormalizedRangePreference;
}

export interface DealBreakerRule {
  readonly factKey: string;
  readonly operator: DealBreakerOperator;
  readonly value: FactValue;
}

export interface NormalizedParticipant {
  readonly participantId: string;
  readonly eventId: string;
  readonly questionnaireVersion: string;
  readonly gender: Gender | null;
  readonly age: number | null;
  readonly status: ParticipantStatus | null;
  readonly acceptedGenders: readonly Gender[];
  readonly dealBreakers: readonly DealBreakerRule[];
  readonly facts: Readonly<Record<string, FactValue>>;
  readonly answers: {
    readonly relationshipIntent: NormalizedCategoricalMatchAnswer;
    readonly familyPlan: NormalizedCategoricalMatchAnswer;
    readonly familyFuture?: Readonly<Record<FamilyFutureKey, NormalizedValueAnswer<string>>>;
    readonly values: NormalizedWeightedTagsAnswer;
    readonly selfQualities: NormalizedTagsAnswer;
    readonly desiredQualities: NormalizedWeightedTagsAnswer;
    readonly lifestyle: Readonly<Record<string, NormalizedScaleMatchAnswer>>;
    readonly lifestyleCategories?: Readonly<Record<LifestyleCategoryKey, NormalizedValueAnswer<string>>>;
    readonly interests: NormalizedWeightedTagsAnswer;
    readonly communication: Readonly<Record<string, NormalizedScaleMatchAnswer>>;
    readonly profession: NormalizedValueAnswer<string>;
  };
  readonly normalizationValid: boolean;
}

export interface CanonicalCatalog {
  readonly relationshipIntents: readonly string[];
  readonly familyPlans: readonly string[];
  readonly values: readonly string[];
  readonly qualities: readonly string[];
  readonly interests: readonly string[];
  readonly lifestyleKeys: readonly string[];
  readonly communicationKeys: readonly string[];
  readonly facts: Readonly<Record<string, FactDefinition>>;
  readonly familyFutureCategories?: Readonly<Record<FamilyFutureKey, readonly string[]>>;
  readonly lifestyleCategories?: Readonly<Record<LifestyleCategoryKey, readonly string[]>>;
}

export interface NormalizationConfig {
  readonly scoringMode?: "real-v1-scoring";
  readonly version: string;
  readonly questionnaireVersion: string;
  readonly aliases: Readonly<Record<string, string>>;
  readonly catalog: CanonicalCatalog;
}

export type CompatibilityMatrix = Readonly<
  Record<string, Readonly<Record<string, ScoreBps>>>
>;

export type FamilyFutureKey = "childrenPlan" | "marriageView";
export type LifestyleCategoryKey = "socialStyle" | "dateStyle" | "holidayStyle";

export interface CategoricalSubdimensionConfig<Key extends string> {
  readonly subweightsBps: Readonly<Record<Key, WeightBps>>;
  readonly matrices: Readonly<Record<Key, CompatibilityMatrix>>;
}

export interface RealV1ScoringConfig {
  readonly valuesMetric: "sorensen-dice";
  readonly familyFuture: CategoricalSubdimensionConfig<FamilyFutureKey>;
  readonly lifestyle: CategoricalSubdimensionConfig<LifestyleCategoryKey>;
}

export interface MatchingConfig {
  readonly scoringMode?: "real-v1-scoring";
  readonly realV1Scoring?: RealV1ScoringConfig;
  readonly configId: string;
  readonly algorithmVersion: string;
  readonly weights: Readonly<Record<DimensionKey, WeightBps>>;
  readonly lowCoverageThresholdBps: ScoreBps;
  readonly relationshipIntentMatrix: CompatibilityMatrix;
  readonly familyPlanMatrix: CompatibilityMatrix;
}

export interface EventAgeBand {
  readonly minAge: number;
  readonly maxAge: number;
}

export interface EventAgeEligibility {
  readonly woman: EventAgeBand;
  readonly man: EventAgeBand;
}

export interface PreEventMatchingInput {
  readonly runId: string;
  readonly eventId: string;
  readonly eventDate: string;
  readonly eventAgeEligibility: EventAgeEligibility;
  readonly participants: readonly RawParticipantInput[];
  readonly normalizationConfig: NormalizationConfig;
  readonly matchingConfig: MatchingConfig;
  readonly topN?: number;
}

export type DiagnosticSeverity = "error" | "warning";

export interface ParticipantDiagnostic {
  readonly participantId: string;
  readonly severity: DiagnosticSeverity;
  readonly code: string;
  readonly path: string;
  readonly details?: Readonly<Record<string, string | number | boolean>>;
}

export type ConstraintDirection = "A_TO_B" | "B_TO_A" | "PAIR";

export interface ConstraintResult {
  readonly code: string;
  readonly direction: ConstraintDirection;
  readonly passed: boolean;
  readonly evidence: Readonly<Record<string, string | number | boolean>>;
}

export interface EvidenceItem {
  readonly key: string;
  readonly value: string | number | boolean | readonly string[];
}

export interface Reason {
  readonly code: string;
  readonly direction?: ConstraintDirection;
  readonly details?: Readonly<Record<string, string | number | boolean>>;
}

export interface DimensionBreakdown {
  readonly dimension: DimensionKey;
  readonly scoreBps: ScoreBps | null;
  readonly weightBps: WeightBps;
  readonly inputCoverageBps: ScoreBps;
  readonly effectiveWeightBps: WeightBps;
  readonly contributionBps: ScoreBps | null;
  readonly applicable: boolean;
  readonly reasonCodes: readonly string[];
  readonly evidence: readonly EvidenceItem[];
}

export interface DirectionalScore {
  readonly subjectParticipantId: string;
  readonly candidateParticipantId: string;
  readonly scoreBps: ScoreBps | null;
  readonly coverageBps: ScoreBps;
  readonly dimensions: readonly DimensionBreakdown[];
}

export interface MatchingVersionStamp {
  readonly algorithmVersion: string;
  readonly normalizationVersion: string;
  readonly questionnaireVersion: string;
  readonly configId: string;
  readonly configHash: string;
  readonly inputHash: string;
}

export type EligiblePairScoringStatus =
  | "SCORED"
  | "NOT_SCORED_INSUFFICIENT_DATA";

export interface PairEvaluation {
  readonly pairId: string;
  readonly participantAId: string;
  readonly participantBId: string;
  readonly scoringStatus: EligiblePairScoringStatus;
  readonly constraints: readonly ConstraintResult[];
  readonly aToB: DirectionalScore;
  readonly bToA: DirectionalScore;
  readonly mutualScoreBps: ScoreBps | null;
  readonly warnings: readonly Reason[];
  readonly versions: MatchingVersionStamp;
}

export interface ExcludedPair {
  readonly pairId: string;
  readonly participantAId: string;
  readonly participantBId: string;
  readonly scoringStatus: "NOT_SCORED_CONSTRAINT_FAILURE";
  readonly constraints: readonly ConstraintResult[];
  readonly exclusionReasons: readonly Reason[];
  readonly aToBScoreBps: null;
  readonly bToAScoreBps: null;
  readonly mutualScoreBps: null;
  readonly versions: MatchingVersionStamp;
}

export interface RankedCandidate {
  readonly rank: number;
  readonly pairId: string;
  readonly candidateParticipantId: string;
  readonly mutualScoreBps: ScoreBps;
  readonly subjectToCandidateScoreBps: ScoreBps;
  readonly candidateToSubjectScoreBps: ScoreBps;
  readonly subjectCoverageBps: ScoreBps;
  readonly candidateCoverageBps: ScoreBps;
  readonly warnings: readonly Reason[];
}

export interface ParticipantRanking {
  readonly participantId: string;
  readonly requestedTopN: number;
  readonly totalEligibleCandidates: number;
  readonly candidates: readonly RankedCandidate[];
}

export interface MatchingRunMetadata {
  readonly runId: string;
  readonly eventId: string;
  readonly eventDate: string;
  readonly eventAgeEligibility: EventAgeEligibility;
  readonly algorithmVersion: string;
  readonly normalizationVersion: string;
  readonly questionnaireVersion: string;
  readonly configId: string;
  readonly configHash: string;
  readonly inputHash: string;
  readonly hashAlgorithm: "fnv1a32";
  readonly topN: number;
  readonly participantCount: number;
  readonly structuralPairCount: number;
  readonly eligiblePairCount: number;
  readonly excludedPairCount: number;
}

export interface PreEventMatchingResult {
  readonly eligiblePairs: readonly PairEvaluation[];
  readonly excludedPairs: readonly ExcludedPair[];
  readonly rankings: Readonly<Record<string, ParticipantRanking>>;
  readonly participantDiagnostics: readonly ParticipantDiagnostic[];
  readonly metadata: MatchingRunMetadata;
}

export interface NormalizationResult {
  readonly participants: readonly NormalizedParticipant[];
  readonly diagnostics: readonly ParticipantDiagnostic[];
}

import type { EventAgeEligibility, EligiblePairScoringStatus, ScoredDimensionKey } from "../matching";
import type { EventIntakeDiagnostic } from "../event-matching";

export interface OrganizerResultSummary {
  readonly runId: string;
  readonly eventId: string;
  readonly eventDate: string;
  readonly eventPolicy: "woman-man";
  readonly eventAgeEligibility: EventAgeEligibility;
  readonly intakeStatus: "complete" | "partial";
  readonly submittedParticipantCount: number;
  readonly adaptedParticipantCount: number;
  readonly rejectedParticipantCount: number;
  readonly structuralPairCount: number;
  readonly eligiblePairCount: number;
  readonly scoredPairCount: number;
  readonly excludedPairCount: number;
  /** Adapted participants with no scored candidates; not an allocation outcome. */
  readonly zeroScoredCandidateParticipantCount: number;
  readonly topN: number;
}

export interface OrganizerResultAudit {
  readonly questionnaireVersion: string;
  readonly normalizationVersion: string;
  readonly algorithmVersion: string;
  readonly configId: string;
  readonly configHash: string;
  readonly inputHash: string;
  readonly hashAlgorithm: "fnv1a32";
}

export interface OrganizerCandidate {
  readonly rank: number;
  readonly pairId: string;
  readonly candidateParticipantId: string;
  readonly mutualScoreBps: number;
  readonly subjectToCandidateScoreBps: number;
  readonly candidateToSubjectScoreBps: number;
  readonly subjectCoverageBps: number;
  readonly candidateCoverageBps: number;
  readonly warnings: readonly OrganizerReason[];
}

export interface OrganizerParticipant {
  readonly participantId: string;
  readonly totalScoredCandidates: number;
  readonly rankedCandidates: readonly OrganizerCandidate[];
}

export interface OrganizerDimension {
  readonly dimension: ScoredDimensionKey;
  readonly scoreBps: number | null;
  readonly inputCoverageBps: number;
  readonly reasonCodes: readonly string[];
}

export interface OrganizerDirection {
  readonly scoreBps: number | null;
  readonly coverageBps: number;
  readonly dimensions: readonly OrganizerDimension[];
}

export interface OrganizerPair {
  readonly pairId: string;
  readonly participantAId: string;
  readonly participantBId: string;
  readonly scoringStatus: EligiblePairScoringStatus;
  readonly mutualScoreBps: number | null;
  readonly aToB: OrganizerDirection;
  readonly bToA: OrganizerDirection;
  readonly warnings: readonly OrganizerReason[];
}

export interface OrganizerReason {
  readonly code: string;
  readonly direction?: "A_TO_B" | "B_TO_A" | "PAIR";
}

export interface OrganizerRejectedParticipant {
  readonly participantId: string;
}

export type OrganizerIntakeDiagnostic = Pick<
  EventIntakeDiagnostic,
  "participantId" | "stage" | "severity" | "code" | "path"
>;

export interface OrganizerMatchingDiagnostic {
  readonly participantId: string;
  readonly severity: "error" | "warning";
  readonly code: string;
  readonly path: string;
}

export interface OrganizerExcludedPair {
  readonly pairId: string;
  readonly participantAId: string;
  readonly participantBId: string;
  readonly exclusionReasons: readonly OrganizerReason[];
}

export interface OrganizerResultProjection {
  readonly projectionSchemaVersion: "organizer-v1";
  readonly summary: OrganizerResultSummary;
  readonly audit: OrganizerResultAudit;
  readonly participants: readonly OrganizerParticipant[];
  readonly pairs: readonly OrganizerPair[];
  readonly rejectedParticipants: readonly OrganizerRejectedParticipant[];
  readonly intakeDiagnostics: readonly OrganizerIntakeDiagnostic[];
  readonly matchingDiagnostics: readonly OrganizerMatchingDiagnostic[];
  readonly excludedPairs: readonly OrganizerExcludedPair[];
}

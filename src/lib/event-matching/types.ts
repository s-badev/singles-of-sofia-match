import type { EventAgeEligibility, ParticipantStatus, PreEventMatchingResult } from "../matching";
import type { RealQuestionnaireNormalizationResult } from "../questionnaire";
import type { RealQuestionnaireAdapterDiagnosticCode } from "../questionnaire-matching-adapter";
import type { QuestionnaireDiagnosticCode } from "../questionnaire";

export interface RealV1EventParticipantRecord {
  /** Opaque caller-owned identifier; never derived from questionnaire identity. */
  readonly participantId: string;
  readonly eventId: string;
  readonly status: ParticipantStatus;
  readonly questionnaire: RealQuestionnaireNormalizationResult;
}

export interface RealV1EventMatchingInput {
  readonly runId: string;
  readonly eventId: string;
  readonly eventDate: string;
  readonly eventAgeEligibility: EventAgeEligibility;
  readonly topN?: number;
  readonly eventPolicy: "woman-man";
  readonly participants: readonly RealV1EventParticipantRecord[];
}

export const EVENT_INTAKE_DIAGNOSTIC_CODES = Object.freeze(["INVALID_QUESTIONNAIRE_RESULT"] as const);

export type EventIntakeDiagnosticCode =
  | (typeof EVENT_INTAKE_DIAGNOSTIC_CODES)[number]
  | RealQuestionnaireAdapterDiagnosticCode
  | QuestionnaireDiagnosticCode;

export interface EventIntakeDiagnostic {
  readonly participantId: string;
  readonly stage: "intake" | "questionnaire" | "adapter";
  readonly severity: "error" | "warning";
  readonly code: EventIntakeDiagnosticCode;
  readonly path: string;
}

export interface RealV1EventMatchingResult {
  readonly intakeStatus: "complete" | "partial";
  readonly eventPolicy: "woman-man";
  readonly submittedParticipantCount: number;
  readonly adaptedParticipantCount: number;
  readonly rejectedParticipantIds: readonly string[];
  readonly intakeDiagnostics: readonly EventIntakeDiagnostic[];
  readonly scoredPairCount: number;
  readonly matching: PreEventMatchingResult;
}

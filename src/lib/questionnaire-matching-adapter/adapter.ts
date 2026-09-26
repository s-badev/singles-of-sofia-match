import {
  REAL_QUESTIONNAIRE_SCHEMA_VERSION,
  type NormalizedRealQuestionnaire,
} from "../questionnaire";
import type {
  Gender,
  ParticipantStatus,
  RawParticipantInput,
  RawQuestionnaireAnswers,
} from "../matching/types";
import { compareCanonicalStrings } from "../matching/utils";
import { REAL_V1_SHARED_QUALITIES } from "./config";

export interface RealQuestionnaireAdapterContext {
  /** Opaque ID supplied by the caller; never derive this from questionnaire PII. */
  readonly participantId: string;
  readonly eventId: string;
  readonly status: ParticipantStatus;
  /** Event policy, not a questionnaire answer or inferred preference. */
  readonly policyAcceptedGenders: readonly Gender[];
}

export type RealQuestionnaireAdapterDiagnosticCode =
  | "INVALID_STRUCTURAL_INPUT"
  | "INVALID_ADAPTER_CONTEXT"
  | "PARTIAL_DESIRED_QUALITY_EVIDENCE_UNSUPPORTED"
  | "NO_REPRESENTABLE_SELF_QUALITIES";

export interface RealQuestionnaireAdapterDiagnostic {
  readonly severity: "error" | "warning";
  readonly code: RealQuestionnaireAdapterDiagnosticCode;
  readonly path: string;
}

export interface RealQuestionnaireAdapterResult {
  readonly participant: RawParticipantInput | null;
  readonly diagnostics: readonly RealQuestionnaireAdapterDiagnostic[];
}

const sharedQualitySet: ReadonlySet<string> = new Set(
  REAL_V1_SHARED_QUALITIES,
);
const statuses: ReadonlySet<string> = new Set([
  "eligible",
  "ineligible",
  "withdrawn",
]);

function isGender(value: unknown): value is Gender {
  return value === "woman" || value === "man";
}

function sortedUnique(values: readonly string[]): string[] {
  return [...new Set(values)].sort(compareCanonicalStrings);
}

function sortedDiagnostics(
  diagnostics: readonly RealQuestionnaireAdapterDiagnostic[],
): readonly RealQuestionnaireAdapterDiagnostic[] {
  return [...diagnostics].sort(
    (left, right) =>
      compareCanonicalStrings(left.path, right.path) ||
      compareCanonicalStrings(left.code, right.code),
  );
}

/** Converts canonical real-v1 data to one engine participant; never runs matching. */
export function adaptRealQuestionnaireParticipant(
  questionnaire: NormalizedRealQuestionnaire,
  context: RealQuestionnaireAdapterContext,
): RealQuestionnaireAdapterResult {
  const diagnostics: RealQuestionnaireAdapterDiagnostic[] = [];
  const add = (
    severity: "error" | "warning",
    code: RealQuestionnaireAdapterDiagnosticCode,
    path: string,
  ) => diagnostics.push({ severity, code, path });

  const participantId = typeof context.participantId === "string"
    ? context.participantId.trim()
    : "";
  const eventId = typeof context.eventId === "string"
    ? context.eventId.trim()
    : "";
  if (!participantId) {
    add("error", "INVALID_ADAPTER_CONTEXT", "context.participantId");
  }
  if (!eventId) {
    add("error", "INVALID_ADAPTER_CONTEXT", "context.eventId");
  }
  if (!statuses.has(context.status)) {
    add("error", "INVALID_ADAPTER_CONTEXT", "context.status");
  }
  if (
    !Array.isArray(context.policyAcceptedGenders) ||
    context.policyAcceptedGenders.length === 0 ||
    !context.policyAcceptedGenders.every(isGender)
  ) {
    add("error", "INVALID_ADAPTER_CONTEXT", "context.policyAcceptedGenders");
  }

  const { gender, age, profession } = questionnaire.profile;
  if (!isGender(gender)) {
    add("error", "INVALID_STRUCTURAL_INPUT", "Q4.gender");
  }
  if (typeof age !== "number" || !Number.isSafeInteger(age)) {
    add("error", "INVALID_STRUCTURAL_INPUT", "Q5.age");
  }
  if (diagnostics.length > 0) {
    return { participant: null, diagnostics: sortedDiagnostics(diagnostics) };
  }

  const desired = questionnaire.matchingSignals.desiredPartnerQualities;
  const self = questionnaire.matchingSignals.selfDescribedQualities;
  let desiredQualities: RawQuestionnaireAnswers["desiredQualities"] = {
    state: "missing",
  };
  if (desired && desired.length > 0) {
    if (desired.some((value) => !sharedQualitySet.has(value))) {
      add(
        "warning",
        "PARTIAL_DESIRED_QUALITY_EVIDENCE_UNSUPPORTED",
        "Q13.desiredPartnerQualities",
      );
    } else {
      desiredQualities = {
        state: "answered",
        items: sortedUnique(desired).map((value) => ({ value, importance: 1 })),
      };
    }
  }

  const sharedSelf = self
    ? sortedUnique(self.filter((value) => sharedQualitySet.has(value)))
    : [];
  if (self && self.length > 0 && sharedSelf.length === 0) {
    add(
      "warning",
      "NO_REPRESENTABLE_SELF_QUALITIES",
      "Q17.selfDescribedQualities",
    );
  }

  const answers: RawQuestionnaireAnswers = {
    relationshipIntent: {
      self: { state: "missing" },
      preference: { state: "missing" },
    },
    familyPlan: {
      self: { state: "missing" },
      preference: { state: "missing" },
    },
    values: { state: "missing" },
    interests: { state: "missing" },
    lifestyle: {},
    communication: {},
    desiredQualities,
    selfQualities: sharedSelf.length > 0
      ? { state: "answered", values: sharedSelf }
      : { state: "missing" },
    profession: typeof profession === "string" && profession.length > 0
      ? { state: "answered", value: profession }
      : { state: "missing" },
  };

  const participant: RawParticipantInput = {
    participantId,
    eventId,
    questionnaireVersion: REAL_QUESTIONNAIRE_SCHEMA_VERSION,
    gender: gender as Gender,
    age: age as number,
    status: context.status,
    acceptedGenders: sortedUnique(context.policyAcceptedGenders),
    answers,
  };
  return { participant, diagnostics: sortedDiagnostics(diagnostics) };
}

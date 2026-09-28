import {
  REAL_QUESTIONNAIRE_SCHEMA_VERSION,
  type NormalizedRealQuestionnaire,
} from "../questionnaire";
import type {
  Gender,
  ParticipantStatus,
  RawParticipantInput,
  RawQuestionnaireAnswers,
  RawValueAnswer,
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

export interface RealQuestionnaireAdapterOptions {
  /** Explicit opt-in; two-argument calls retain historical safe output. */
  readonly mode?: "safe" | "real-v1-scoring";
}

export const REAL_QUESTIONNAIRE_ADAPTER_DIAGNOSTIC_PATHS = Object.freeze({
  INVALID_STRUCTURAL_INPUT: Object.freeze(["Q4.gender", "Q5.age"]),
  INVALID_ADAPTER_CONTEXT: Object.freeze([
    "context.participantId", "context.eventId", "context.status",
    "context.policyAcceptedGenders",
  ]),
  PARTIAL_DESIRED_QUALITY_EVIDENCE_UNSUPPORTED: Object.freeze(["Q13.desiredPartnerQualities"]),
  NO_REPRESENTABLE_SELF_QUALITIES: Object.freeze(["Q17.selfDescribedQualities"]),
  REAL_VALUES_SELECTION_LIMIT_EXCEEDED: Object.freeze(["Q12.relationshipValues"]),
} as const);
export const REAL_QUESTIONNAIRE_ADAPTER_DIAGNOSTIC_CODES = Object.freeze(Object.keys(
  REAL_QUESTIONNAIRE_ADAPTER_DIAGNOSTIC_PATHS,
) as (keyof typeof REAL_QUESTIONNAIRE_ADAPTER_DIAGNOSTIC_PATHS)[]);
export type RealQuestionnaireAdapterDiagnosticCode = keyof typeof REAL_QUESTIONNAIRE_ADAPTER_DIAGNOSTIC_PATHS;

export function isRealQuestionnaireAdapterDiagnosticCode(
  value: unknown,
): value is RealQuestionnaireAdapterDiagnosticCode {
  return typeof value === "string" &&
    Object.hasOwn(REAL_QUESTIONNAIRE_ADAPTER_DIAGNOSTIC_PATHS, value);
}

/** Code and path must be a pair the adapter can emit. */
export function isRealQuestionnaireAdapterDiagnosticCodePath(
  code: unknown,
  path: unknown,
): boolean {
  return isRealQuestionnaireAdapterDiagnosticCode(code) &&
    typeof path === "string" &&
    (REAL_QUESTIONNAIRE_ADAPTER_DIAGNOSTIC_PATHS[code] as readonly string[]).includes(path);
}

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
  options: RealQuestionnaireAdapterOptions = {},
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

  const participantScoringMode = options.mode === "real-v1-scoring"
    ? options.mode
    : undefined;
  const scoringMode = participantScoringMode !== undefined;
  const valueAnswer = (value: string | null): RawValueAnswer<string> =>
    value === null ? { state: "missing" } : { state: "answered", value };
  const relationshipValues = questionnaire.matchingSignals.relationshipValues;
  const uniqueRelationshipValues = relationshipValues === null
    ? null
    : sortedUnique(relationshipValues);
  if (scoringMode && uniqueRelationshipValues && uniqueRelationshipValues.length > 3) {
    add("warning", "REAL_VALUES_SELECTION_LIMIT_EXCEEDED", "Q12.relationshipValues");
  }

  const answers: RawQuestionnaireAnswers = {
    relationshipIntent: {
      self: scoringMode
        ? valueAnswer(questionnaire.matchingSignals.relationshipIntention)
        : { state: "missing" },
      preference: { state: "missing" },
    },
    familyPlan: {
      self: { state: "missing" },
      preference: { state: "missing" },
    },
    values: scoringMode && uniqueRelationshipValues &&
      uniqueRelationshipValues.length > 0 && uniqueRelationshipValues.length <= 3
      ? {
          state: "answered",
          items: uniqueRelationshipValues.map((value) => ({
            value,
            importance: 1,
          })),
        }
      : { state: "missing" },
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
    ...(scoringMode ? {
      familyFuture: {
        childrenPlan: valueAnswer(questionnaire.matchingSignals.childrenPlan),
        marriageView: valueAnswer(questionnaire.matchingSignals.marriageView),
      },
      lifestyleCategories: {
        socialStyle: valueAnswer(questionnaire.matchingSignals.socialStyle),
        dateStyle: valueAnswer(questionnaire.matchingSignals.dateStyle),
        holidayStyle: valueAnswer(questionnaire.matchingSignals.holidayStyle),
      },
    } : {}),
  };

  const participant: RawParticipantInput = {
    participantId,
    eventId,
    questionnaireVersion: REAL_QUESTIONNAIRE_SCHEMA_VERSION,
    ...(participantScoringMode === undefined ? {} : { scoringMode: participantScoringMode }),
    gender: gender as Gender,
    age: age as number,
    status: context.status,
    acceptedGenders: sortedUnique(context.policyAcceptedGenders),
    answers,
  };
  return { participant, diagnostics: sortedDiagnostics(diagnostics) };
}

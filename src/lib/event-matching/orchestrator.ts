import { MatchingInputError, runPreEventMatching, type RawParticipantInput } from "../matching";
import { compareCanonicalStrings } from "../matching/utils";
import {
  AFFECTION_EXPRESSION_LABELS,
  CHILDREN_PLAN_LABELS,
  DATE_STYLE_LABELS,
  DESIRED_PARTNER_QUALITY_LABELS,
  HOLIDAY_STYLE_LABELS,
  MARRIAGE_VIEW_LABELS,
  REAL_QUESTIONNAIRE_SCHEMA_VERSION,
  RED_FLAG_LABELS,
  RELATIONSHIP_INTENTION_LABELS,
  RELATIONSHIP_VALUE_LABELS,
  SELF_DESCRIBED_QUALITY_LABELS,
  SOCIAL_STYLE_LABELS,
  type QuestionnaireDiagnostic,
  type RealQuestionnaireNormalizationResult,
} from "../questionnaire";
import {
  adaptRealQuestionnaireParticipant,
  REAL_V1_SCORING_MATCHING_CONFIG,
  REAL_V1_SCORING_NORMALIZATION_CONFIG,
} from "../questionnaire-matching-adapter";
import type {
  EventIntakeDiagnostic,
  RealV1EventMatchingInput,
  RealV1EventMatchingResult,
  RealV1EventParticipantRecord,
} from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const questionnaireCodes = new Set([
  "INVALID_RESPONSE_TYPE", "REQUIRED_FIELD_MISSING", "INVALID_FIELD_TYPE",
  "INVALID_INTEGER", "INTEGER_OUT_OF_RANGE", "UNKNOWN_OPTION",
  "INVALID_MULTI_SELECT_ITEM", "DUPLICATE_SELECTION_COLLAPSED",
  "SELECTION_LIMIT_EXCEEDED", "Q11_ZERO_RANGE_AMBIGUITY",
]);

const questionnaireFields = [
  "name", "email", "socialHandle", "gender", "age", "height",
  "threeWordDescription", "profession", "hobbies", "relationshipIntention",
  "sharedInterestsImportance", "relationshipValues", "desiredPartnerQualities",
  "socialStyle", "childrenPlan", "affectionExpression", "selfDescribedQualities",
  "biggestRedFlag", "perfectDateNight", "holidayPreference", "marriageView",
];
const questionnairePaths = new Set(questionnaireFields);

function isStableQuestionnairePath(value: unknown): value is string {
  if (value === "$") return true;
  if (typeof value !== "string") return false;
  const match = /^([A-Za-z]+)(?:\[\d+\])?$/.exec(value);
  return match !== null && questionnairePaths.has(match[1]);
}

function isSafeDiagnostic(value: unknown): value is QuestionnaireDiagnostic {
  return isRecord(value) &&
    (value.severity === "error" || value.severity === "warning") &&
    typeof value.code === "string" && questionnaireCodes.has(value.code) &&
    isStableQuestionnairePath(value.path) &&
    (value.details === undefined ||
      (isRecord(value.details) && Object.values(value.details).every((detail) =>
        typeof detail === "string" ||
        typeof detail === "boolean" ||
        (typeof detail === "number" && Number.isFinite(detail)))));
}

function stringOrNull(value: unknown): boolean {
  return value === null || typeof value === "string";
}

function integerOrNull(value: unknown): boolean {
  return value === null || (typeof value === "number" && Number.isSafeInteger(value));
}

function tokensFrom(table: Readonly<Record<string, string>>): ReadonlySet<string> {
  return new Set(Object.values(table));
}

const signalTokens = {
  relationshipIntention: tokensFrom(RELATIONSHIP_INTENTION_LABELS),
  relationshipValues: tokensFrom(RELATIONSHIP_VALUE_LABELS),
  desiredPartnerQualities: tokensFrom(DESIRED_PARTNER_QUALITY_LABELS),
  socialStyle: tokensFrom(SOCIAL_STYLE_LABELS),
  childrenPlan: tokensFrom(CHILDREN_PLAN_LABELS),
  affectionExpression: tokensFrom(AFFECTION_EXPRESSION_LABELS),
  selfDescribedQualities: tokensFrom(SELF_DESCRIBED_QUALITY_LABELS),
  redFlagPreference: tokensFrom(RED_FLAG_LABELS),
  dateStyle: tokensFrom(DATE_STYLE_LABELS),
  holidayStyle: tokensFrom(HOLIDAY_STYLE_LABELS),
  marriageView: tokensFrom(MARRIAGE_VIEW_LABELS),
} as const;

function tokenOrNull(value: unknown, allowed: ReadonlySet<string>): boolean {
  return value === null || (typeof value === "string" && allowed.has(value));
}

function tokenArrayOrNull(value: unknown, allowed: ReadonlySet<string>): boolean {
  return value === null ||
    (Array.isArray(value) && value.every((item) => typeof item === "string" && allowed.has(item)));
}

/** Validate the public result's runtime shape before handing it to the typed adapter. */
function isUsableQuestionnaireResult(value: unknown): value is RealQuestionnaireNormalizationResult {
  if (!isRecord(value) || value.schemaVersion !== REAL_QUESTIONNAIRE_SCHEMA_VERSION ||
    typeof value.valid !== "boolean" || !Array.isArray(value.diagnostics) ||
    !value.diagnostics.every(isSafeDiagnostic) || !isRecord(value.normalized)) return false;
  const { identity, profile, matchingSignals } = value.normalized;
  if (!isRecord(identity) || !isRecord(profile) || !isRecord(matchingSignals)) return false;
  if (![identity.name, identity.email, identity.socialHandle].every(stringOrNull)) return false;
  if (profile.gender !== null && profile.gender !== "woman" && profile.gender !== "man") return false;
  if (!integerOrNull(profile.age) || !integerOrNull(profile.heightCm) ||
    ![profile.threeWordDescriptionRaw, profile.profession, profile.hobbiesRaw].every(stringOrNull)) return false;
  const sharedImportance = matchingSignals.sharedInterestsImportance;
  if (sharedImportance !== null &&
    !(typeof sharedImportance === "number" && Number.isSafeInteger(sharedImportance) &&
      sharedImportance >= 0 && sharedImportance <= 10)) return false;
  for (const key of [
    "relationshipIntention", "socialStyle", "childrenPlan", "affectionExpression",
    "redFlagPreference", "dateStyle", "holidayStyle", "marriageView",
  ] as const) {
    if (!tokenOrNull(matchingSignals[key], signalTokens[key])) return false;
  }
  for (const key of [
    "relationshipValues", "desiredPartnerQualities", "selfDescribedQualities",
  ] as const) {
    if (!tokenArrayOrNull(matchingSignals[key], signalTokens[key])) return false;
  }
  return true;
}

const stageOrder = { intake: 0, questionnaire: 1, adapter: 2 } as const;
function sortDiagnostics(diagnostics: EventIntakeDiagnostic[]): EventIntakeDiagnostic[] {
  return diagnostics.sort((a, b) =>
    compareCanonicalStrings(a.participantId, b.participantId) ||
    stageOrder[a.stage] - stageOrder[b.stage] ||
    compareCanonicalStrings(a.path, b.path) ||
    compareCanonicalStrings(a.code, b.code) ||
    compareCanonicalStrings(a.severity, b.severity));
}

function requireId(value: unknown, code: string, label: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new MatchingInputError(code, `${label} must be a non-empty opaque string.`);
  }
  return value.trim();
}

function validateBatch(input: RealV1EventMatchingInput): {
  runId: string;
  eventId: string;
  records: readonly RealV1EventParticipantRecord[];
} {
  if (!isRecord(input)) throw new MatchingInputError("INVALID_EVENT_INPUT", "Event input must be an object.");
  const runId = requireId(input.runId, "INVALID_RUN_ID", "runId");
  const eventId = requireId(input.eventId, "INVALID_EVENT_ID", "eventId");
  if (input.eventPolicy !== "woman-man") {
    throw new MatchingInputError("INVALID_EVENT_POLICY", "eventPolicy must be woman-man.");
  }
  if (!Array.isArray(input.participants)) {
    throw new MatchingInputError("INVALID_PARTICIPANTS", "participants must be an array.");
  }
  const ids = new Set<string>();
  for (const record of input.participants) {
    if (!isRecord(record)) {
      throw new MatchingInputError("INVALID_PARTICIPANT_RECORD", "Every participant record must be an object.");
    }
    const id = requireId(record.participantId, "INVALID_PARTICIPANT_ID", "participantId");
    const recordEventId = requireId(record.eventId, "INVALID_PARTICIPANT_EVENT_ID", "participant eventId");
    if (ids.has(id)) {
      throw new MatchingInputError("DUPLICATE_PARTICIPANT_ID", "Participant IDs must be unique after trimming.");
    }
    ids.add(id);
    if (recordEventId !== eventId) {
      throw new MatchingInputError("MULTIPLE_EVENT_IDS", "Every participant must belong to the requested event.");
    }
  }
  return {
    runId,
    eventId,
    records: [...input.participants].sort((a, b) =>
      compareCanonicalStrings(a.participantId.trim(), b.participantId.trim())),
  };
}

/** In-memory event coordination only: the existing runner owns all matching decisions. */
export function runRealV1EventMatching(input: RealV1EventMatchingInput): RealV1EventMatchingResult {
  const { runId, eventId, records } = validateBatch(input);
  const participants: RawParticipantInput[] = [];
  const rejectedParticipantIds: string[] = [];
  const intakeDiagnostics: EventIntakeDiagnostic[] = [];

  for (const record of records) {
    const participantId = record.participantId.trim();
    if (!isUsableQuestionnaireResult(record.questionnaire)) {
      rejectedParticipantIds.push(participantId);
      intakeDiagnostics.push({
        participantId, stage: "intake", severity: "error",
        code: "INVALID_QUESTIONNAIRE_RESULT", path: "questionnaire",
      });
      continue;
    }
    for (const diagnostic of record.questionnaire.diagnostics) {
      intakeDiagnostics.push({
        participantId, stage: "questionnaire", severity: diagnostic.severity,
        code: diagnostic.code, path: diagnostic.path,
      });
    }
    const gender = record.questionnaire.normalized.profile.gender;
    if (gender !== "woman" && gender !== "man") {
      rejectedParticipantIds.push(participantId);
      intakeDiagnostics.push({
        participantId, stage: "adapter", severity: "error",
        code: "INVALID_STRUCTURAL_INPUT", path: "Q4.gender",
      });
      continue;
    }
    const adapted = adaptRealQuestionnaireParticipant(record.questionnaire.normalized, {
      participantId,
      eventId,
      status: record.status,
      policyAcceptedGenders: gender === "woman" ? ["man"] : ["woman"],
    }, { mode: "real-v1-scoring" });
    for (const diagnostic of adapted.diagnostics) {
      intakeDiagnostics.push({
        participantId, stage: "adapter", severity: diagnostic.severity,
        code: diagnostic.code, path: diagnostic.path,
      });
    }
    if (adapted.participant === null) rejectedParticipantIds.push(participantId);
    else participants.push(adapted.participant);
  }

  const matching = runPreEventMatching({
    runId, eventId, eventDate: input.eventDate,
    eventAgeEligibility: input.eventAgeEligibility,
    participants,
    normalizationConfig: REAL_V1_SCORING_NORMALIZATION_CONFIG,
    matchingConfig: REAL_V1_SCORING_MATCHING_CONFIG,
    topN: input.topN,
  });
  return {
    intakeStatus: rejectedParticipantIds.length === 0 ? "complete" : "partial",
    eventPolicy: "woman-man",
    submittedParticipantCount: records.length,
    adaptedParticipantCount: participants.length,
    rejectedParticipantIds,
    intakeDiagnostics: sortDiagnostics(intakeDiagnostics),
    scoredPairCount: matching.eligiblePairs.filter((pair) => pair.scoringStatus === "SCORED").length,
    matching,
  };
}

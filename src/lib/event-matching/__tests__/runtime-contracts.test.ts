import { describe, expect, it } from "vitest";
import {
  GENDER_LABELS, RELATIONSHIP_VALUE_LABELS, QUESTIONNAIRE_DIAGNOSTIC_CODES,
  normalizeRealQuestionnaire,
  isQuestionnaireDiagnosticCode, isQuestionnaireDiagnosticPath,
} from "../../questionnaire";
import {
  adaptRealQuestionnaireParticipant, REAL_V1_SCORING_NORMALIZATION_CONFIG,
  REAL_V1_SAFE_MATCHING_CONFIG, REAL_V1_SAFE_NORMALIZATION_CONFIG,
  isRealQuestionnaireAdapterDiagnosticCodePath,
} from "../../questionnaire-matching-adapter";
import {
  isMatchingNormalizationDiagnosticCode,
  isRealV1OrganizerSafeMatchingDiagnosticPath,
  isMatchingDimensionReasonCode, isMatchingExclusionCode,
  isMatchingConstraintCode, isMatchingPairWarningCode,
  type RawParticipantInput,
} from "../../matching";
import { normalizeParticipants } from "../../matching/normalization";
import { scoreDirection } from "../../matching/scoring";
import {
  isEventIntakeDiagnosticCodePath, runRealV1EventMatching,
  type RealV1EventParticipantRecord,
} from "../index";

function productionLabel(table: Readonly<Record<string, string>>, token: string): string {
  const entry = Object.entries(table).find(([label, value]) =>
    value === token && /[\u0400-\u04ff]/.test(label));
  if (!entry) throw new Error("Synthetic test label unavailable");
  return entry[0];
}

function questionnaire(gender: "woman" | "man", extra: Record<string, unknown> = {}) {
  return normalizeRealQuestionnaire({
    name: "Synthetic Person", email: "synthetic@example.test", socialHandle: "@synthetic",
    gender: productionLabel(GENDER_LABELS, gender), age: 30, height: 170,
    relationshipValues: [productionLabel(RELATIONSHIP_VALUE_LABELS, "trust")],
    ...extra,
  });
}

function record(id: string, gender: "woman" | "man", extra: Record<string, unknown> = {}): RealV1EventParticipantRecord {
  return {
    participantId: id, eventId: "synthetic-event", status: "eligible",
    questionnaire: questionnaire(gender, extra),
  };
}

function event(participants: readonly RealV1EventParticipantRecord[]) {
  return runRealV1EventMatching({
    runId: "synthetic-run", eventId: "synthetic-event", eventDate: "2026-09-13",
    eventAgeEligibility: { woman: { minAge: 25, maxAge: 38 }, man: { minAge: 25, maxAge: 38 } },
    eventPolicy: "woman-man", participants,
  });
}

describe("producer-owned runtime contracts", () => {
  it("accepts paths and codes emitted by the questionnaire, never arbitrary syntax", () => {
    const labels = Object.keys(RELATIONSHIP_VALUE_LABELS).filter((key) => /[\u0400-\u04ff]/.test(key));
    const outputs = [
      normalizeRealQuestionnaire(null),
      normalizeRealQuestionnaire({}),
      questionnaire("woman", { age: 31.5, sharedInterestsImportance: 11,
        relationshipValues: [labels[0], labels[0], 8, "PRIVATE_CANARY", ...labels.slice(1, 4)] }),
      questionnaire("woman", { profession: [], sharedInterestsImportance: 0 }),
    ];
    const diagnostics = outputs.flatMap((output) => output.diagnostics);
    for (const diagnostic of diagnostics) {
      expect(isQuestionnaireDiagnosticCode(diagnostic.code)).toBe(true);
      expect(isQuestionnaireDiagnosticPath(diagnostic.path)).toBe(true);
    }
    expect(new Set(diagnostics.map((item) => item.code))).toEqual(new Set(QUESTIONNAIRE_DIAGNOSTIC_CODES));
    expect(diagnostics.some((item) => item.path === "relationshipValues[2]")).toBe(true);
    expect(isQuestionnaireDiagnosticCode("PRIVATE_CANARY")).toBe(false);
    expect(isQuestionnaireDiagnosticCode("unknown_option")).toBe(false);
    expect(isQuestionnaireDiagnosticPath("age[0]")).toBe(false);
    expect(isQuestionnaireDiagnosticPath("relationshipValues[01]")).toBe(false);
    expect(isQuestionnaireDiagnosticPath("privateField")).toBe(false);
  });

  it("validates actual adapter code/path pairs and stage ownership", () => {
    const normalized = questionnaire("woman").normalized;
    const context = { participantId: "w", eventId: "synthetic-event", status: "eligible" as const,
      policyAcceptedGenders: ["man" as const] };
    const invalid = adaptRealQuestionnaireParticipant(normalized, { ...context, participantId: "" });
    const unsupported = adaptRealQuestionnaireParticipant({ ...normalized,
      matchingSignals: { ...normalized.matchingSignals,
        desiredPartnerQualities: ["sense_of_humor"], selfDescribedQualities: ["fun"] },
    }, context);
    for (const diagnostic of [...invalid.diagnostics, ...unsupported.diagnostics]) {
      expect(isRealQuestionnaireAdapterDiagnosticCodePath(diagnostic.code, diagnostic.path)).toBe(true);
      expect(isEventIntakeDiagnosticCodePath("adapter", diagnostic.code, diagnostic.path)).toBe(true);
      expect(isEventIntakeDiagnosticCodePath("questionnaire", diagnostic.code, diagnostic.path)).toBe(false);
    }
    expect(isRealQuestionnaireAdapterDiagnosticCodePath("INVALID_ADAPTER_CONTEXT", "Q5.age")).toBe(false);
    expect(isRealQuestionnaireAdapterDiagnosticCodePath("PRIVATE_CANARY", "context.status")).toBe(false);
    expect(isRealQuestionnaireAdapterDiagnosticCodePath("invalid_adapter_context", "context.status")).toBe(false);
    expect(isEventIntakeDiagnosticCodePath("intake", "INVALID_QUESTIONNAIRE_RESULT", "questionnaire")).toBe(true);
    expect(isEventIntakeDiagnosticCodePath("intake", "UNKNOWN_OPTION", "age")).toBe(false);
  });

  it("validates actual event intake, reasons, exclusions, warnings, hashes, and order", () => {
    const records = [record("w", "woman", { sharedInterestsImportance: 0 }),
      record("m", "man"), record("rejected", "man")];
    const malformed = { ...records[2], questionnaire: {} as RealV1EventParticipantRecord["questionnaire"] };
    const first = event([records[0], records[1], malformed]);
    const reverse = event([malformed, records[1], records[0]]);
    expect(JSON.stringify(first)).toBe(JSON.stringify(reverse));
    expect(first.matching.metadata.inputHash).toBe(reverse.matching.metadata.inputHash);
    expect(first.matching.metadata.configHash).toBe(reverse.matching.metadata.configHash);
    expect(first.matching.eligiblePairs).toHaveLength(1);
    for (const diagnostic of first.intakeDiagnostics) {
      expect(isEventIntakeDiagnosticCodePath(diagnostic.stage, diagnostic.code, diagnostic.path)).toBe(true);
    }
    const pair = first.matching.eligiblePairs[0];
    for (const direction of [pair.aToB, pair.bToA]) {
      for (const dimension of direction.dimensions) {
        for (const reason of dimension.reasonCodes) {
          expect(isMatchingDimensionReasonCode(dimension.dimension, "real-v1-scoring", reason)).toBe(true);
        }
      }
    }
    expect(isMatchingDimensionReasonCode("values", "real-v1-scoring", "RELATIONSHIP_INTENT_SAME")).toBe(false);
    expect(isMatchingDimensionReasonCode("values", "legacy", "VALUES_ALL_SHARED")).toBe(false);
    expect(isMatchingDimensionReasonCode("values", "real-v1-scoring", "PRIVATE_CANARY")).toBe(false);
    expect(isMatchingDimensionReasonCode("values", "real-v1-scoring", "values_all_shared")).toBe(false);
    const excluded = event([record("w", "woman"), { ...record("m", "man"), status: "ineligible" }]);
    expect(excluded.matching.excludedPairs).toHaveLength(1);
    for (const row of excluded.matching.excludedPairs) {
      for (const reason of row.exclusionReasons) {
        expect(isMatchingConstraintCode(reason.code)).toBe(true);
        expect(isMatchingExclusionCode(reason.code)).toBe(true);
      }
    }
    expect(isMatchingConstraintCode("PARTICIPANT_ELIGIBLE")).toBe(true);
    expect(isMatchingExclusionCode("PARTICIPANT_ELIGIBLE")).toBe(false);
    expect(isMatchingExclusionCode("DEAL_BREAKER_CLEAR")).toBe(false);
    expect(isMatchingExclusionCode("PRIVATE_CANARY")).toBe(false);
    expect(pair.warnings.length).toBeGreaterThan(0);
    for (const warning of pair.warnings) expect(isMatchingPairWarningCode(warning.code)).toBe(true);
    expect(isMatchingPairWarningCode("PRIVATE_CANARY")).toBe(false);
  });

  it("rejects a well-shaped result with impossible indexed email diagnostic", () => {
    const valid = questionnaire("woman");
    const malformed = { ...valid, diagnostics: [
      { severity: "error" as const, code: "UNKNOWN_OPTION" as const, path: "email[4]" },
    ] };
    const result = event([{ ...record("w", "woman"), questionnaire: malformed }]);
    expect(result.intakeStatus).toBe("partial");
    expect(result.rejectedParticipantIds).toEqual(["w"]);
    expect(result.intakeDiagnostics).toEqual([{
      participantId: "w", stage: "intake", severity: "error",
      code: "INVALID_QUESTIONNAIRE_RESULT", path: "questionnaire",
    }]);
    expect(JSON.stringify(result)).not.toContain("email[4]");
  });

  it.each([
    "relationshipValues", "desiredPartnerQualities", "selfDescribedQualities",
  ] as const)("passes real indexed %s diagnostics through the stage guard", (field) => {
    const result = event([record("w", "woman", { [field]: ["PRIVATE_CANARY"] })]);
    const emitted = result.intakeDiagnostics.filter((item) => item.stage === "questionnaire");
    expect(emitted).toContainEqual({
      participantId: "w", stage: "questionnaire", severity: "error",
      code: "UNKNOWN_OPTION", path: `${field}[0]`,
    });
    for (const diagnostic of emitted) {
      expect(isEventIntakeDiagnosticCodePath(
        diagnostic.stage, diagnostic.code, diagnostic.path,
      )).toBe(true);
    }
  });

  it("passes actual non-indexed questionnaire diagnostics through the stage guard", () => {
    const result = event([record("w", "woman", { sharedInterestsImportance: 0 })]);
    const emitted = result.intakeDiagnostics.filter((item) => item.stage === "questionnaire");
    expect(emitted).toContainEqual({
      participantId: "w", stage: "questionnaire", severity: "warning",
      code: "Q11_ZERO_RANGE_AMBIGUITY", path: "sharedInterestsImportance",
    });
    for (const diagnostic of emitted) {
      expect(isEventIntakeDiagnosticCodePath(
        diagnostic.stage, diagnostic.code, diagnostic.path,
      )).toBe(true);
    }
  });

  it("keeps caller-key diagnostics in the direct engine but outside real-v1 organizer-safe paths", () => {
    const normalized = questionnaire("woman").normalized;
    const adapted = adaptRealQuestionnaireParticipant(normalized, {
      participantId: "w", eventId: "synthetic-event", status: "eligible",
      policyAcceptedGenders: ["man"],
    });
    expect(adapted.participant).not.toBeNull();
    const input = adapted.participant as RawParticipantInput;
    const raw: RawParticipantInput = { ...input, facts: { PRIVATE_CANARY: "value" },
      answers: { ...input.answers, lifestyle: { PRIVATE_CANARY: {} },
        communication: { PRIVATE_CANARY: {} } } };
    const diagnostics = normalizeParticipants([raw], REAL_V1_SCORING_NORMALIZATION_CONFIG).diagnostics;
    for (const item of diagnostics) expect(isMatchingNormalizationDiagnosticCode(item.code)).toBe(true);
    for (const path of ["facts.PRIVATE_CANARY", "answers.lifestyle.PRIVATE_CANARY",
      "answers.communication.PRIVATE_CANARY"]) {
      expect(diagnostics.some((item) => item.path === path)).toBe(true);
      expect(isRealV1OrganizerSafeMatchingDiagnosticPath(path)).toBe(false);
    }
    expect(isRealV1OrganizerSafeMatchingDiagnosticPath("answers.values.state")).toBe(true);
    expect(isRealV1OrganizerSafeMatchingDiagnosticPath("answers.values.items[0].importance")).toBe(true);
    expect(isRealV1OrganizerSafeMatchingDiagnosticPath("answers.values.PRIVATE_CANARY")).toBe(false);
    expect(isRealV1OrganizerSafeMatchingDiagnosticPath("answers.profession.value")).toBe(false);
    expect(isRealV1OrganizerSafeMatchingDiagnosticPath("answers.relationshipIntent.preference.value")).toBe(false);
    expect(isMatchingNormalizationDiagnosticCode("PRIVATE_CANARY")).toBe(false);
    expect(isMatchingNormalizationDiagnosticCode("unknown_option")).toBe(false);
  });

  it("accepts finite dynamic reasons emitted by the unchanged legacy scorer", () => {
    const woman = adaptRealQuestionnaireParticipant(questionnaire("woman").normalized, {
      participantId: "w", eventId: "synthetic-event", status: "eligible",
      policyAcceptedGenders: ["man"],
    }).participant!;
    const man = adaptRealQuestionnaireParticipant(questionnaire("man").normalized, {
      participantId: "m", eventId: "synthetic-event", status: "eligible",
      policyAcceptedGenders: ["woman"],
    }).participant!;
    const normalized = normalizeParticipants([woman, man], REAL_V1_SAFE_NORMALIZATION_CONFIG);
    expect(normalized.diagnostics).toEqual([]);
    const direction = scoreDirection(normalized.participants[0], normalized.participants[1],
      REAL_V1_SAFE_MATCHING_CONFIG, REAL_V1_SAFE_NORMALIZATION_CONFIG);
    expect(direction.dimensions.some((item) => item.reasonCodes.some((code) =>
      code.startsWith("RELATIONSHIP_INTENT_")))).toBe(true);
    for (const dimension of direction.dimensions) {
      for (const code of dimension.reasonCodes) {
        expect(isMatchingDimensionReasonCode(dimension.dimension, "legacy", code)).toBe(true);
      }
    }
    expect(isMatchingDimensionReasonCode("values", "legacy", "RELATIONSHIP_INTENT_SUBJECT_MISSING")).toBe(false);
  });
});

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
} from "./tokens";
import type {
  NormalizedRealQuestionnaire,
  QuestionnaireDiagnostic,
  QuestionnaireDiagnosticCode,
  QuestionnaireDiagnosticSeverity,
  RealQuestionnaireNormalizationResult,
} from "./types";

type DiagnosticDetails = Readonly<
  Record<string, string | number | boolean>
>;
type AddDiagnostic = (
  severity: QuestionnaireDiagnosticSeverity,
  code: QuestionnaireDiagnosticCode,
  path: string,
  details?: DiagnosticDetails,
) => void;
type LabelMap<Token extends string> = Readonly<Record<string, Token>>;

function compareCodeUnits(left: string, right: string): number {
  if (left < right) {
    return -1;
  }
  if (left > right) {
    return 1;
  }
  return 0;
}

function stableDetails(details: DiagnosticDetails | undefined): string {
  if (details === undefined) {
    return "";
  }

  return JSON.stringify(
    Object.fromEntries(
      Object.entries(details).sort(([left], [right]) =>
        compareCodeUnits(left, right),
      ),
    ),
  );
}

function sortDiagnostics(
  diagnostics: readonly QuestionnaireDiagnostic[],
): QuestionnaireDiagnostic[] {
  return [...diagnostics].sort(
    (left, right) =>
      compareCodeUnits(left.path, right.path) ||
      compareCodeUnits(left.code, right.code) ||
      compareCodeUnits(left.severity, right.severity) ||
      compareCodeUnits(stableDetails(left.details), stableDetails(right.details)),
  );
}

function receivedType(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  if (typeof value === "number" && Number.isNaN(value)) {
    return "nan";
  }
  return typeof value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function emptyQuestionnaire(): NormalizedRealQuestionnaire {
  return {
    identity: {
      name: null,
      email: null,
      socialHandle: null,
    },
    profile: {
      gender: null,
      age: null,
      heightCm: null,
      threeWordDescriptionRaw: null,
      profession: null,
      hobbiesRaw: null,
    },
    matchingSignals: {
      relationshipIntention: null,
      sharedInterestsImportance: null,
      relationshipValues: null,
      desiredPartnerQualities: null,
      socialStyle: null,
      childrenPlan: null,
      affectionExpression: null,
      selfDescribedQualities: null,
      redFlagPreference: null,
      dateStyle: null,
      holidayStyle: null,
      marriageView: null,
    },
  };
}

function isMissingValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim().length === 0)
  );
}

function normalizeText(
  value: unknown,
  path: string,
  required: boolean,
  addDiagnostic: AddDiagnostic,
): string | null {
  if (isMissingValue(value)) {
    if (required) {
      addDiagnostic("error", "REQUIRED_FIELD_MISSING", path);
    }
    return null;
  }

  if (typeof value !== "string") {
    addDiagnostic("error", "INVALID_FIELD_TYPE", path, {
      expected: "string",
      receivedType: receivedType(value),
    });
    return null;
  }

  return value.trim();
}

function parseSafeInteger(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) ? value : null;
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!/^[+-]?\d+$/.test(trimmed)) {
    return null;
  }

  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function normalizeInteger(
  value: unknown,
  path: string,
  required: boolean,
  addDiagnostic: AddDiagnostic,
): number | null {
  if (isMissingValue(value)) {
    if (required) {
      addDiagnostic("error", "REQUIRED_FIELD_MISSING", path);
    }
    return null;
  }

  if (typeof value !== "number" && typeof value !== "string") {
    addDiagnostic("error", "INVALID_FIELD_TYPE", path, {
      expected: "safe integer number or base-10 integer string",
      receivedType: receivedType(value),
    });
    return null;
  }

  const normalized = parseSafeInteger(value);
  if (normalized === null) {
    addDiagnostic("error", "INVALID_INTEGER", path, {
      receivedType: receivedType(value),
    });
    return null;
  }

  return normalized;
}

function normalizeCategorical<Token extends string>(
  value: unknown,
  labels: LabelMap<Token>,
  path: string,
  required: boolean,
  addDiagnostic: AddDiagnostic,
): Token | null {
  if (isMissingValue(value)) {
    if (required) {
      addDiagnostic("error", "REQUIRED_FIELD_MISSING", path);
    }
    return null;
  }

  if (typeof value !== "string") {
    addDiagnostic("error", "INVALID_FIELD_TYPE", path, {
      expected: "string",
      receivedType: receivedType(value),
    });
    return null;
  }

  const normalizedLabel = value.trim().normalize("NFKC");
  if (!Object.prototype.hasOwnProperty.call(labels, normalizedLabel)) {
    addDiagnostic("error", "UNKNOWN_OPTION", path);
    return null;
  }

  return labels[normalizedLabel];
}

function normalizeMultiSelect<Token extends string>(
  value: unknown,
  labels: LabelMap<Token>,
  path: string,
  addDiagnostic: AddDiagnostic,
  maximum?: number,
): readonly Token[] | null {
  if (value === undefined || value === null) {
    return null;
  }

  if (!Array.isArray(value)) {
    addDiagnostic("error", "INVALID_FIELD_TYPE", path, {
      expected: "array",
      receivedType: receivedType(value),
    });
    return null;
  }

  const counts = new Map<Token, number>();

  for (const [index, item] of value.entries()) {
    const itemPath = `${path}[${index}]`;
    if (typeof item !== "string" || item.trim().length === 0) {
      addDiagnostic("error", "INVALID_MULTI_SELECT_ITEM", itemPath, {
        expected: "non-empty string",
        receivedType: receivedType(item),
      });
      continue;
    }

    const normalizedLabel = item.trim().normalize("NFKC");
    if (!Object.prototype.hasOwnProperty.call(labels, normalizedLabel)) {
      addDiagnostic("error", "UNKNOWN_OPTION", itemPath);
      continue;
    }

    const token = labels[normalizedLabel];
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }

  const tokens = [...counts.keys()].sort(compareCodeUnits);
  for (const token of tokens) {
    if ((counts.get(token) ?? 0) > 1) {
      addDiagnostic("warning", "DUPLICATE_SELECTION_COLLAPSED", path, {
        canonicalToken: token,
      });
    }
  }

  if (maximum !== undefined && tokens.length > maximum) {
    addDiagnostic("error", "SELECTION_LIMIT_EXCEEDED", path, {
      actual: tokens.length,
      maximum,
    });
  }

  return tokens;
}

export function normalizeRealQuestionnaire(
  input: unknown,
): RealQuestionnaireNormalizationResult {
  if (!isRecord(input)) {
    return {
      schemaVersion: REAL_QUESTIONNAIRE_SCHEMA_VERSION,
      normalized: emptyQuestionnaire(),
      diagnostics: [
        {
          severity: "error",
          code: "INVALID_RESPONSE_TYPE",
          path: "$",
          details: {
            expected: "object",
            receivedType: receivedType(input),
          },
        },
      ],
      valid: false,
    };
  }

  const diagnostics: QuestionnaireDiagnostic[] = [];
  const addDiagnostic: AddDiagnostic = (severity, code, path, details) => {
    diagnostics.push({ severity, code, path, details });
  };

  const sharedInterestsImportance = normalizeInteger(
    input.sharedInterestsImportance,
    "sharedInterestsImportance",
    false,
    addDiagnostic,
  );

  let normalizedSharedInterestsImportance = sharedInterestsImportance;
  if (
    sharedInterestsImportance !== null &&
    (sharedInterestsImportance < 0 || sharedInterestsImportance > 10)
  ) {
    addDiagnostic("error", "INTEGER_OUT_OF_RANGE", "sharedInterestsImportance", {
      maximum: 10,
      minimum: 0,
    });
    normalizedSharedInterestsImportance = null;
  } else if (sharedInterestsImportance === 0) {
    addDiagnostic(
      "warning",
      "Q11_ZERO_RANGE_AMBIGUITY",
      "sharedInterestsImportance",
    );
  }

  const normalized: NormalizedRealQuestionnaire = {
    identity: {
      name: normalizeText(input.name, "name", true, addDiagnostic),
      email: normalizeText(input.email, "email", true, addDiagnostic),
      socialHandle: normalizeText(
        input.socialHandle,
        "socialHandle",
        true,
        addDiagnostic,
      ),
    },
    profile: {
      gender: normalizeCategorical(
        input.gender,
        GENDER_LABELS,
        "gender",
        true,
        addDiagnostic,
      ),
      age: normalizeInteger(input.age, "age", true, addDiagnostic),
      heightCm: normalizeInteger(input.height, "height", true, addDiagnostic),
      threeWordDescriptionRaw: normalizeText(
        input.threeWordDescription,
        "threeWordDescription",
        false,
        addDiagnostic,
      ),
      profession: normalizeText(
        input.profession,
        "profession",
        false,
        addDiagnostic,
      ),
      hobbiesRaw: normalizeText(
        input.hobbies,
        "hobbies",
        false,
        addDiagnostic,
      ),
    },
    matchingSignals: {
      relationshipIntention: normalizeCategorical(
        input.relationshipIntention,
        RELATIONSHIP_INTENTION_LABELS,
        "relationshipIntention",
        false,
        addDiagnostic,
      ),
      sharedInterestsImportance: normalizedSharedInterestsImportance,
      relationshipValues: normalizeMultiSelect(
        input.relationshipValues,
        RELATIONSHIP_VALUE_LABELS,
        "relationshipValues",
        addDiagnostic,
        3,
      ),
      desiredPartnerQualities: normalizeMultiSelect(
        input.desiredPartnerQualities,
        DESIRED_PARTNER_QUALITY_LABELS,
        "desiredPartnerQualities",
        addDiagnostic,
      ),
      socialStyle: normalizeCategorical(
        input.socialStyle,
        SOCIAL_STYLE_LABELS,
        "socialStyle",
        false,
        addDiagnostic,
      ),
      childrenPlan: normalizeCategorical(
        input.childrenPlan,
        CHILDREN_PLAN_LABELS,
        "childrenPlan",
        false,
        addDiagnostic,
      ),
      affectionExpression: normalizeCategorical(
        input.affectionExpression,
        AFFECTION_EXPRESSION_LABELS,
        "affectionExpression",
        false,
        addDiagnostic,
      ),
      selfDescribedQualities: normalizeMultiSelect(
        input.selfDescribedQualities,
        SELF_DESCRIBED_QUALITY_LABELS,
        "selfDescribedQualities",
        addDiagnostic,
      ),
      redFlagPreference: normalizeCategorical(
        input.biggestRedFlag,
        RED_FLAG_LABELS,
        "biggestRedFlag",
        false,
        addDiagnostic,
      ),
      dateStyle: normalizeCategorical(
        input.perfectDateNight,
        DATE_STYLE_LABELS,
        "perfectDateNight",
        false,
        addDiagnostic,
      ),
      holidayStyle: normalizeCategorical(
        input.holidayPreference,
        HOLIDAY_STYLE_LABELS,
        "holidayPreference",
        false,
        addDiagnostic,
      ),
      marriageView: normalizeCategorical(
        input.marriageView,
        MARRIAGE_VIEW_LABELS,
        "marriageView",
        false,
        addDiagnostic,
      ),
    },
  };

  const orderedDiagnostics = sortDiagnostics(diagnostics);
  return {
    schemaVersion: REAL_QUESTIONNAIRE_SCHEMA_VERSION,
    normalized,
    diagnostics: orderedDiagnostics,
    valid: orderedDiagnostics.every(({ severity }) => severity !== "error"),
  };
}

import type {
  Gender,
  RawParticipantInput,
  RawQuestionnaireAnswers,
  RawScaleMatchAnswer,
} from "../types";

interface ParticipantOverrides
  extends Partial<Omit<RawParticipantInput, "answers" | "gender" | "participantId">> {
  readonly answers?: Partial<RawQuestionnaireAnswers>;
}

function categorical(self: string) {
  return {
    self: { state: "answered" as const, value: self },
    preference: { state: "missing" as const },
  };
}

function scaleAnswer(value: number): RawScaleMatchAnswer {
  return {
    self: { state: "answered", value },
    preference: { state: "answered", min: value, max: value },
  };
}

function scales(keys: readonly string[], value: number) {
  return Object.fromEntries(keys.map((key) => [key, scaleAnswer(value)]));
}

export function makeParticipant(
  participantId: string,
  gender: Gender,
  overrides: ParticipantOverrides = {},
): RawParticipantInput {
  const baseAnswers: RawQuestionnaireAnswers = {
    relationshipIntent: categorical("long_term"),
    familyPlan: categorical("wants_children"),
    values: {
      state: "answered",
      items: [
        { value: "family", importance: 3 },
        { value: "honesty", importance: 2 },
        { value: "growth", importance: 1 },
      ],
    },
    selfQualities: {
      state: "answered",
      values: ["honest", "kind", "reliable"],
    },
    desiredQualities: {
      state: "answered",
      items: [
        { value: "kind", importance: 3 },
        { value: "honest", importance: 2 },
      ],
    },
    lifestyle: scales(
      ["activity", "nightlife", "social_frequency", "travel_frequency"],
      3,
    ),
    interests: {
      state: "answered",
      items: [
        { value: "hiking", importance: 3 },
        { value: "travel", importance: 2 },
      ],
    },
    communication: scales(
      ["affection", "contact_frequency", "directness"],
      3,
    ),
    profession: { state: "answered", value: "synthetic profession" },
  };

  return {
    participantId,
    eventId: overrides.eventId ?? "event-1",
    questionnaireVersion:
      overrides.questionnaireVersion ?? "synthetic-v1",
    gender,
    age: overrides.age ?? 30,
    status: overrides.status ?? "eligible",
    acceptedGenders:
      overrides.acceptedGenders ?? [gender === "woman" ? "man" : "woman"],
    preferredAgeRange: overrides.preferredAgeRange ?? { min: 18, max: 100 },
    dealBreakers: overrides.dealBreakers ?? [],
    facts: overrides.facts ?? {
      smoking: "never",
      has_children: false,
      has_pets: false,
    },
    answers: { ...baseAnswers, ...overrides.answers },
  };
}

export function buildHandAuthoredFixture(): RawParticipantInput[] {
  return [
    makeParticipant("W1", "woman", {
      dealBreakers: [
        { factKey: "smoking", operator: "equals", value: "regularly" },
      ],
    }),
    makeParticipant("W2", "woman", {
      age: 35,
      answers: {
        relationshipIntent: categorical("marriage"),
        values: {
          state: "answered",
          items: [
            { value: "empathy", importance: 3 },
            { value: "stability", importance: 2 },
          ],
        },
        interests: {
          state: "answered",
          items: [
            { value: "culture", importance: 3 },
            { value: "cooking", importance: 2 },
          ],
        },
      },
    }),
    makeParticipant("W3", "woman", {
      age: 29,
      answers: {
        familyPlan: categorical("open_to_children"),
        values: {
          state: "answered",
          items: [
            { value: "growth", importance: 3 },
            { value: "adventure", importance: 2 },
          ],
        },
      },
    }),
    makeParticipant("W4", "woman", { age: 38, status: "withdrawn" }),
    makeParticipant("M1", "man", {
      age: 31,
      answers: {
        values: {
          state: "answered",
          items: [
            { value: "growth", importance: 3 },
            { value: "family", importance: 2 },
          ],
        },
      },
    }),
    makeParticipant("M2", "man", {
      age: 37,
      answers: {
        relationshipIntent: categorical("marriage"),
        values: {
          state: "answered",
          items: [
            { value: "empathy", importance: 3 },
            { value: "stability", importance: 2 },
          ],
        },
        interests: {
          state: "answered",
          items: [
            { value: "culture", importance: 3 },
            { value: "cooking", importance: 2 },
          ],
        },
      },
    }),
    makeParticipant("M3", "man", {
      age: 30,
      answers: { familyPlan: categorical("open_to_children") },
    }),
    makeParticipant("M4", "man", {
      age: 40,
      facts: {
        smoking: "regularly",
        has_children: false,
        has_pets: false,
      },
      answers: { relationshipIntent: categorical("casual") },
    }),
  ];
}

export function buildDirectionalScoringFixture(): RawParticipantInput[] {
  const exactScales = (value: number) =>
    Object.fromEntries(
      ["activity", "nightlife", "social_frequency", "travel_frequency"].map(
        (key) => [key, scaleAnswer(value)],
      ),
    );
  const exactCommunication = (value: number) =>
    Object.fromEntries(
      ["affection", "contact_frequency", "directness"].map((key) => [
        key,
        scaleAnswer(value),
      ]),
    );

  return [
    makeParticipant("W1", "woman", {
      answers: {
        values: {
          state: "answered",
          items: [
            { value: "family", importance: 3 },
            { value: "honesty", importance: 1 },
          ],
        },
        selfQualities: {
          state: "answered",
          values: ["kind", "honest", "funny", "reliable"],
        },
        desiredQualities: {
          state: "answered",
          items: [
            { value: "kind", importance: 3 },
            { value: "funny", importance: 1 },
          ],
        },
        lifestyle: exactScales(3),
        interests: {
          state: "answered",
          items: [
            { value: "hiking", importance: 3 },
            { value: "cooking", importance: 1 },
          ],
        },
        communication: exactCommunication(3),
      },
    }),
    makeParticipant("M1", "man", {
      answers: {
        values: {
          state: "answered",
          items: [
            { value: "family", importance: 3 },
            { value: "growth", importance: 1 },
          ],
        },
        selfQualities: { state: "answered", values: ["kind", "reliable"] },
        desiredQualities: {
          state: "answered",
          items: [
            { value: "kind", importance: 3 },
            { value: "honest", importance: 1 },
          ],
        },
        lifestyle: exactScales(4),
        interests: {
          state: "answered",
          items: [
            { value: "hiking", importance: 3 },
            { value: "music", importance: 1 },
          ],
        },
        communication: exactCommunication(4),
      },
    }),
  ];
}

export function buildScaleFixture(): RawParticipantInput[] {
  const participants: RawParticipantInput[] = [];

  for (let index = 1; index <= 50; index += 1) {
    const suffix = index.toString().padStart(2, "0");
    const variant = index % 5;
    const relationship = variant === 0 ? "marriage" : "long_term";
    const family = variant === 1 ? "open_to_children" : "wants_children";
    const lifestyleValue = (2 + (index % 3)) as 2 | 3 | 4;

    participants.push(
      makeParticipant(`W${suffix}`, "woman", {
        age: 24 + (index % 16),
        answers: {
          relationshipIntent: categorical(relationship),
          familyPlan: categorical(family),
          lifestyle: scales(
            ["activity", "nightlife", "social_frequency", "travel_frequency"],
            lifestyleValue,
          ),
        },
      }),
      makeParticipant(`M${suffix}`, "man", {
        age: 25 + (index % 16),
        answers: {
          relationshipIntent: categorical(relationship),
          familyPlan: categorical(family),
          lifestyle: scales(
            ["activity", "nightlife", "social_frequency", "travel_frequency"],
            lifestyleValue,
          ),
        },
      }),
    );
  }

  return participants;
}


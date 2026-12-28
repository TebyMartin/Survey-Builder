type ConditionalAnswer = {
  questionId: string;
  value?: string | null;
  options?: readonly (string | { questionOptionId: string })[];
  matrix?: readonly { value?: string | null }[];
  matrixAnswers?: readonly { value: string | null }[];
  composite?: readonly { value?: string | null }[];
  compositeAnswers?: readonly { value: string | null }[];
};

type ConditionalQuestion = {
  id?: string;
  showWhenQuestionId: string | null;
  showWhenValue: string | null;
  options?: readonly ConditionalOption[];
  compositeFields?: readonly {
    options?: readonly ConditionalOption[];
  }[];
};

type ConditionalAnswerValue = string | string[] | null;

type ConditionalOption = {
  id: string;
  value?: string | null;
  label: string;
};

function getStoredValues(value: string | null | undefined): string[] {
  if (value == null || value === "") return [];

  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.flatMap((item) => getStoredValues(String(item ?? "")));
    }
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "options" in parsed &&
      Array.isArray(parsed.options)
    ) {
      return parsed.options.flatMap((item) =>
        getStoredValues(String(item ?? "")),
      );
    }
  } catch {
    return [value];
  }

  return [value];
}

export function buildConditionalAnswers(
  answers: Iterable<ConditionalAnswer>,
): Map<string, ConditionalAnswerValue> {
  const conditionalAnswers = new Map<string, ConditionalAnswerValue>();

  for (const answer of answers) {
    if (answer.compositeAnswers?.length) {
      conditionalAnswers.set(
        answer.questionId,
        answer.compositeAnswers.flatMap((item) => getStoredValues(item.value)),
      );
    } else if (answer.composite?.length) {
      conditionalAnswers.set(
        answer.questionId,
        answer.composite.flatMap((item) => getStoredValues(item.value)),
      );
    } else if (answer.options?.length) {
      conditionalAnswers.set(
        answer.questionId,
        answer.options.map((option) =>
          typeof option === "string" ? option : option.questionOptionId,
        ),
      );
    } else if (answer.matrixAnswers?.length) {
      conditionalAnswers.set(
        answer.questionId,
        answer.matrixAnswers.flatMap((item) =>
          getStoredValues(item.value),
        ),
      );
    } else if (answer.matrix?.length) {
      conditionalAnswers.set(
        answer.questionId,
        answer.matrix.flatMap((item) => getStoredValues(item.value)),
      );
    } else {
      conditionalAnswers.set(answer.questionId, answer.value ?? null);
    }
  }

  return conditionalAnswers;
}

export function isQuestionVisible(
  question: ConditionalQuestion,
  answers: ReadonlyMap<string, ConditionalAnswerValue>,
  questions: readonly ConditionalQuestion[] = [],
): boolean {
  if (!question.showWhenQuestionId) {
    return true;
  }

  const controllingAnswer = answers.get(question.showWhenQuestionId);
  const expected = question.showWhenValue?.trim().toLocaleLowerCase("es");
  if (!expected) {
    return false;
  }

  const answerValues = new Set(
    (Array.isArray(controllingAnswer)
      ? controllingAnswer
      : controllingAnswer
        ? [controllingAnswer]
        : []
    ).map((value) => value.trim().toLocaleLowerCase("es")),
  );
  const parentQuestion = questions.find(
    (item) => item.id === question.showWhenQuestionId,
  );
  const optionGroups = [
    parentQuestion?.options ?? [],
    ...(parentQuestion?.compositeFields ?? []).map(
      (field) => field.options ?? [],
    ),
  ];

  for (const options of optionGroups) {
    const matchingOption = options.find((option) =>
      [option.id, option.value, option.label]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.trim().toLocaleLowerCase("es") === expected),
    );
    if (
      matchingOption &&
      [matchingOption.id, matchingOption.value, matchingOption.label]
        .filter((value): value is string => Boolean(value))
        .some((value) =>
          answerValues.has(value.trim().toLocaleLowerCase("es")),
        )
    ) {
      return true;
    }
  }

  return answerValues.has(expected);
}

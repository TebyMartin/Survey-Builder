interface ConditionalQuestion {
  id?: string;
  showWhenQuestionId?: string | null;
  showWhenValue?: string | null;
  options?: {
    id: string;
    value?: string;
    label: string;
  }[];
  compositeFields?: {
    options?: {
      id?: string;
      value?: string;
      label: string;
    }[];
  }[];
}

function collectValues(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "number" || typeof value === "boolean") {
    return [String(value)];
  }
  if (Array.isArray(value)) {
    return value.flatMap(collectValues);
  }
  if (typeof value === "object" && value !== null) {
    return Object.values(value).flatMap(collectValues);
  }
  return [];
}

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("es");
}

export function shouldShowConditionalQuestion(
  question: ConditionalQuestion,
  answers: Record<string, unknown>,
  questions: readonly ConditionalQuestion[] = [],
): boolean {
  if (!question.showWhenQuestionId) return true;
  if (question.showWhenValue == null) return false;

  const expected = normalize(question.showWhenValue);
  const parentQuestion = questions.find(
    (item) => item.id === question.showWhenQuestionId,
  );
  const answerValues = new Set(
    collectValues(answers[question.showWhenQuestionId]).map(normalize),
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
        .some((value) => normalize(value) === expected),
    );
    if (
      matchingOption &&
      [matchingOption.id, matchingOption.value, matchingOption.label]
        .filter((value): value is string => Boolean(value))
        .some((value) => answerValues.has(normalize(value)))
    ) {
      return true;
    }
  }

  return answerValues.has(expected);
}

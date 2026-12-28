import type { QueryClient } from "@tanstack/react-query";
import type { Builder, Question, Section } from "../types/builder";
import type { SurveyMatrixRow, SurveyOption } from "../types/surveys";

function updateBuilderCaches(
  queryClient: QueryClient,
  update: (builder: Builder) => Builder,
) {
  queryClient.setQueriesData<Builder>({ queryKey: ["builder"] }, (builder) =>
    builder ? update(builder) : builder,
  );
}

function updateQuestionInBuilder(
  builder: Builder,
  questionId: string,
  update: (question: Question) => Question,
): Builder {
  for (let sectionIndex = 0; sectionIndex < builder.sections.length; sectionIndex++) {
    const section = builder.sections[sectionIndex];
    const questionIndex = section.questions.findIndex(
      (question) => question.id === questionId,
    );

    if (questionIndex < 0) continue;

    const updatedQuestion = update(section.questions[questionIndex]);
    if (updatedQuestion === section.questions[questionIndex]) return builder;

    const questions = [...section.questions];
    questions[questionIndex] = updatedQuestion;

    const sections = [...builder.sections];
    sections[sectionIndex] = { ...section, questions };

    return { ...builder, sections };
  }

  return builder;
}

function findQuestionInBuilder(
  builder: Builder,
  predicate: (question: Question) => boolean,
) {
  for (const section of builder.sections) {
    const question = section.questions.find(predicate);
    if (question) return question;
  }
  return undefined;
}

export function updateBuilderQuestion(
  queryClient: QueryClient,
  questionId: string,
  changes: Partial<Question>,
) {
  updateBuilderCaches(queryClient, (builder) =>
    updateQuestionInBuilder(builder, questionId, (question) => ({
      ...question,
      ...changes,
    })),
  );
}

export function addBuilderQuestion(
  queryClient: QueryClient,
  sectionId: string,
  question: Question,
) {
  updateBuilderCaches(queryClient, (builder) => {
    const sectionIndex = builder.sections.findIndex(
      (section) => section.id === sectionId,
    );
    if (sectionIndex < 0) return builder;

    const sections = [...builder.sections];
    const section = sections[sectionIndex];
    sections[sectionIndex] = {
      ...section,
      questions: [...section.questions, question].sort(
        (left, right) => left.order - right.order,
      ),
    };
    return { ...builder, sections };
  });
}

export function removeBuilderQuestion(
  queryClient: QueryClient,
  questionId: string,
) {
  updateBuilderCaches(queryClient, (builder) => {
    let changed = false;
    const sections = builder.sections.map((section) => {
      const hasTarget = section.questions.some(
        (question) => question.id === questionId,
      );
      const hasDependents = section.questions.some(
        (question) => question.showWhenQuestionId === questionId,
      );

      if (!hasTarget && !hasDependents) return section;

      changed = true;
      return {
        ...section,
        questions: section.questions
          .filter((question) => question.id !== questionId)
          .map((question) =>
            question.showWhenQuestionId === questionId
              ? {
                  ...question,
                  showWhenQuestionId: null,
                  showWhenValue: null,
                }
              : question,
          ),
      };
    });

    return changed ? { ...builder, sections } : builder;
  });
}

export function updateBuilderSection(
  queryClient: QueryClient,
  sectionId: string,
  changes: Partial<Section>,
) {
  updateBuilderCaches(queryClient, (builder) => {
    const sectionIndex = builder.sections.findIndex(
      (section) => section.id === sectionId,
    );
    if (sectionIndex < 0) return builder;

    const sections = [...builder.sections];
    sections[sectionIndex] = { ...sections[sectionIndex], ...changes };
    return { ...builder, sections };
  });
}

export function addBuilderOption(
  queryClient: QueryClient,
  questionId: string,
  option: SurveyOption,
) {
  updateBuilderCaches(queryClient, (builder) =>
    updateQuestionInBuilder(builder, questionId, (question) => ({
      ...question,
      options: [...(question.options ?? []), option].sort(
        (left, right) => left.order - right.order,
      ),
    })),
  );
}

export function removeBuilderOption(
  queryClient: QueryClient,
  optionId: string,
) {
  updateBuilderCaches(queryClient, (builder) => {
    const question = findQuestionInBuilder(builder, (item) =>
      item.options?.some((option) => option.id === optionId),
    );
    if (!question) return builder;

    return updateQuestionInBuilder(builder, question.id, (current) => ({
      ...current,
      options: current.options?.filter((option) => option.id !== optionId),
    }));
  });
}

export function addBuilderMatrixRow(
  queryClient: QueryClient,
  questionId: string,
  row: SurveyMatrixRow,
) {
  updateBuilderCaches(queryClient, (builder) =>
    updateQuestionInBuilder(builder, questionId, (question) => ({
      ...question,
      matrixRows: [...(question.matrixRows ?? []), row].sort(
        (left, right) => left.order - right.order,
      ),
    })),
  );
}

export function removeBuilderMatrixRow(
  queryClient: QueryClient,
  rowId: string,
) {
  updateBuilderCaches(queryClient, (builder) => {
    const question = findQuestionInBuilder(builder, (item) =>
      item.matrixRows?.some((row) => row.id === rowId),
    );
    if (!question) return builder;

    return updateQuestionInBuilder(builder, question.id, (current) => ({
      ...current,
      matrixRows: current.matrixRows?.filter((row) => row.id !== rowId),
    }));
  });
}

export function updateBuilderOption(
  queryClient: QueryClient,
  optionId: string,
  changes: Partial<SurveyOption>,
) {
  updateBuilderCaches(queryClient, (builder) => {
    const question = findQuestionInBuilder(builder, (item) =>
      item.options?.some((option) => option.id === optionId),
    );
    if (!question) return builder;

    return updateQuestionInBuilder(builder, question.id, (current) => ({
      ...current,
      options: current.options?.map((option) =>
        option.id === optionId ? { ...option, ...changes } : option,
      ),
    }));
  });
}

export function updateBuilderMatrixRow(
  queryClient: QueryClient,
  rowId: string,
  changes: Partial<SurveyMatrixRow>,
) {
  updateBuilderCaches(queryClient, (builder) => {
    const question = findQuestionInBuilder(builder, (item) =>
      item.matrixRows?.some((row) => row.id === rowId),
    );
    if (!question) return builder;

    return updateQuestionInBuilder(builder, question.id, (current) => ({
      ...current,
      matrixRows: current.matrixRows?.map((row) =>
        row.id === rowId ? { ...row, ...changes } : row,
      ),
    }));
  });
}

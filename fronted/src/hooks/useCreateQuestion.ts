import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createQuestion } from "../service/question.service";
import { addBuilderQuestion } from "../utils/updateBuilderCache";

export function useCreateQuestion() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createQuestion,

    onSuccess: (question, variables) => {
      addBuilderQuestion(queryClient, variables.sectionId, {
        ...question,
        options: question.options ?? [],
        matrixRows: question.matrixRows ?? [],
        compositeFields: question.compositeFields ?? [],
      });
    },
  });
}

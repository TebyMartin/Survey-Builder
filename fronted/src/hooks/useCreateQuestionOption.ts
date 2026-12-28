import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createOption } from "../service/questionOption.service";
import { addBuilderOption } from "../utils/updateBuilderCache";

export function useCreateQuestionOption() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createOption,

    onSuccess: (option, variables) => {
      addBuilderOption(queryClient, variables.questionId, option);
    },
  });
}

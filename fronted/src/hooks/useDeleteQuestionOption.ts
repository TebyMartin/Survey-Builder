import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteOption } from "../service/questionOption.service";
import { removeBuilderOption } from "../utils/updateBuilderCache";

export function useDeleteQuestionOption() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteOption,

    onSuccess: (_, optionId) => removeBuilderOption(queryClient, optionId),
  });
}

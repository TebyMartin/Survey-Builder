import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteQuestion } from "../service/question.service";
import { removeBuilderQuestion } from "../utils/updateBuilderCache";

export function useDeleteQuestion() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteQuestion,

    onSuccess: (_, questionId) =>
      removeBuilderQuestion(queryClient, questionId),

    onError: (error) => {
      console.log(error);
    },
  });
}

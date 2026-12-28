import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createMatrixRow } from "../service/questionMatrixRow.service";
import { addBuilderMatrixRow } from "../utils/updateBuilderCache";

export function useCreateQuestionMatrixRow() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createMatrixRow,

    onSuccess: (row, variables) => {
      addBuilderMatrixRow(queryClient, variables.questionId, row);
    },
  });
}

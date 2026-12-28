import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteMatrixRow } from "../service/questionMatrixRow.service";
import { removeBuilderMatrixRow } from "../utils/updateBuilderCache";

export function useDeleteQuestionMatrixRow() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteMatrixRow,

    onSuccess: (_, rowId) => removeBuilderMatrixRow(queryClient, rowId),
  });
}

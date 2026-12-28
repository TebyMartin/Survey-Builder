import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateMatrixRow } from "../service/questionMatrixRow.service";
import { updateBuilderMatrixRow } from "../utils/updateBuilderCache";

export function useUpdateQuestionMatrixRow() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      label,
      order,
    }: {
      id: string;
      label?: string;
      order?: number;
    }) =>
      updateMatrixRow(id, {
        label,
        order,
      }),

    onSuccess: (_, variables) => {
      updateBuilderMatrixRow(queryClient, variables.id, {
        label: variables.label,
        order: variables.order,
      });
    },
  });
}

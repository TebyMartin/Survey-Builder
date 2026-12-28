import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateOption } from "../service/questionOption.service";
import { updateBuilderOption } from "../utils/updateBuilderCache";

export function useUpdateQuestionOption() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      label,
      value,
      order,
      isOther,
    }: {
      id: string;
      label?: string;
      value?: string;
      order?: number;
      isOther?: boolean;
    }) =>
      updateOption(id, {
        label,
        value,
        order,
        isOther,
      }),

    onSuccess: (_, variables) => {
      updateBuilderOption(queryClient, variables.id, {
        label: variables.label,
        value: variables.value,
        order: variables.order,
        isOther: variables.isOther,
      });
    },
  });
}

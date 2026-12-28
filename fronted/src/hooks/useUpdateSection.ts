import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateSection } from "../service/section.service";
import { updateBuilderSection } from "../utils/updateBuilderCache";

export function useUpdateSection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: updateSection,

    onSuccess: (_, variables) => {
      updateBuilderSection(queryClient, variables.id, variables.data);
    },
  });
}

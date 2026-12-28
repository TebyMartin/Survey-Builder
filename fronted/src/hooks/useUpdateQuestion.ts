import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateQuestion } from "../service/question.service";
import { updateBuilderQuestion } from "../utils/updateBuilderCache";
import { useSnackbar } from "notistack";

export function useUpdateQuestion() {
  const queryClient = useQueryClient();
  const { enqueueSnackbar } = useSnackbar();

  return useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: Parameters<typeof updateQuestion>[1];
    }) =>
      updateQuestion(id, data),

    onMutate: (variables) => {
      if (
        "showWhenQuestionId" in variables.data ||
        "showWhenValue" in variables.data
      ) {
        updateBuilderQuestion(queryClient, variables.id, variables.data);
      }
    },

    onSuccess: (question, variables) => {
      const changes = {
        ...variables.data,
        ...(variables.data.compositeFields !== undefined &&
        question?.compositeFields
          ? { compositeFields: question.compositeFields }
          : {}),
      };
      updateBuilderQuestion(queryClient, variables.id, changes);
    },
    onError: (error) => {
      queryClient.invalidateQueries({ queryKey: ["builder"] });
      const message =
        typeof error === "object" &&
        error !== null &&
        "response" in error &&
        typeof error.response === "object" &&
        error.response !== null &&
        "data" in error.response &&
        typeof error.response.data === "object" &&
        error.response.data !== null &&
        "message" in error.response.data &&
        typeof error.response.data.message === "string"
          ? error.response.data.message
          : "No se pudo actualizar la pregunta.";
      enqueueSnackbar(message, { variant: "error" });
    },
  });
}

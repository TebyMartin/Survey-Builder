import { useEffect, useState } from "react";
import { Stack, Button, TextField, IconButton } from "@mui/material";

import DeleteIcon from "@mui/icons-material/Delete";
import AddIcon from "@mui/icons-material/Add";
import { useDebounce } from "../../../hooks/useDebounce";
import { useCreateQuestionMatrixRow } from "../../../hooks/useCreateQuestionMatrixRow";
import { useUpdateQuestionMatrixRow } from "../../../hooks/useUpdateQuestionMatrixRow";
import { useDeleteQuestionMatrixRow } from "../../../hooks/useDeleteQuestionMatrixRow";
import type { Question } from "../../../types/builder";
import type { SurveyMatrixRow } from "../../../types/surveys";

interface Props {
  question: Question;
}

export default function QuestionMatrixRowsEditor({ question }: Props) {
  const createMutation = useCreateQuestionMatrixRow();
  const deleteMutation = useDeleteQuestionMatrixRow();

  const rows = question.matrixRows ?? [];

  return (
    <Stack spacing={2} mt={2}>
      {rows.map((row, index) => (
        <MatrixRowEditor
          key={`${row.id}:${row.label}`}
          row={row}
          index={index}
          onDelete={() => deleteMutation.mutate(row.id)}
        />
      ))}

      <Button
        startIcon={<AddIcon />}
        onClick={() =>
          createMutation.mutate({
            questionId: question.id,
            label: `Fila ${rows.length + 1}`,
            order: rows.length + 1,
          })
        }
      >
        Agregar fila
      </Button>
    </Stack>
  );
}

function MatrixRowEditor({
  row,
  index,
  onDelete,
}: {
  row: SurveyMatrixRow;
  index: number;
  onDelete: () => void;
}) {
  const [label, setLabel] = useState(row.label);
  const debouncedLabel = useDebounce(label, 500);
  const updateMutation = useUpdateQuestionMatrixRow();

  const { mutate: updateMatrixRow } = updateMutation;
  useEffect(() => {
    if (debouncedLabel === row.label) return;

    updateMatrixRow({
      id: row.id,
      label: debouncedLabel,
    });
  }, [debouncedLabel, row.id, row.label, updateMatrixRow]);

  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <TextField
        fullWidth
        size="small"
        label={`Fila ${index + 1}`}
        value={label}
        onChange={(event) => setLabel(event.target.value)}
      />

      <IconButton color="error" onClick={onDelete}>
        <DeleteIcon />
      </IconButton>
    </Stack>
  );
}

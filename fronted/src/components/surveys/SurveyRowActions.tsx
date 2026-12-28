import { useState } from "react";

import { IconButton, Stack, Tooltip } from "@mui/material";

import ArchiveIcon from "@mui/icons-material/Archive";
import EditIcon from "@mui/icons-material/Edit";
import VisibilityIcon from "@mui/icons-material/Visibility";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DeleteIcon from "@mui/icons-material/Delete";
import RestoreIcon from "@mui/icons-material/Restore";
import ShareIcon from "@mui/icons-material/Share";

import { toast } from "react-hot-toast";

import { useRestoreSurvey } from "../../hooks/useRestoreSurvey";
import { useNavigate } from "react-router-dom";
import { useArchiveSurvey } from "../../hooks/useArchivedSurvey";
import { useDeleteSurvey } from "../../hooks/useDeleteSurvey";
import { useDuplicateSurvey } from "../../hooks/useDuplicateSurvey";

import ConfirmDialog from "../users/ConfirmDialog";
import type { Survey } from "../../types/surveys";

interface Props {
  survey: Survey;
}

export default function SurveyRowActions({ survey }: Props) {
  const navigate = useNavigate();

  const archiveMutation = useArchiveSurvey();
  const restoreMutation = useRestoreSurvey();
  const deleteSurveyMutation = useDeleteSurvey();
  const duplicateSurveyMutation = useDuplicateSurvey();

  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <>
      <Stack direction="row">
        {/* EDITAR / VISTA PREVIA */}
        {survey.status === "DRAFT" ? (
          <Tooltip title="Editar">
            <IconButton
              onClick={() =>
                navigate(`/dashboard/surveys/${survey.id}/builder`)
              }
            >
              <EditIcon />
            </IconButton>
          </Tooltip>
        ) : (
          <Tooltip title="Vista previa">
            <IconButton
              onClick={() =>
                navigate(`/dashboard/surveys/${survey.id}/preview`)
              }
            >
              <VisibilityIcon />
            </IconButton>
          </Tooltip>
        )}

        {/* DUPLICAR */}
        <Tooltip title="Duplicar">
          <IconButton onClick={() => duplicateSurveyMutation.mutate(survey.id)}>
            <ContentCopyIcon />
          </IconButton>
        </Tooltip>

        {/* ELIMINAR */}
        <Tooltip
          title={
            survey.responses
              ? "No se puede eliminar una encuesta con respuestas"
              : "Eliminar definitivamente"
          }
        >
          <span>
            <IconButton
              color="error"
              disabled={Boolean(survey.responses)}
              onClick={() => setConfirmOpen(true)}
            >
              <DeleteIcon />
            </IconButton>
          </span>
        </Tooltip>

        {/* ARCHIVAR */}
        {survey.status === "PUBLISHED" && (
          <Tooltip title="Archivar">
            <IconButton
              color="warning"
              onClick={() => archiveMutation.mutate(survey.id)}
            >
              <ArchiveIcon />
            </IconButton>
          </Tooltip>
        )}

        {/* COMPARTIR */}
        {survey.status === "PUBLISHED" && (
          <Tooltip title="Compartir">
            <IconButton
              onClick={() =>
                navigate(`/dashboard/surveys/${survey.publicToken}/share`, {
                  state: {
                    title: survey.title,
                    publicToken: survey.publicToken,
                  },
                })
              }
            >
              <ShareIcon />
            </IconButton>
          </Tooltip>
        )}

        {/* RESTAURAR */}
        {survey.status === "ARCHIVED" && (
          <Tooltip title="Restaurar">
            <IconButton
              color="success"
              onClick={() => restoreMutation.mutate(survey.id)}
            >
              <RestoreIcon />
            </IconButton>
          </Tooltip>
        )}
      </Stack>

      {/* CONFIRM DIALOG */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => {
          if (!deleteSurveyMutation.isPending) {
            setConfirmOpen(false);
          }
        }}
        title="Eliminar encuesta"
        message={`¿Desea eliminar definitivamente la encuesta "${survey.title}"? Esta acción es irreversible y también eliminará sus secciones, preguntas y asignaciones. Las encuestas con respuestas registradas no pueden eliminarse; archivá la encuesta para conservar su historial.`}
        confirmText="Eliminar"
        confirmColor="error"
        disabled={deleteSurveyMutation.isPending}
        onConfirm={async () => {
          try {
            await deleteSurveyMutation.mutateAsync(survey.id);

            toast.success("Encuesta eliminada correctamente");

            setConfirmOpen(false);
          } catch (error) {
            console.error(error);

            const apiMessage =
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
                : "No se pudo eliminar la encuesta";
            toast.error(apiMessage);
          }
        }}
      />
    </>
  );
}

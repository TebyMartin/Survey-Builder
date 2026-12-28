import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import LocationOnOutlinedIcon from "@mui/icons-material/LocationOnOutlined";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";

import { useAssignment } from "../../hooks/useAssigments";
import {
  useCompleteSubmission,
  useCreateSubmission,
  useSaveAnswers,
} from "../../hooks/useSubmissions";

import { toast } from "react-hot-toast";
import SurveyRenderer from "../surveys/SurveyRenderer";
import type { SurveySection } from "../../types/surveys";
import type { SubmissionAnswerInput } from "../../types/submission";
import { formatInterviewNumber } from "../../utils/formatInterviewNumber";
import { useAuth } from "../../hooks/useAuth";
import {
  getOfflineInterviews,
  getPreparedAssignment,
  saveOfflineInterview,
  subscribeToFieldworkUpdates,
  syncPendingInterviews,
  type OfflineInterview,
  type PreparedAssignment,
} from "../../offline/fieldwork";

interface AssignmentSurvey {
  id: string;
  title: string;
  publicToken: string;
  status: string;
  sections: SurveySection[];
}

interface StoredAnswer {
  questionId: string;
  value: string | null;
  options: {
    questionOptionId: string;
    value: string | null;
  }[];
  matrixAnswers: {
    rowId: string;
    value: string | null;
  }[];
  compositeAnswers: {
    fieldId: string;
    value: string | null;
  }[];
}

interface CompletedSubmission {
  id: string;
  formNumber: string;
  completedAt: string | null;
  answers: StoredAnswer[];
  reviews: {
    id: string;
    status: "CHANGES_REQUESTED" | "UPDATED" | "APPROVED";
    comment: string;
    requestedAt: string;
  }[];
}

interface AssignmentDetailData {
  id: string;
  status: string;
  targetResponses: number;
  completedResponses: number;
  survey: AssignmentSurvey;
  submissions?: CompletedSubmission[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getApiErrorMessage(error: unknown) {
  if (!isRecord(error) || !isRecord(error.response)) {
    return undefined;
  }

  const responseData = error.response.data;
  if (!isRecord(responseData) || typeof responseData.message !== "string") {
    return undefined;
  }

  return responseData.message;
}

function getStoredValue(value: string | null) {
  if (value === null) {
    return "";
  }

  if (!value.startsWith("{") && !value.startsWith("[")) {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function getAnswersForEditor(
  submission: CompletedSubmission,
  survey: AssignmentSurvey,
): Record<string, unknown> {
  const questions = survey.sections.flatMap((section) => section.questions);

  return submission.answers.reduce(
    (result: Record<string, unknown>, answer) => {
      const question = questions.find((item) => item.id === answer.questionId);

      if (!question) {
        return result;
      }

      if (question.type === "COMPOSITE") {
        result[question.id] = Object.fromEntries(
          answer.compositeAnswers.map((item) => [
            item.fieldId,
            getStoredValue(item.value),
          ]),
        );
      } else if (question.type === "MATRIX") {
        result[question.id] = Object.fromEntries(
          answer.matrixAnswers.map((item) => [item.rowId, item.value ?? ""]),
        );
      } else if (question.type === "CHECKBOX") {
        result[question.id] = {
          options: answer.options.map((item) => item.questionOptionId),
          otherText:
            answer.options.find((item) =>
              question.options?.some(
                (option) =>
                  option.id === item.questionOptionId && option.isOther,
              ),
            )?.value ?? "",
        };
      } else if (question.type === "MULTISELECT") {
        result[question.id] = answer.options.map(
          (item) => item.questionOptionId,
        );
      } else {
        result[question.id] =
          answer.options[0]?.questionOptionId ?? answer.value ?? "";
      }

      return result;
    },
    {},
  );
}

function buildSubmissionAnswers(
  values: Record<string, unknown>,
  survey: AssignmentSurvey,
): SubmissionAnswerInput[] {
  const questions = survey.sections.flatMap((section) => section.questions);

  return Object.entries(values).map(([questionId, value]) => {
    const question = questions.find((item) => item.id === questionId);

    if (question?.type === "COMPOSITE") {
      return {
        questionId,
        composite: Object.entries(isRecord(value) ? value : {}).map(
          ([fieldId, fieldValue]) => ({
            fieldId,
            value:
              fieldValue && typeof fieldValue === "object"
                ? JSON.stringify(fieldValue)
                : String(fieldValue ?? ""),
          }),
        ),
      };
    }

    if (question?.type === "MATRIX") {
      return {
        questionId,
        matrix: Object.entries(isRecord(value) ? value : {}).map(
          ([rowId, rowValue]) => ({
            rowId,
            value: String(rowValue ?? ""),
          }),
        ),
      };
    }

    if (question?.type === "CHECKBOX") {
      const checkboxValue = isRecord(value) ? value : {};
      return {
        questionId,
        options: Array.isArray(checkboxValue.options)
          ? checkboxValue.options.filter(
              (option): option is string => typeof option === "string",
            )
          : [],
        value:
          typeof checkboxValue.otherText === "string"
            ? checkboxValue.otherText
            : "",
      };
    }

    if (question?.type === "MULTISELECT") {
      return {
        questionId,
        options: Array.isArray(value)
          ? value.filter(
              (option): option is string => typeof option === "string",
            )
          : [],
      };
    }

    if (Array.isArray(value)) {
      return {
        questionId,
        options: value.filter(
          (option): option is string => typeof option === "string",
        ),
      };
    }

    return {
      questionId,
      value: value?.toString() ?? "",
    };
  });
}

function getOptionalCoordinates() {
  return new Promise<{ latitude: number | null; longitude: number | null }>(
    (resolve) => {
      if (!navigator.geolocation) {
        resolve({ latitude: null, longitude: null });
        return;
      }

      const timeout = window.setTimeout(
        () => resolve({ latitude: null, longitude: null }),
        8000,
      );
      navigator.geolocation.getCurrentPosition(
        (position) => {
          window.clearTimeout(timeout);
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
        },
        (error) => {
          window.clearTimeout(timeout);
          console.warn(
            "No se pudo obtener ubicación para la entrevista offline:",
            error,
          );
          resolve({ latitude: null, longitude: null });
        },
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 },
      );
    },
  );
}

export default function AssignmentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;

  const assignmentQuery = useAssignment(id!);
  const [cachedAssignment, setCachedAssignment] =
    useState<PreparedAssignment | null>(null);
  const [localInterviews, setLocalInterviews] = useState<OfflineInterview[]>(
    [],
  );
  const [offlineLoaded, setOfflineLoaded] = useState(false);
  const [offlineStorageError, setOfflineStorageError] = useState("");
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const data =
    (assignmentQuery.data as AssignmentDetailData | undefined) ??
    (cachedAssignment as AssignmentDetailData | null);
  const isLoading =
    assignmentQuery.isLoading && !data && (navigator.onLine || !offlineLoaded);

  const createSubmission = useCreateSubmission();
  const saveAnswers = useSaveAnswers();
  const completeSubmission = useCompleteSubmission();

  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [initializedSubmissionId, setInitializedSubmissionId] = useState("");
  const [submissionId, setSubmissionId] = useState("");
  const [autosaveStatus, setAutosaveStatus] = useState<
    "idle" | "pending" | "saving" | "saved" | "error"
  >("idle");
  const [autosaveError, setAutosaveError] = useState("");
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAutosaveRef = useRef<{
    submissionId: string;
    answers: SubmissionAnswerInput[];
  } | null>(null);
  const autosaveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const [locationError, setLocationError] = useState("");
  const [formNumberInput, setFormNumberInput] = useState("");

  const [starting, setStarting] = useState(false);
  const selectedSubmissionId = searchParams.get("submissionId");
  const offlineInterviewId = searchParams.get("offlineInterviewId");
  const localInterview = localInterviews.find(
    (interview) => interview.id === offlineInterviewId,
  );
  const selectedSubmission = data?.submissions?.find(
    (submission) => submission.id === selectedSubmissionId,
  );
  const activeSubmissionId =
    selectedSubmission?.id ??
    (localInterview &&
    (localInterview.status === "draft" || localInterview.status === "error")
      ? localInterview.id
      : undefined) ??
    submissionId;
  const isServerBackedInterview =
    Boolean(activeSubmissionId) &&
    (!localInterview ||
      localInterview.serverBacked ||
      localInterview.id === submissionId);
  const locationGranted = Boolean(activeSubmissionId);
  const answersForRender = localInterview
    ? initializedSubmissionId !== localInterview.id
      ? localInterview.responseValues
      : answers
    : selectedSubmission && initializedSubmissionId !== selectedSubmission.id
    ? getAnswersForEditor(selectedSubmission, data!.survey)
    : answers;

  const persistAutosave = (
    snapshot: NonNullable<typeof pendingAutosaveRef.current>,
  ) => {
    autosaveQueueRef.current = autosaveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        setAutosaveStatus("saving");
        try {
          await saveAnswers.mutateAsync(snapshot);
          await queryClient.invalidateQueries({
            queryKey: ["report-dashboard", data?.survey.id],
          });
          setAutosaveStatus("saved");
          setAutosaveError("");
        } catch (error: unknown) {
          const message =
            getApiErrorMessage(error) ??
            (error instanceof Error
              ? error.message
              : "No se pudieron guardar las respuestas automáticamente.");
          console.error("Error al guardar respuestas parciales:", error);
          setAutosaveStatus("error");
          setAutosaveError(message);
        }
      });
    return autosaveQueueRef.current;
  };

  const flushAutosave = () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    const pending = pendingAutosaveRef.current;
    pendingAutosaveRef.current = null;
    if (pending) {
      void persistAutosave(pending);
    }
    return autosaveQueueRef.current;
  };

  const loadOfflineData = useCallback(async () => {
    if (!id || !userId) {
      setOfflineLoaded(true);
      return;
    }
    try {
      const [prepared, interviews] = await Promise.all([
        getPreparedAssignment(id, userId),
        getOfflineInterviews(userId),
      ]);
      setCachedAssignment(prepared ?? null);
      setLocalInterviews(
        interviews.filter((interview) => interview.assignmentId === id),
      );
      setOfflineStorageError("");
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "No se pudieron leer los datos guardados en este dispositivo.";
      console.error("Error al cargar los datos offline:", error);
      setOfflineStorageError(message);
    } finally {
      setOfflineLoaded(true);
    }
  }, [id, userId]);

  useEffect(() => {
    void Promise.resolve().then(loadOfflineData);
    const unsubscribe = subscribeToFieldworkUpdates(
      () => void loadOfflineData(),
    );
    return unsubscribe;
  }, [loadOfflineData]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (isLoading) {
    return (
      <Box
        sx={{
          minHeight: "60vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <CircularProgress />
      </Box>
    );
  }

  if (!data) {
    return (
      <Box sx={{ p: 4 }}>
        {offlineStorageError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {offlineStorageError}
          </Alert>
        )}
        <Typography variant="h6">No se encontró la asignación.</Typography>
      </Box>
    );
  }

  const handleStart = async () => {
    const formNumber = formNumberInput.trim();
    const isNumericFormNumber = /^\d+$/.test(formNumber);
    if (
      !/^[A-Za-z0-9]{1,32}$/.test(formNumber) ||
      (isNumericFormNumber &&
        (!Number.isSafeInteger(Number(formNumber)) ||
          Number(formNumber) < 1 ||
          Number(formNumber) > 999999999))
    ) {
      toast.error("Ingresá un número de entrevista entero y mayor que cero.");
      return;
    }

    setLocationError("");
    setStarting(true);
    setAnswers({});
    setInitializedSubmissionId("");

    if (!navigator.onLine) {
      if (!user?.id || !cachedAssignment) {
        setLocationError(
          "Esta encuesta no se descargó previamente. Conectate a Internet y prepará el trabajo de campo.",
        );
        setStarting(false);
        return;
      }

      try {
        const coordinates = await getOptionalCoordinates();
        const now = new Date().toISOString();
        const interview: OfflineInterview = {
          id: crypto.randomUUID(),
          userId: user.id,
          assignmentId: data.id,
          surveyId: data.survey.id,
          formNumber,
          startedAt: now,
          completedAt: null,
          latitude: coordinates.latitude,
          longitude: coordinates.longitude,
          responseValues: {},
          answers: [],
          status: "draft",
          syncedAt: null,
          errorMessage: null,
          updatedAt: now,
        };
        await saveOfflineInterview(interview);
        setLocalInterviews((current) => [interview, ...current]);
        setSubmissionId("");
        setFormNumberInput("");
        setSearchParams({ offlineInterviewId: interview.id });
        toast.success("Entrevista guardada en este dispositivo.");
      } catch (error: unknown) {
        const message =
          error instanceof Error
            ? error.message
            : "No se pudo guardar la entrevista en este dispositivo.";
        console.error("Error al iniciar entrevista offline:", error);
        setLocationError(message);
      } finally {
        setStarting(false);
      }
      return;
    }

    if (!navigator.geolocation) {
      setLocationError("Tu navegador no permite obtener la ubicación.");
      setStarting(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const latitude = position.coords.latitude;
          const longitude = position.coords.longitude;

          const submission = await createSubmission.mutateAsync({
            surveyId: data.survey.id,
            assignmentId: data.id,
            formNumber,
            latitude,
            longitude,
          });

          setSubmissionId(submission.id);
          setFormNumberInput("");
          if (user?.id) {
            const startedAt = new Date().toISOString();
            const localInterview: OfflineInterview = {
              id: submission.id,
              userId: user.id,
              assignmentId: data.id,
              surveyId: data.survey.id,
              formNumber: String(submission.formNumber ?? formNumber),
              startedAt,
              completedAt: null,
              latitude,
              longitude,
              responseValues: {},
              answers: [],
              serverBacked: true,
              status: "draft",
              syncedAt: null,
              errorMessage: null,
              updatedAt: startedAt,
            };
            try {
              await saveOfflineInterview(localInterview);
              setLocalInterviews((current) => [localInterview, ...current]);
              setOfflineStorageError("");
              setSearchParams({ offlineInterviewId: localInterview.id });
            } catch (error: unknown) {
              const message =
                error instanceof Error
                  ? error.message
                  : "No se pudo crear una copia local de seguridad.";
              setOfflineStorageError(message);
              toast.error(
                "La entrevista inició, pero no se pudo guardar una copia local de seguridad.",
              );
            }
          }
          toast.success("Entrevista iniciada");
        } catch (error: unknown) {
          setLocationError(
            getApiErrorMessage(error) ??
              (error instanceof Error
                ? error.message
                : "No se pudo iniciar la entrevista."),
          );
        } finally {
          setStarting(false);
        }
      },

      (error) => {
        console.error("🔴 ERROR GEOLOCALIZACIÓN:", error);

        console.log("Código:", error.code);
        console.log("Mensaje:", error.message);

        let message = "No pudimos obtener tu ubicación.";

        switch (error.code) {
          case error.PERMISSION_DENIED:
            message =
              "Necesitamos permiso para acceder a tu ubicación para iniciar la entrevista.";
            break;

          case error.POSITION_UNAVAILABLE:
            message =
              "No fue posible determinar tu ubicación. Verificá que la ubicación esté activada.";
            break;

          case error.TIMEOUT:
            message =
              "La ubicación está tardando demasiado. Intentá nuevamente.";
            break;
        }

        setLocationError(message);
        setStarting(false);
      },

      {
        enableHighAccuracy: true,
        timeout: 30000,
        maximumAge: 60000,
      },
    );
  };
  const handleAnswer = (questionId: string, value: unknown) => {
    const updatedAnswers = {
      ...answersForRender,
      [questionId]: value,
    };
    setAnswers(updatedAnswers);
    setInitializedSubmissionId(
      localInterview?.id ?? selectedSubmission?.id ?? "",
    );

    if (isServerBackedInterview && activeSubmissionId && data?.survey) {
      pendingAutosaveRef.current = {
        submissionId: activeSubmissionId,
        answers: buildSubmissionAnswers(updatedAnswers, data.survey),
      };
      setAutosaveStatus("pending");
      setAutosaveError("");
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
      }
      autosaveTimerRef.current = setTimeout(() => {
        autosaveTimerRef.current = null;
        const pending = pendingAutosaveRef.current;
        pendingAutosaveRef.current = null;
        if (pending) {
          void persistAutosave(pending);
        }
      }, 700);
    }

    if (
      localInterview &&
      (localInterview.status === "draft" || localInterview.status === "error")
    ) {
      const updatedInterview: OfflineInterview = {
        ...localInterview,
        responseValues: updatedAnswers,
        completedAt: null,
        status: "draft",
        errorMessage: null,
      };
      void saveOfflineInterview(updatedInterview)
        .then(() => {
          setLocalInterviews((current) =>
            current.map((item) =>
              item.id === updatedInterview.id ? updatedInterview : item,
            ),
          );
          setOfflineStorageError("");
        })
        .catch((error: unknown) => {
          const message =
            error instanceof Error
              ? error.message
              : "No se pudo guardar la respuesta en este dispositivo.";
          console.error("Error al guardar respuesta offline:", error);
          setOfflineStorageError(message);
          toast.error(message);
        });
    }
  };

  const handleFinish = async () => {
    if (!activeSubmissionId) {
      toast.error("No se pudo identificar la entrevista.");
      return;
    }

    try {
      await flushAutosave();
      const payload = {
        answers: buildSubmissionAnswers(answersForRender, data.survey),
      };

      if (localInterview) {
        const completedInterview: OfflineInterview = {
          ...localInterview,
          responseValues: answersForRender,
          answers: payload.answers,
          completedAt: new Date().toISOString(),
          status: "pending",
          errorMessage: null,
        };
        await saveOfflineInterview(completedInterview);
        setLocalInterviews((current) =>
          current.map((item) =>
            item.id === completedInterview.id ? completedInterview : item,
          ),
        );
        setSearchParams({});
        setAnswers({});
        setInitializedSubmissionId("");
        setSubmissionId("");
        if (navigator.onLine && user?.id) {
          const syncedCount = await syncPendingInterviews(user.id);
          const savedInterviews = await getOfflineInterviews(user.id);
          const syncedInterview = savedInterviews.find(
            (interview) => interview.id === completedInterview.id,
          );
          if (syncedCount > 0 || syncedInterview?.status === "synced") {
            await queryClient.invalidateQueries({
              queryKey: ["report-dashboard", data.survey.id],
            });
            toast.success("Entrevista sincronizada correctamente.");
          } else if (syncedInterview?.status === "error") {
            toast.error(
              `La entrevista quedó guardada, pero no se pudo sincronizar: ${syncedInterview.errorMessage}`,
            );
          } else {
            toast.success("Entrevista guardada y pendiente de sincronización.");
          }
        } else {
          toast.success(
            "Entrevista guardada en el dispositivo y pendiente de sincronización.",
          );
        }
        return;
      }

      await saveAnswers.mutateAsync({
        submissionId: activeSubmissionId,
        ...payload,
      });

      await completeSubmission.mutateAsync(activeSubmissionId);
      await queryClient.invalidateQueries({
        queryKey: ["report-dashboard", data.survey.id],
      });
      setAutosaveStatus("saved");
      setAutosaveError("");

      toast.success(
        selectedSubmission
          ? "Cambios guardados correctamente"
          : "Encuesta enviada correctamente",
      );

      setTimeout(() => {
        navigate(
          selectedSubmission
            ? `/interviewer/assignments/${id}`
            : "/interviewer",
        );
      }, 1000);
    } catch (error: unknown) {
      console.error(error);

      toast.error(
        getApiErrorMessage(error) ??
          (error instanceof Error ? error.message : "Ocurrió un error"),
      );
    }
  };

  if (!locationGranted) {
    return (
      <Stack spacing={3} sx={{ maxWidth: 850, mx: "auto", py: 4, px: 2 }}>
        <Box>
          <Typography variant="h4" fontWeight="bold">
            {data.survey.title}
          </Typography>
          <Typography color="text.secondary">
            {data.completedResponses} de {data.targetResponses} entrevistas
            realizadas
          </Typography>
        </Box>

        {offlineStorageError && (
          <Alert severity="error">{offlineStorageError}</Alert>
        )}
        {!isOnline && (
          <Alert severity="info">
            Estás sin conexión. Las entrevistas se guardan en este dispositivo
            hasta que puedas sincronizarlas.
          </Alert>
        )}

        <Card>
          <CardContent>
            <Stack spacing={2}>
              <Typography variant="h6" fontWeight="bold">
                Entrevistas completadas
              </Typography>
              {data.submissions?.length ? (
                data.submissions.map((submission) => (
                  <Paper
                    key={submission.id}
                    variant="outlined"
                    sx={{
                      p: 2,
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 2,
                    }}
                  >
                    <Box>
                      <Typography fontWeight="medium">
                        Entrevista N.º{" "}
                        {formatInterviewNumber(submission.formNumber)}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {submission.completedAt
                          ? new Date(submission.completedAt).toLocaleString(
                              "es-AR",
                            )
                          : "Fecha no disponible"}
                      </Typography>
                      {submission.reviews[0] && (
                        <Stack spacing={0.5} mt={1}>
                          <Chip
                            size="small"
                            color={
                              submission.reviews[0].status ===
                              "CHANGES_REQUESTED"
                                ? "warning"
                                : submission.reviews[0].status === "UPDATED"
                                ? "info"
                                : "success"
                            }
                            label={
                              submission.reviews[0].status ===
                              "CHANGES_REQUESTED"
                                ? "Corrección solicitada"
                                : submission.reviews[0].status === "UPDATED"
                                ? "Modificada · pendiente de revisión"
                                : "Aprobada"
                            }
                          />
                          {submission.reviews[0].status ===
                            "CHANGES_REQUESTED" && (
                            <Alert severity="warning" sx={{ py: 0 }}>
                              {submission.reviews[0].comment}
                            </Alert>
                          )}
                        </Stack>
                      )}
                    </Box>
                    <Button
                      startIcon={<EditOutlinedIcon />}
                      onClick={() =>
                        setSearchParams({ submissionId: submission.id })
                      }
                    >
                      Editar respuestas
                    </Button>
                  </Paper>
                ))
              ) : (
                <Typography color="text.secondary">
                  Todavía no hay entrevistas completadas para esta asignación.
                </Typography>
              )}
              {localInterviews.length > 0 && (
                <>
                  <Typography
                    variant="subtitle1"
                    fontWeight="bold"
                    sx={{ mt: 2 }}
                  >
                    Entrevistas guardadas en este dispositivo
                  </Typography>
                  {localInterviews.map((interview) => (
                    <Paper
                      key={interview.id}
                      variant="outlined"
                      sx={{
                        p: 2,
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 2,
                      }}
                    >
                      <Box>
                        <Typography fontWeight="medium">
                          Entrevista N.º{" "}
                          {formatInterviewNumber(interview.formNumber)}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {interview.completedAt
                            ? new Date(interview.completedAt).toLocaleString(
                                "es-AR",
                              )
                            : "Borrador · iniciada "}
                          {!interview.completedAt &&
                            new Date(interview.startedAt).toLocaleString(
                              "es-AR",
                            )}
                        </Typography>
                        <Chip
                          size="small"
                          sx={{ mt: 1 }}
                          color={
                            interview.status === "error"
                              ? "error"
                              : interview.status === "synced"
                              ? "success"
                              : interview.status === "syncing"
                              ? "info"
                              : "warning"
                          }
                          label={
                            interview.status === "draft"
                              ? "Borrador guardado"
                              : interview.status === "pending"
                              ? "Pendiente de sincronización"
                              : interview.status === "syncing"
                              ? "Sincronizando"
                              : interview.status === "synced"
                              ? "Sincronizada"
                              : "Error de sincronización"
                          }
                        />
                        {interview.errorMessage && (
                          <Alert severity="error" sx={{ mt: 1 }}>
                            {interview.errorMessage}
                          </Alert>
                        )}
                      </Box>
                      {(interview.status === "draft" ||
                        interview.status === "error") && (
                        <Button
                          startIcon={<EditOutlinedIcon />}
                          onClick={() =>
                            setSearchParams({
                              offlineInterviewId: interview.id,
                            })
                          }
                        >
                          {interview.status === "error"
                            ? "Recuperar entrevista"
                            : "Continuar"}
                        </Button>
                      )}
                    </Paper>
                  ))}
                </>
              )}
              {data.status !== "COMPLETED" && (
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                  <TextField
                    label="Número de entrevista"
                    value={formNumberInput}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (/^[A-Za-z0-9]{0,32}$/.test(value)) {
                        setFormNumberInput(value);
                      }
                    }}
                    inputProps={{ maxLength: 32 }}
                    helperText="Ingresá un identificador único con letras o números."
                    required
                    sx={{ minWidth: { sm: 260 } }}
                  />
                  <Button
                    variant="contained"
                    startIcon={
                      starting ? (
                        <CircularProgress size={20} color="inherit" />
                      ) : (
                        <LocationOnOutlinedIcon />
                      )
                    }
                    endIcon={!starting ? <ArrowForwardIcon /> : undefined}
                    onClick={handleStart}
                    disabled={starting}
                    sx={{
                      alignSelf: { sm: "center" },
                      borderRadius: 3,
                      py: 1.3,
                    }}
                  >
                    {starting
                      ? isOnline
                        ? "Obteniendo ubicación..."
                        : "Guardando entrevista..."
                      : isOnline
                      ? "Iniciar nueva entrevista"
                      : "Iniciar sin conexión"}
                  </Button>
                </Stack>
              )}
            </Stack>
          </CardContent>
        </Card>

        {locationError && <Alert severity="warning">{locationError}</Alert>}

        {!selectedSubmissionId && data.status !== "COMPLETED" && (
          <Paper
            sx={{
              p: 2,
            }}
          >
            Ingresá el número de entrevista. Si estás sin conexión, la ubicación
            se guardará cuando el dispositivo pueda obtenerla.
          </Paper>
        )}
      </Stack>
    );
  }

  return (
    <Stack spacing={2}>
      {(selectedSubmissionId || offlineInterviewId) && (
        <Button
          onClick={() => {
            setSearchParams({});
            setSubmissionId("");
            setInitializedSubmissionId("");
            setAnswers({});
          }}
          sx={{ alignSelf: "flex-start", mt: 2, ml: 2 }}
        >
          Volver a las entrevistas
        </Button>
      )}
      {isServerBackedInterview && autosaveStatus !== "idle" && (
        <Alert severity={autosaveStatus === "error" ? "error" : "info"}>
          {autosaveStatus === "pending" &&
            "Guardando respuestas para que también se conserven si la entrevista queda incompleta..."}
          {autosaveStatus === "saving" && "Guardando respuestas..."}
          {autosaveStatus === "saved" &&
            "Respuestas guardadas. Si la entrevista queda incompleta, se incluirán en Reportes y Excel."}
          {autosaveStatus === "error" &&
            `No se pudieron guardar las respuestas parciales: ${autosaveError}`}
        </Alert>
      )}
      <SurveyRenderer
        survey={data.survey}
        answers={answersForRender}
        onAnswer={handleAnswer}
        onFinish={handleFinish}
        loading={
          createSubmission.isPending ||
          saveAnswers.isPending ||
          completeSubmission.isPending
        }
      />
    </Stack>
  );
}

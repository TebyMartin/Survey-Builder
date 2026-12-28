import {
  Stack,
  Typography,
  CircularProgress,
  Box,
  Button,
  Alert,
} from "@mui/material";
import Grid from "@mui/material/Grid";
import AssignmentCard from "../../components/assignments/AssignmentCard";
import { useMyAssignments } from "../../hooks/useAssigments";
import { Card, CardContent } from "@mui/material";
import { useMe } from "../../hooks/useUsers";
import { useAuth } from "../../hooks/useAuth";
import AssignmentTurnedInIcon from "@mui/icons-material/AssignmentTurnedIn";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import PollIcon from "@mui/icons-material/Poll";
import { LinearProgress } from "@mui/material";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-hot-toast";
import api from "../../api/axios";
import {
  getPreparedAssignments,
  savePreparedAssignment,
  subscribeToFieldworkUpdates,
  type PreparedAssignment,
} from "../../offline/fieldwork";

interface AssignmentProgress {
  id: string;
  status: string;
  targetResponses: number;
  completedResponses: number;
  reviewRequestsCount?: number;
  survey: {
    title: string;
  };
}

export default function MyAssignments() {
  const { data: user } = useMe();
  const { user: authUser } = useAuth();
  const displayedUser = user ?? authUser;
  const userId = authUser?.id ?? user?.id;
  const { data = [], isLoading, isError } = useMyAssignments();
  const [preparedAssignments, setPreparedAssignments] = useState<
    PreparedAssignment[]
  >([]);
  const [preparing, setPreparing] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [offlineShellReady, setOfflineShellReady] = useState(
    !import.meta.env.PROD,
  );
  const [offlineShellError, setOfflineShellError] = useState("");
  const isOnline = navigator.onLine;
  const assignments = (
    (!isOnline || isError) && preparedAssignments.length > 0
      ? preparedAssignments
      : data
  ) as AssignmentProgress[];

  const loadPreparedAssignments = useCallback(async () => {
    if (!userId) return;
    try {
      setPreparedAssignments(await getPreparedAssignments(userId));
      setStorageError("");
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "No se pudieron leer las encuestas guardadas en el dispositivo.";
      console.error("Error al leer asignaciones offline:", error);
      setStorageError(message);
    }
  }, [userId]);

  useEffect(() => {
    void Promise.resolve().then(loadPreparedAssignments);
    window.addEventListener("online", loadPreparedAssignments);
    window.addEventListener("offline", loadPreparedAssignments);
    const unsubscribe = subscribeToFieldworkUpdates(loadPreparedAssignments);
    return () => {
      window.removeEventListener("online", loadPreparedAssignments);
      window.removeEventListener("offline", loadPreparedAssignments);
      unsubscribe();
    };
  }, [loadPreparedAssignments]);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    if (!("serviceWorker" in navigator)) {
      const timer = window.setTimeout(
        () =>
          setOfflineShellError(
            "Este navegador no permite preparar la aplicación para trabajar sin conexión.",
          ),
        0,
      );
      return () => window.clearTimeout(timer);
    }

    let active = true;
    const timeout = window.setTimeout(() => {
      if (active) {
        setOfflineShellError(
          "La aplicación todavía no terminó de descargar sus recursos offline. Recargá la página con conexión.",
        );
      }
    }, 20000);

    void navigator.serviceWorker.ready
      .then(() => {
        if (active) {
          window.clearTimeout(timeout);
          setOfflineShellReady(true);
          setOfflineShellError("");
        }
      })
      .catch((error: unknown) => {
        console.error("La aplicación offline no está lista:", error);
        if (active) {
          window.clearTimeout(timeout);
          setOfflineShellError(
            "No se pudo preparar la aplicación para trabajar sin conexión.",
          );
        }
      });

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, []);

  const prepareFieldwork = async () => {
    if (!userId) {
      toast.error("No se pudo identificar al encuestador.");
      return;
    }
    if (!navigator.onLine) {
      toast.error("Conectate a Internet para preparar el trabajo de campo.");
      return;
    }

    setPreparing(true);
    const failures: string[] = [];
    let preparedCount = 0;
    for (const assignment of data as AssignmentProgress[]) {
      try {
        const { data: detail } = await api.get(
          `/assignments/${assignment.id}/detail`,
        );
        if (!detail?.survey?.sections) {
          throw new Error("La asignación no devolvió la encuesta completa.");
        }
        await savePreparedAssignment(userId, {
          id: detail.id,
          status: detail.status,
          targetResponses: detail.targetResponses,
          completedResponses: detail.completedResponses,
          survey: detail.survey,
        });
        preparedCount += 1;
      } catch (error: unknown) {
        console.error(
          `No se pudo preparar la asignación ${assignment.id}:`,
          error,
        );
        failures.push(assignment.survey.title);
      }
    }
    await loadPreparedAssignments();
    setPreparing(false);

    if (failures.length > 0) {
      toast.error(
        `Se prepararon ${preparedCount} asignaciones. No se pudieron descargar: ${failures.join(
          ", ",
        )}.`,
        { duration: 6000 },
      );
    } else if (preparedCount > 0) {
      toast.success(
        `${preparedCount} asignaciones listas para trabajar sin conexión.`,
      );
    } else {
      toast.error("No hay asignaciones para preparar.");
    }
  };

  const pending = assignments.filter(
    (assignment) => assignment.status === "PENDING",
  ).length;

  const completedAssignments = assignments.filter(
    (assignment) => assignment.status === "COMPLETED",
  ).length;

  const totalResponses = assignments.reduce(
    (acc, assignment) => acc + (assignment.completedResponses ?? 0),
    0,
  );

  if (isLoading && isOnline && preparedAssignments.length === 0) {
    return <CircularProgress />;
  }

  const totalTargetResponses = assignments.reduce(
    (acc, assignment) => acc + (assignment.targetResponses ?? 0),
    0,
  );

  const completedResponses = assignments.reduce(
    (acc, assignment) => acc + (assignment.completedResponses ?? 0),
    0,
  );

  const progress =
    totalTargetResponses > 0
      ? Math.min(
          100,
          Math.round((completedResponses / totalTargetResponses) * 100),
        )
      : 0;
  const remainingResponses = Math.max(
    totalTargetResponses - completedResponses,
    0,
  );

  return (
    <>
      <Box mb={5}>
        <Typography
          variant="h3"
          fontWeight="bold"
          sx={{
            mb: 1,
          }}
        >
          Hola, {displayedUser?.firstName} 👋
        </Typography>

        <Typography variant="h6" color="text.secondary">
          Bienvenido nuevamente.
        </Typography>

        <Typography
          color="text.secondary"
          sx={{
            mt: 1,
          }}
        >
          Estas son las encuestas que tenés asignadas para completar.
        </Typography>
        <Button
          sx={{ mt: 2 }}
          variant="contained"
          startIcon={
            preparing ? (
              <CircularProgress size={18} color="inherit" />
            ) : (
              <DownloadOutlinedIcon />
            )
          }
          onClick={() => void prepareFieldwork()}
          disabled={
            preparing || !isOnline || !offlineShellReady || data.length === 0
          }
        >
          {preparing ? "Preparando encuestas..." : "Preparar trabajo de campo"}
        </Button>
        {!isOnline && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Las asignaciones descargadas se pueden abrir sin conexión.
          </Typography>
        )}
        {storageError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {storageError}
          </Alert>
        )}
        {offlineShellError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {offlineShellError}
          </Alert>
        )}
        {import.meta.env.PROD && !offlineShellReady && !offlineShellError && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Descargando los recursos necesarios para abrir la aplicación sin
            conexión...
          </Typography>
        )}
      </Box>
      <Card
        sx={{
          mb: 5,
          borderRadius: 4,
          boxShadow: 2,
        }}
      >
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="h6" fontWeight="bold">
              Progreso general
            </Typography>

            <LinearProgress
              variant="determinate"
              value={progress}
              sx={{
                height: 12,
                borderRadius: 999,
              }}
            />

            <Stack direction="row" justifyContent="space-between">
              <Typography variant="body2" color="text.secondary">
                {completedResponses} de {totalTargetResponses} entrevistas
              </Typography>

              <Typography variant="body2" color="primary" fontWeight="bold">
                {progress}%
              </Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary">
              Faltan {remainingResponses} entrevistas para alcanzar el objetivo.
            </Typography>
          </Stack>
        </CardContent>
      </Card>
      <Grid container spacing={3} mb={5}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Card
            sx={{
              borderRadius: 4,
              boxShadow: 2,
              transition: ".25s",
              "&:hover": {
                transform: "translateY(-4px)",
                boxShadow: 6,
              },
            }}
          >
            <CardContent>
              <Stack spacing={2}>
                <AssignmentTurnedInIcon
                  sx={{
                    fontSize: 40,
                    color: "#f59e0b",
                  }}
                />

                <Typography color="text.secondary">Pendientes</Typography>

                <Typography variant="h3" fontWeight="bold">
                  {pending}
                </Typography>

                <Typography variant="body2" color="text.secondary">
                  Asignaciones pendientes
                </Typography>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <Card
            sx={{
              borderRadius: 4,
              boxShadow: 2,
              transition: ".25s",
              "&:hover": {
                transform: "translateY(-4px)",
                boxShadow: 6,
              },
            }}
          >
            <CardContent>
              <Stack spacing={2}>
                <CheckCircleOutlineIcon
                  sx={{
                    fontSize: 40,
                    color: "#10b981",
                  }}
                />

                <Typography color="text.secondary">Completadas</Typography>

                <Typography variant="h3" fontWeight="bold">
                  {completedAssignments}
                </Typography>

                <Typography variant="body2" color="text.secondary">
                  Asignaciones finalizadas
                </Typography>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <Card
            sx={{
              borderRadius: 4,
              boxShadow: 2,
              transition: ".25s",
              "&:hover": {
                transform: "translateY(-4px)",
                boxShadow: 6,
              },
            }}
          >
            <CardContent>
              <Stack spacing={2}>
                <PollIcon
                  sx={{
                    fontSize: 40,
                    color: "#2563eb",
                  }}
                />

                <Typography color="text.secondary">
                  Entrevistas realizadas
                </Typography>

                <Typography variant="h3" fontWeight="bold">
                  {totalResponses}
                </Typography>

                <Typography variant="body2" color="text.secondary">
                  Entrevistas individuales completadas
                </Typography>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Stack spacing={3}>
        {assignments.length === 0 && (
          <Alert severity={isOnline ? "info" : "warning"}>
            {isOnline
              ? "No hay asignaciones disponibles."
              : "No hay asignaciones descargadas. Prepará el trabajo de campo mientras tengas conexión."}
          </Alert>
        )}
        {assignments.map((assignment) => (
          <AssignmentCard key={assignment.id} assignment={assignment} />
        ))}
      </Stack>
    </>
  );
}

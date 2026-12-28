import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Chip, Stack } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../hooks/useAuth";
import {
  getOfflineInterviews,
  subscribeToFieldworkUpdates,
  syncPendingInterviews,
  type OfflineInterview,
} from "../../offline/fieldwork";

export default function FieldworkStatus() {
  const { user } = useAuth();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [interviews, setInterviews] = useState<OfflineInterview[]>([]);
  const [storageError, setStorageError] = useState("");
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      setInterviews(await getOfflineInterviews(userId));
      setStorageError("");
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "No se pudo leer el almacenamiento de trabajo de campo.";
      console.error("Error al leer entrevistas offline:", error);
      setStorageError(message);
    }
  }, [userId]);

  const synchronize = useCallback(async () => {
    if (!userId || !navigator.onLine) return;
    setSyncing(true);
    try {
      const syncedCount = await syncPendingInterviews(userId);
      await refresh();
      if (syncedCount > 0) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["myAssignments"] }),
          queryClient.invalidateQueries({ queryKey: ["assignment"] }),
          queryClient.invalidateQueries({ queryKey: ["report-dashboard"] }),
        ]);
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : "No se pudieron sincronizar las entrevistas guardadas.";
      console.error("Error al sincronizar entrevistas offline:", error);
      setStorageError(message);
    } finally {
      setSyncing(false);
    }
  }, [queryClient, refresh, userId]);

  useEffect(() => {
    void Promise.resolve().then(refresh);
    void Promise.resolve().then(synchronize);

    const handleOnline = () => {
      setIsOnline(true);
      void synchronize();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    const unsubscribe = subscribeToFieldworkUpdates(() => void refresh());
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      unsubscribe();
    };
  }, [refresh, synchronize]);

  const pendingCount = interviews.filter(
    (interview) =>
      interview.status === "pending" || interview.status === "syncing",
  ).length;
  const errorCount = interviews.filter(
    (interview) => interview.status === "error",
  ).length;
  const syncedCount = interviews.filter(
    (interview) => interview.status === "synced",
  ).length;
  const savedCount = interviews.filter(
    (interview) => interview.status !== "synced",
  ).length;

  return (
    <Stack spacing={1} alignItems="flex-end">
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
        <Chip
          size="small"
          color={isOnline ? "success" : "warning"}
          label={isOnline ? "Con conexión" : "Sin conexión"}
        />
        <Chip size="small" label={`${savedCount} guardadas en dispositivo`} />
        <Chip
          size="small"
          color={pendingCount > 0 ? "info" : "default"}
          label={`${pendingCount} pendientes de sincronización`}
        />
        <Chip
          size="small"
          color="success"
          label={`${syncedCount} sincronizadas`}
        />
        {errorCount > 0 && (
          <Chip
            size="small"
            color="error"
            label={`${errorCount} con error`}
          />
        )}
      </Stack>
      {storageError && (
        <Alert severity="error" sx={{ width: "100%" }}>
          {storageError}
        </Alert>
      )}
      {isOnline && (pendingCount > 0 || errorCount > 0) && (
        <Button
          size="small"
          disabled={syncing}
          onClick={() => void synchronize()}
        >
          {syncing ? "Sincronizando..." : "Reintentar sincronización"}
        </Button>
      )}
    </Stack>
  );
}

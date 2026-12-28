import axios from "axios";
import api from "../api/axios";
import type { Survey } from "../types/surveys";
import type { SubmissionAnswerInput } from "../types/submission";

const DATABASE_NAME = "survey-builder-fieldwork";
const DATABASE_VERSION = 1;
const ASSIGNMENTS_STORE = "preparedAssignments";
const INTERVIEWS_STORE = "offlineInterviews";
const FIELDWORK_UPDATED_EVENT = "survey-builder:fieldwork-updated";

export type OfflineInterviewStatus =
  | "draft"
  | "pending"
  | "syncing"
  | "synced"
  | "error";

export interface PreparedAssignment {
  id: string;
  userId: string;
  status: string;
  targetResponses: number;
  completedResponses: number;
  survey: Survey;
  preparedAt: string;
}

export interface OfflineInterview {
  id: string;
  userId: string;
  assignmentId: string;
  surveyId: string;
  formNumber: string;
  startedAt: string;
  completedAt: string | null;
  latitude: number | null;
  longitude: number | null;
  responseValues: Record<string, unknown>;
  answers: SubmissionAnswerInput[];
  serverBacked?: boolean;
  status: OfflineInterviewStatus;
  syncedAt: string | null;
  errorMessage: string | null;
  updatedAt: string;
}

let databasePromise: Promise<IDBDatabase> | undefined;
let synchronizationInProgress = false;

function openDatabase() {
  if (!("indexedDB" in window)) {
    return Promise.reject(
      new Error("Este navegador no permite guardar entrevistas sin conexión."),
    );
  }

  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(ASSIGNMENTS_STORE)) {
          const assignments = database.createObjectStore(ASSIGNMENTS_STORE, {
            keyPath: "id",
          });
          assignments.createIndex("userId", "userId", { unique: false });
        }
        if (!database.objectStoreNames.contains(INTERVIEWS_STORE)) {
          const interviews = database.createObjectStore(INTERVIEWS_STORE, {
            keyPath: "id",
          });
          interviews.createIndex("userId", "userId", { unique: false });
          interviews.createIndex("assignmentId", "assignmentId", {
            unique: false,
          });
        }
      };

      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => {
        databasePromise = undefined;
        reject(
          request.error ??
            new Error(
              "No se pudo abrir el almacenamiento de trabajo de campo.",
            ),
        );
      };
      request.onblocked = () => {
        databasePromise = undefined;
        reject(
          new Error(
            "Cerrá otras pestañas de Survey Builder para actualizar el almacenamiento offline.",
          ),
        );
      };
    });
  }
  return databasePromise;
}

function runTransaction<T>(
  storeName: string,
  mode: IDBTransactionMode,
  getRequest: (store: IDBObjectStore) => IDBRequest<T>,
) {
  return openDatabase().then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(storeName, mode);
        const request = getRequest(transaction.objectStore(storeName));
        let result: T;

        request.onsuccess = () => {
          result = request.result;
        };
        request.onerror = () => {
          reject(
            request.error ??
              new Error("No se pudo acceder al almacenamiento offline."),
          );
        };
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => {
          reject(
            transaction.error ??
              new Error(
                "No se pudo guardar la información en este dispositivo.",
              ),
          );
        };
        transaction.onabort = () => {
          reject(
            transaction.error ??
              new Error("Se canceló el guardado de información offline."),
          );
        };
      }),
  );
}

function notifyFieldworkUpdated() {
  window.dispatchEvent(new Event(FIELDWORK_UPDATED_EVENT));
}

export function subscribeToFieldworkUpdates(callback: () => void) {
  window.addEventListener(FIELDWORK_UPDATED_EVENT, callback);
  return () => window.removeEventListener(FIELDWORK_UPDATED_EVENT, callback);
}

export async function savePreparedAssignment(
  userId: string,
  assignment: Omit<PreparedAssignment, "userId" | "preparedAt">,
) {
  await runTransaction(ASSIGNMENTS_STORE, "readwrite", (store) =>
    store.put({
      ...assignment,
      userId,
      preparedAt: new Date().toISOString(),
    }),
  );
  notifyFieldworkUpdated();
}

export function getPreparedAssignments(userId: string) {
  return runTransaction<PreparedAssignment[]>(
    ASSIGNMENTS_STORE,
    "readonly",
    (store) => store.index("userId").getAll(userId),
  );
}

export async function getPreparedAssignment(
  assignmentId: string,
  userId: string,
) {
  const assignment = await runTransaction<PreparedAssignment | undefined>(
    ASSIGNMENTS_STORE,
    "readonly",
    (store) => store.get(assignmentId),
  );
  return assignment?.userId === userId ? assignment : undefined;
}

export async function saveOfflineInterview(interview: OfflineInterview) {
  await runTransaction(INTERVIEWS_STORE, "readwrite", (store) =>
    store.put({ ...interview, updatedAt: new Date().toISOString() }),
  );
  notifyFieldworkUpdated();
}

export function getOfflineInterviews(userId: string) {
  return runTransaction<OfflineInterview[]>(
    INTERVIEWS_STORE,
    "readonly",
    (store) => store.index("userId").getAll(userId),
  );
}

export async function syncPendingInterviews(userId: string) {
  if (!navigator.onLine || synchronizationInProgress) {
    return 0;
  }

  synchronizationInProgress = true;
  let syncedCount = 0;
  try {
    const interviews = await getOfflineInterviews(userId);

    for (const interview of interviews) {
      if (interview.status !== "pending" && interview.status !== "error") {
        continue;
      }

      const syncingInterview: OfflineInterview = {
        ...interview,
        status: "syncing",
        errorMessage: null,
        updatedAt: new Date().toISOString(),
      };
      await saveOfflineInterview(syncingInterview);

      try {
        if (!interview.completedAt) {
          throw new Error("La entrevista no tiene fecha de finalización.");
        }

        await api.post("/submissions/sync", {
          id: interview.id,
          surveyId: interview.surveyId,
          assignmentId: interview.assignmentId,
          formNumber: interview.formNumber,
          startedAt: interview.startedAt,
          completedAt: interview.completedAt,
          latitude: interview.latitude,
          longitude: interview.longitude,
          answers: interview.answers,
        });

        await saveOfflineInterview({
          ...syncingInterview,
          status: "synced",
          syncedAt: new Date().toISOString(),
          errorMessage: null,
        });
        syncedCount += 1;
      } catch (error: unknown) {
        const responseData = axios.isAxiosError<{ message?: unknown }>(error)
          ? error.response?.data
          : undefined;
        const message =
          typeof responseData?.message === "string"
            ? responseData.message
            : error instanceof Error
            ? error.message
            : "No se pudo sincronizar la entrevista.";
        await saveOfflineInterview({
          ...syncingInterview,
          status: "error",
          errorMessage: message,
        });
      }
    }
  } finally {
    synchronizationInProgress = false;
  }
  return syncedCount;
}

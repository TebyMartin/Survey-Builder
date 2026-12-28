import { lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute";
import DashboardLayout from "../layouts/DashboardLatout";
import SupervisorLayout from "../layouts/SupervisorLayout";
import InterviewerLayout from "../layouts/InterviewerLayout";
import RoleRoute from "./RoleRute";

const Login = lazy(() => import("../pages/Login"));
const Register = lazy(() => import("../pages/Register"));
const Dashboard = lazy(() => import("../pages/Dashboard"));
const Reports = lazy(() => import("../pages/Reports"));
const Settings = lazy(() => import("../pages/Settings"));
const Assignments = lazy(() => import("../pages/Assignment/Assignments"));
const NotFound = lazy(() => import("../pages/NotFound"));
const PublicSurvey = lazy(() => import("../pages/PublicSurvey"));
const Surveys = lazy(() => import("../pages/Surveys"));
const SurveyCreate = lazy(() => import("../pages/SurveyCreate"));
const SurveyBuilder = lazy(() => import("../pages/SurveyBuilder"));
const SurveyPreview = lazy(() => import("../pages/SuvreyPreview"));
const SurveyShare = lazy(() => import("../pages/SurveyShare"));
const ReportDashboard = lazy(() => import("../pages/Reports/Dashboard"));
const Users = lazy(() => import("../pages/Users/Users"));
const AssignmentDetail = lazy(
  () => import("../components/assignments/AssignmentDetail"),
);
const MyAssignments = lazy(
  () => import("../pages/Inverviewer/MyAssignments"),
);
const SubmissionReviews = lazy(
  () => import("../pages/SubmissionReviews"),
);

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      <Route path="/login" element={<Login />} />

      <Route path="/register" element={<Register />} />

      {/* =====================================================
          DASHBOARD ADMIN / EDITOR / VIEWER
         ===================================================== */}

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <RoleRoute roles={["ADMIN", "EDITOR", "VIEWER"]}>
              <DashboardLayout />
            </RoleRoute>
          </ProtectedRoute>
        }
      >
        {/* Dashboard */}
        <Route
          index
          element={
            <RoleRoute roles={["ADMIN", "EDITOR", "VIEWER"]}>
              <Dashboard />
            </RoleRoute>
          }
        />

        {/* ================= ENCUESTAS ================= */}

        <Route
          path="surveys"
          element={
            <RoleRoute roles={["ADMIN", "EDITOR", "VIEWER"]}>
              <Surveys />
            </RoleRoute>
          }
        />

        {/* Crear encuesta → ADMIN + EDITOR */}
        <Route
          path="surveys/new"
          element={
            <RoleRoute roles={["ADMIN", "EDITOR"]}>
              <SurveyCreate />
            </RoleRoute>
          }
        />

        {/* Builder → ADMIN + EDITOR */}
        <Route
          path="surveys/:id/builder"
          element={
            <RoleRoute roles={["ADMIN", "EDITOR"]}>
              <SurveyBuilder />
            </RoleRoute>
          }
        />

        {/* Preview → todos */}
        <Route
          path="surveys/:id/preview"
          element={
            <RoleRoute roles={["ADMIN", "EDITOR", "VIEWER"]}>
              <SurveyPreview />
            </RoleRoute>
          }
        />

        {/* Compartir → ADMIN + EDITOR */}
        <Route
          path="surveys/:token/share"
          element={
            <RoleRoute roles={["ADMIN", "EDITOR"]}>
              <SurveyShare />
            </RoleRoute>
          }
        />

        {/* ================= USUARIOS ================= */}

        {/* Solo ADMIN */}
        <Route
          path="users"
          element={
            <RoleRoute roles={["ADMIN"]}>
              <Users />
            </RoleRoute>
          }
        />

        {/* ================= ASIGNACIONES ================= */}

        {/* ADMIN + EDITOR */}
        <Route
          path="assignments"
          element={
            <RoleRoute roles={["ADMIN", "EDITOR"]}>
              <Assignments />
            </RoleRoute>
          }
        />

        <Route
          path="interviews"
          element={
            <RoleRoute roles={["ADMIN"]}>
              <SubmissionReviews readOnly />
            </RoleRoute>
          }
        />

        {/* ================= REPORTES ================= */}

        {/* ADMIN + EDITOR + VIEWER */}
        <Route
          path="reports"
          element={
            <RoleRoute roles={["ADMIN", "EDITOR", "VIEWER"]}>
              <Reports />
            </RoleRoute>
          }
        />

        <Route
          path="reports/:surveyId"
          element={
            <RoleRoute roles={["ADMIN", "EDITOR", "VIEWER"]}>
              <ReportDashboard />
            </RoleRoute>
          }
        />

        {/* ================= CONFIGURACIÓN ================= */}

        {/* Solo ADMIN */}
        <Route
          path="settings"
          element={
            <RoleRoute roles={["ADMIN"]}>
              <Settings />
            </RoleRoute>
          }
        />
      </Route>

      {/* =====================================================
          SUPERVISOR (Sin menú lateral)
         ===================================================== */}

      <Route
        path="/dashboard/reviews"
        element={
          <ProtectedRoute>
            <RoleRoute roles={["SUPERVISOR"]}>
              <SupervisorLayout />
            </RoleRoute>
          </ProtectedRoute>
        }
      >
        <Route index element={<SubmissionReviews />} />
      </Route>

      {/* =====================================================
          ENTREVISTADOR
         ===================================================== */}

      <Route
        path="/interviewer"
        element={
          <ProtectedRoute>
            <RoleRoute roles={["INTERVIEWER"]}>
              <InterviewerLayout />
            </RoleRoute>
          </ProtectedRoute>
        }
      >
        <Route index element={<MyAssignments />} />

        <Route path="assignments/:id" element={<AssignmentDetail />} />
      </Route>

      {/* ENCUESTA PÚBLICA */}
      <Route path="/s/:token" element={<PublicSurvey />} />

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

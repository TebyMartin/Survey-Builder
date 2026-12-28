"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsController = void 0;
exports.buildSubmissionCsv = buildSubmissionCsv;
const service_1 = require("./service");
const service = new service_1.ReportsService();
function buildSubmissionCsv(submissions) {
    const formatDate = (date) => {
        if (!date)
            return "";
        const parsedDate = new Date(date);
        if (Number.isNaN(parsedDate.getTime()))
            return "";
        return parsedDate.toISOString();
    };
    const columns = [
        { header: "submission_id", getValue: (submission) => submission.id ?? "" },
        {
            header: "interview_number",
            getValue: (submission) => {
                if (submission.formNumber == null)
                    return "";
                const formNumber = String(submission.formNumber);
                return /^\d+$/.test(formNumber)
                    ? formNumber.padStart(3, "0")
                    : formNumber;
            },
        },
        {
            header: "interviewer_id",
            getValue: (submission) => submission.interviewerId ?? "",
        },
        {
            header: "interviewer_name",
            getValue: (submission) => submission.interviewer
                ? `${submission.interviewer.firstName} ${submission.interviewer.lastName}`.trim()
                : "",
        },
        {
            header: "survey_id",
            getValue: (submission) => submission.surveyId ?? "",
        },
        {
            header: "assignment_id",
            getValue: (submission) => submission.assignmentId ?? "",
        },
        {
            header: "interview_date",
            getValue: (submission) => formatDate(submission.completedAt ?? submission.startedAt),
        },
        {
            header: "status",
            getValue: (submission) => submission.status ?? "",
        },
        {
            header: "status_label",
            getValue: (submission) => {
                switch (submission.status) {
                    case "COMPLETED":
                        return "Completada";
                    case "IN_PROGRESS":
                        return "Incompleta";
                    case "ABANDONED":
                        return "Abandonada";
                    default:
                        return submission.status ?? "";
                }
            },
        },
        {
            header: "location_status",
            getValue: (submission) => {
                const { latitude, longitude } = submission;
                if (latitude == null || longitude == null)
                    return "COORDINATES_MISSING";
                if (!Number.isFinite(latitude) ||
                    !Number.isFinite(longitude) ||
                    latitude < -90 ||
                    latitude > 90 ||
                    longitude < -180 ||
                    longitude > 180) {
                    return "COORDINATES_INVALID";
                }
                return "COORDINATES_AVAILABLE";
            },
        },
        {
            header: "latitude",
            getValue: (submission) => submission.latitude !== null && submission.latitude !== undefined
                ? String(submission.latitude)
                : "",
        },
        {
            header: "longitude",
            getValue: (submission) => submission.longitude !== null && submission.longitude !== undefined
                ? String(submission.longitude)
                : "",
        },
    ];
    const escapeCsv = (value) => {
        const text = String(value ?? "");
        return /[;,"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    const headerRow = columns.map((column) => escapeCsv(column.header)).join(";");
    const dataRows = submissions.map((submission) => columns.map((column) => escapeCsv(column.getValue(submission))).join(";"));
    return [headerRow, ...dataRows].join("\r\n");
}
class ReportsController {
    async submissionExport(req, res, next) {
        try {
            const exportData = (await service.submissionExport(req.params.surveyId, req.user.organizationId));
            const csv = buildSubmissionCsv(exportData.submissions);
            res
                .type("text/csv")
                .setHeader("Content-Disposition", `attachment; filename="survey-${req.params.surveyId}-submissions.csv"`)
                .send(`\uFEFF${csv}`);
        }
        catch (error) {
            next(error);
        }
    }
    async dashboard(req, res, next) {
        try {
            const surveyId = req.params.surveyId;
            const organizationId = req.user.organizationId;
            const data = await service.dashboard(surveyId, organizationId);
            res.json(data);
        }
        catch (error) {
            next(error);
        }
    }
}
exports.ReportsController = ReportsController;

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SubmissionService = void 0;
const repository_1 = require("./repository");
const repository_2 = require("../surverys/repository");
const repository_3 = require("../assignments/repository");
const conditionalQuestions_1 = require("./conditionalQuestions");
const repository = new repository_1.SubmissionRepository();
const surveyRepository = new repository_2.SurveyRepository();
const assignmentRepository = new repository_3.AssignmentsRepository();
class SubmissionService {
    // =========================================================
    // OBTENER RESULTADOS
    // =========================================================
    async getResults(surveyId, organizationId) {
        return repository.getResults(surveyId, organizationId);
    }
    async findForReview(organizationId) {
        return repository.findForReview(organizationId);
    }
    async findForAdmin(organizationId) {
        return repository.findForAdmin(organizationId);
    }
    async requestReview(submissionId, supervisorId, organizationId, comment) {
        return repository.requestReview(submissionId, supervisorId, organizationId, comment);
    }
    async approveReview(reviewId, organizationId) {
        return repository.approveReview(reviewId, organizationId);
    }
    // =========================================================
    // CREAR SUBMISSION
    // =========================================================
    async create(data) {
        // 1. Verificamos que la encuesta exista
        // y pertenezca a la organización
        const survey = await surveyRepository.findStatusById(data.surveyId, data.organizationId);
        if (!survey) {
            throw new Error("La encuesta no existe");
        }
        // 2. Verificamos que esté publicada
        if (survey.status !== "PUBLISHED") {
            throw new Error("La encuesta no está publicada");
        }
        // 3. Verificamos fecha de inicio
        if (survey.startsAt && survey.startsAt > new Date()) {
            throw new Error("La encuesta todavía no comenzó");
        }
        // 4. Verificamos fecha de finalización
        if (survey.endsAt && survey.endsAt < new Date()) {
            throw new Error("La encuesta ya finalizó");
        }
        // 5. Si existe una asignación, la validamos
        if (data.assignmentId) {
            const assignment = await assignmentRepository.findByIdSimple(data.assignmentId, data.organizationId);
            if (!assignment) {
                throw new Error("La asignación no existe");
            }
            // La asignación tiene que corresponder
            // a esta encuesta
            if (assignment.surveyId !== data.surveyId) {
                throw new Error("La asignación no corresponde a esta encuesta");
            }
            // Verificamos que no haya alcanzado
            // el objetivo
            if (assignment.status === "COMPLETED" ||
                assignment.completedResponses >= assignment.targetResponses) {
                throw new Error("Esta asignación ya alcanzó el objetivo de entrevistas");
            }
            // Si hay entrevistador,
            // verificamos que sea el asignado
            if (data.interviewerId && assignment.userId !== data.interviewerId) {
                throw new Error("Esta encuesta no está asignada a este entrevistador");
            }
        }
        // 6. Creamos la submission
        return repository.create({
            ...data,
            formNumber: data.formNumber,
        });
    }
    async syncOffline(data, interviewerId, organizationId, ipAddress, deviceInfo) {
        return repository.syncOffline({
            ...data,
            interviewerId,
            organizationId,
            ipAddress,
            deviceInfo: Array.isArray(deviceInfo) ? deviceInfo.join(", ") : deviceInfo,
        });
    }
    // =========================================================
    // GUARDAR RESPUESTAS
    // =========================================================
    async saveAnswers(submissionId, answers, organizationId, interviewerId) {
        return repository.saveAnswers(submissionId, answers, organizationId, interviewerId);
    }
    // =========================================================
    // COMPLETAR SUBMISSION
    // =========================================================
    async complete(submissionId, organizationId, interviewerId) {
        const submission = await repository.findSubmissionWithAnswers(submissionId, organizationId, interviewerId);
        console.log("🔎 SUBMISSION ANSWERS:", JSON.stringify(submission?.answers, null, 2));
        if (!submission) {
            throw new Error("Encuesta no encontrada");
        }
        // Si ya estaba completada,
        // no volvemos a incrementar
        // la asignación
        if (submission.status === "COMPLETED") {
            await repository.markLatestReviewUpdated(submissionId);
            return submission;
        }
        // Obtenemos las preguntas respondidas
        const answeredQuestions = submission.answers.map((answer) => answer.questionId);
        const conditionalAnswers = (0, conditionalQuestions_1.buildConditionalAnswers)(submission.answers);
        const questions = submission.survey.sections.flatMap((section) => section.questions);
        for (const question of questions) {
            if (!(0, conditionalQuestions_1.isQuestionVisible)(question, conditionalAnswers, questions)) {
                continue;
            }
            const answer = submission.answers.find((item) => item.questionId === question.id);
            // Validación de la pregunta principal
            if (question.required && !answer) {
                throw new Error(`Falta responder la pregunta: "${question.title}"`);
            }
            // Validación de campos internos de COMPOSITE
            if (question.type === "COMPOSITE" && question.compositeFields.length) {
                if (question.isRepeatable) {
                    const hasAnyValue = (answer?.compositeAnswers ?? []).some((compositeAnswer) => {
                        if (!compositeAnswer.value)
                            return false;
                        try {
                            const rows = JSON.parse(compositeAnswer.value);
                            return (Array.isArray(rows) &&
                                rows.some((value) => String(value ?? "").trim() !== ""));
                        }
                        catch {
                            return compositeAnswer.value.trim() !== "";
                        }
                    });
                    if (question.required && !hasAnyValue) {
                        throw new Error(`Agregue al menos un integrante en la pregunta "${question.title}".`);
                    }
                    continue;
                }
                for (const field of question.compositeFields) {
                    if (!field.required) {
                        continue;
                    }
                    const compositeAnswer = answer?.compositeAnswers.find((item) => item.fieldId === field.id);
                    const value = compositeAnswer?.value?.trim();
                    if (!value) {
                        throw new Error(`Falta completar el campo "${field.label}" de la pregunta "${question.title}"`);
                    }
                }
            }
        }
        // =======================================================
        // COMPLETAMOS LA SUBMISSION
        // =======================================================
        const completedSubmission = await repository.complete(submissionId, organizationId, interviewerId);
        // =======================================================
        // ACTUALIZAMOS LA ASIGNACIÓN
        // =======================================================
        // Las encuestas públicas no tienen assignmentId,
        // por lo tanto este bloque no se ejecuta.
        if (submission.assignmentId) {
            await assignmentRepository.increaseCompletedResponses(submission.assignmentId, organizationId);
        }
        return completedSubmission;
    }
    async getSubmissionOrganization(submissionId) {
        return repository.findSubmissionOrganization(submissionId);
    }
}
exports.SubmissionService = SubmissionService;

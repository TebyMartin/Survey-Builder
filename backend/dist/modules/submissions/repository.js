"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SubmissionRepository = void 0;
const client_1 = require("@prisma/client");
const AppError_1 = require("../../error/AppError");
const conditionalQuestions_1 = require("./conditionalQuestions");
const prisma = new client_1.PrismaClient();
class SubmissionRepository {
    async syncOffline(data) {
        return prisma.$transaction(async (tx) => {
            await tx.$queryRaw `
          SELECT "id"
          FROM "surveys"
          WHERE "id" = ${data.surveyId}
          FOR UPDATE
        `;
            await tx.$queryRaw `
          SELECT "id"
          FROM "survey_assignments"
          WHERE "id" = ${data.assignmentId}
          FOR UPDATE
        `;
            const assignment = await tx.surveyAssignment.findFirst({
                where: {
                    id: data.assignmentId,
                    surveyId: data.surveyId,
                    userId: data.interviewerId,
                    survey: {
                        organizationId: data.organizationId,
                        deletedAt: null,
                    },
                },
                select: { id: true },
            });
            if (!assignment) {
                throw new AppError_1.AppError("La asignación no pertenece a este encuestador.", 403);
            }
            const survey = await tx.survey.findFirst({
                where: {
                    id: data.surveyId,
                    organizationId: data.organizationId,
                    deletedAt: null,
                },
                include: {
                    sections: {
                        include: {
                            questions: {
                                include: {
                                    options: true,
                                    matrixRows: true,
                                    compositeFields: { include: { options: true } },
                                },
                            },
                        },
                    },
                },
            });
            if (!survey) {
                throw new AppError_1.AppError("La encuesta no existe para esta organización.", 404);
            }
            const formNumber = /^\d+$/.test(data.formNumber)
                ? String(Number(data.formNumber))
                : data.formNumber;
            const existingById = await tx.submission.findUnique({
                where: { id: data.id },
                select: {
                    id: true,
                    surveyId: true,
                    assignmentId: true,
                    interviewerId: true,
                    formNumber: true,
                    status: true,
                },
            });
            if (existingById) {
                if (existingById.surveyId !== data.surveyId ||
                    existingById.assignmentId !== data.assignmentId ||
                    existingById.interviewerId !== data.interviewerId ||
                    existingById.formNumber !== formNumber) {
                    throw new AppError_1.AppError("El identificador de esta entrevista ya está asociado a otros datos.", 409);
                }
                if (existingById.status === client_1.SubmissionStatus.COMPLETED) {
                    return { id: existingById.id, alreadySynced: true };
                }
                if (existingById.status !== client_1.SubmissionStatus.IN_PROGRESS) {
                    throw new AppError_1.AppError("La entrevista existente no se puede completar mediante sincronización offline.", 409);
                }
            }
            else {
                const existingByNumber = await tx.submission.findUnique({
                    where: {
                        surveyId_formNumber: {
                            surveyId: data.surveyId,
                            formNumber,
                        },
                    },
                    select: { id: true },
                });
                if (existingByNumber) {
                    throw new AppError_1.AppError("Ese número de entrevista ya existe en el servidor. La copia local se conservó para que puedas resolver el conflicto.", 409);
                }
            }
            const questions = survey.sections.flatMap((section) => section.questions);
            const answersByQuestion = new Map();
            for (const answer of data.answers) {
                if (answersByQuestion.has(answer.questionId)) {
                    throw new AppError_1.AppError("Hay preguntas duplicadas en la entrevista.", 400);
                }
                const question = questions.find((item) => item.id === answer.questionId);
                if (!question) {
                    throw new AppError_1.AppError("La entrevista contiene una pregunta que ya no pertenece a la encuesta.", 409);
                }
                const validOptionIds = new Set((question.options ?? []).map((option) => option.id));
                if ((answer.options ?? []).some((id) => !validOptionIds.has(id))) {
                    throw new AppError_1.AppError(`La pregunta "${question.title}" contiene una opción inválida.`, 400);
                }
                const validRowIds = new Set((question.matrixRows ?? []).map((item) => item.id));
                if ((answer.matrix ?? []).some((item) => !validRowIds.has(item.rowId))) {
                    throw new AppError_1.AppError(`La pregunta "${question.title}" contiene una fila de matriz inválida.`, 400);
                }
                const validFieldIds = new Set((question.compositeFields ?? []).map((item) => item.id));
                if ((answer.composite ?? []).some((item) => !validFieldIds.has(item.fieldId))) {
                    throw new AppError_1.AppError(`La pregunta "${question.title}" contiene un campo compuesto inválido.`, 400);
                }
                answersByQuestion.set(answer.questionId, answer);
            }
            const conditionalAnswers = (0, conditionalQuestions_1.buildConditionalAnswers)(data.answers);
            for (const question of questions) {
                if (!(0, conditionalQuestions_1.isQuestionVisible)(question, conditionalAnswers, questions)) {
                    continue;
                }
                const answer = answersByQuestion.get(question.id);
                if (question.required && !answer) {
                    throw new AppError_1.AppError(`Falta responder la pregunta: "${question.title}"`, 400);
                }
                if (question.required &&
                    question.type !== "COMPOSITE" &&
                    answer &&
                    !(Boolean(answer.value?.trim()) ||
                        (answer.options?.length ?? 0) > 0 ||
                        (answer.matrix?.length ?? 0) > 0)) {
                    throw new AppError_1.AppError(`Falta responder la pregunta: "${question.title}"`, 400);
                }
                if (question.required &&
                    question.type === "COMPOSITE" &&
                    question.compositeFields.length) {
                    if (question.isRepeatable) {
                        const hasAnyValue = (answer?.composite ?? []).some((field) => {
                            if (!field.value?.trim())
                                return false;
                            try {
                                const rows = JSON.parse(field.value);
                                return (Array.isArray(rows) &&
                                    rows.some((value) => String(value ?? "").trim() !== ""));
                            }
                            catch {
                                return true;
                            }
                        });
                        if (!hasAnyValue) {
                            throw new AppError_1.AppError(`Agregá al menos un registro en "${question.title}".`, 400);
                        }
                    }
                    else {
                        for (const field of question.compositeFields) {
                            if (!field.required)
                                continue;
                            const value = answer?.composite?.find((item) => item.fieldId === field.id)?.value;
                            if (!value?.trim()) {
                                throw new AppError_1.AppError(`Falta completar "${field.label}" de "${question.title}".`, 400);
                            }
                        }
                    }
                }
            }
            if (!existingById) {
                await tx.submission.create({
                    data: {
                        id: data.id,
                        formNumber,
                        surveyId: data.surveyId,
                        assignmentId: data.assignmentId,
                        interviewerId: data.interviewerId,
                        startedAt: new Date(data.startedAt),
                        latitude: data.latitude ?? null,
                        longitude: data.longitude ?? null,
                        ipAddress: data.ipAddress,
                        deviceInfo: data.deviceInfo,
                        status: client_1.SubmissionStatus.IN_PROGRESS,
                    },
                });
            }
            for (const answer of data.answers) {
                const savedAnswer = await tx.answer.upsert({
                    where: {
                        submissionId_questionId: {
                            submissionId: data.id,
                            questionId: answer.questionId,
                        },
                    },
                    create: {
                        submissionId: data.id,
                        questionId: answer.questionId,
                        value: answer.options?.length ||
                            answer.matrix?.length ||
                            answer.composite?.length
                            ? null
                            : (answer.value ?? null),
                    },
                    update: {
                        value: answer.options?.length ||
                            answer.matrix?.length ||
                            answer.composite?.length
                            ? null
                            : (answer.value ?? null),
                        options: { deleteMany: {} },
                        matrixAnswers: { deleteMany: {} },
                        compositeAnswers: { deleteMany: {} },
                    },
                });
                if (answer.options?.length) {
                    await tx.answerOption.createMany({
                        data: answer.options.map((questionOptionId) => ({
                            answerId: savedAnswer.id,
                            questionOptionId,
                            value: questions
                                .find((question) => question.id === answer.questionId)
                                ?.options.find((option) => option.id === questionOptionId)
                                ?.isOther
                                ? (answer.value ?? null)
                                : null,
                        })),
                    });
                }
                if (answer.matrix?.length) {
                    await tx.answerMatrix.createMany({
                        data: answer.matrix.map((item) => ({
                            answerId: savedAnswer.id,
                            rowId: item.rowId,
                            value: item.value ?? null,
                        })),
                    });
                }
                if (answer.composite?.length) {
                    await tx.compositeAnswer.createMany({
                        data: answer.composite.map((item) => ({
                            answerId: savedAnswer.id,
                            fieldId: item.fieldId,
                            value: item.value ?? null,
                        })),
                    });
                }
            }
            const completedAt = new Date(data.completedAt);
            const completed = await tx.submission.updateMany({
                where: {
                    id: data.id,
                    status: client_1.SubmissionStatus.IN_PROGRESS,
                },
                data: {
                    status: client_1.SubmissionStatus.COMPLETED,
                    completedAt,
                },
            });
            if (completed.count === 1) {
                const updatedAssignment = await tx.surveyAssignment.update({
                    where: { id: data.assignmentId },
                    data: { completedResponses: { increment: 1 } },
                    select: { completedResponses: true, targetResponses: true },
                });
                if (updatedAssignment.completedResponses >=
                    updatedAssignment.targetResponses) {
                    await tx.surveyAssignment.update({
                        where: { id: data.assignmentId },
                        data: { status: "COMPLETED", completedAt },
                    });
                }
                else {
                    await tx.surveyAssignment.update({
                        where: { id: data.assignmentId },
                        data: {
                            status: "IN_PROGRESS",
                            startedAt: new Date(data.startedAt),
                        },
                    });
                }
            }
            return { id: data.id, alreadySynced: false };
        }, { timeout: 30000 });
    }
    // =========================================================
    // CREAR SUBMISSION
    // =========================================================
    async create(data) {
        const survey = await prisma.survey.findFirst({
            where: {
                id: data.surveyId,
                organizationId: data.organizationId,
                deletedAt: null,
            },
        });
        if (!survey) {
            throw new Error("La encuesta no pertenece a esta organización");
        }
        return prisma.$transaction(async (transaction) => {
            await transaction.$queryRaw `
        SELECT "id"
        FROM "surveys"
        WHERE "id" = ${data.surveyId}
        FOR UPDATE
      `;
            let formNumber = data.formNumber;
            if (formNumber === undefined) {
                const existingSubmissions = await transaction.submission.findMany({
                    where: { surveyId: data.surveyId },
                    select: { formNumber: true },
                });
                const latestNumericNumber = existingSubmissions.reduce((latest, item) => {
                    if (!/^\d+$/.test(item.formNumber))
                        return latest;
                    const number = Number(item.formNumber);
                    return Number.isSafeInteger(number)
                        ? Math.max(latest, number)
                        : latest;
                }, 0);
                formNumber = String(latestNumericNumber + 1);
            }
            else {
                if (/^\d+$/.test(formNumber)) {
                    formNumber = String(Number(formNumber));
                }
                const existingSubmission = await transaction.submission.findUnique({
                    where: {
                        surveyId_formNumber: {
                            surveyId: data.surveyId,
                            formNumber,
                        },
                    },
                    select: { id: true },
                });
                if (existingSubmission) {
                    throw new AppError_1.AppError("Ese número ya está registrado para esta encuesta.", 409);
                }
            }
            return transaction.submission.create({
                data: {
                    formNumber,
                    surveyId: data.surveyId,
                    assignmentId: data.assignmentId,
                    interviewerId: data.interviewerId,
                    latitude: data.latitude,
                    longitude: data.longitude,
                    ipAddress: data.ipAddress,
                    deviceInfo: data.deviceInfo,
                },
            });
        });
    }
    async findForReview(organizationId) {
        return prisma.submission.findMany({
            where: {
                status: client_1.SubmissionStatus.COMPLETED,
                interviewerId: { not: null },
                survey: { organizationId, deletedAt: null },
            },
            include: {
                survey: { select: { id: true, title: true } },
                interviewer: {
                    select: { id: true, firstName: true, lastName: true },
                },
                answers: {
                    include: {
                        question: {
                            include: {
                                section: {
                                    select: { id: true, title: true, order: true },
                                },
                                options: true,
                                matrixRows: { orderBy: { order: "asc" } },
                                compositeFields: {
                                    orderBy: { order: "asc" },
                                    include: { options: true },
                                },
                            },
                        },
                        options: { include: { questionOption: true } },
                        matrixAnswers: { include: { row: true } },
                        compositeAnswers: { include: { field: true } },
                    },
                },
                reviews: {
                    orderBy: { requestedAt: "desc" },
                    include: {
                        supervisor: {
                            select: { id: true, firstName: true, lastName: true },
                        },
                    },
                },
            },
            orderBy: [{ completedAt: "desc" }, { formNumber: "desc" }],
        });
    }
    async findForAdmin(organizationId) {
        return prisma.submission.findMany({
            where: {
                survey: { organizationId, deletedAt: null },
            },
            select: {
                id: true,
                formNumber: true,
                surveyId: true,
                assignmentId: true,
                interviewerId: true,
                status: true,
                latitude: true,
                longitude: true,
                startedAt: true,
                completedAt: true,
                survey: { select: { id: true, title: true } },
                interviewer: {
                    select: { id: true, firstName: true, lastName: true },
                },
                answers: {
                    include: {
                        question: {
                            include: {
                                section: {
                                    select: { id: true, title: true, order: true },
                                },
                                options: true,
                                matrixRows: { orderBy: { order: "asc" } },
                                compositeFields: {
                                    orderBy: { order: "asc" },
                                    include: { options: true },
                                },
                            },
                        },
                        options: { include: { questionOption: true } },
                        matrixAnswers: { include: { row: true } },
                        compositeAnswers: { include: { field: true } },
                    },
                },
                reviews: {
                    orderBy: { requestedAt: "desc" },
                    include: {
                        supervisor: {
                            select: { id: true, firstName: true, lastName: true },
                        },
                    },
                },
            },
            orderBy: [{ startedAt: "desc" }, { formNumber: "desc" }],
        });
    }
    async requestReview(submissionId, supervisorId, organizationId, comment) {
        return prisma.$transaction(async (transaction) => {
            await transaction.$queryRaw `
        SELECT "id"
        FROM "submissions"
        WHERE "id" = ${submissionId}
        FOR UPDATE
      `;
            const submission = await transaction.submission.findFirst({
                where: {
                    id: submissionId,
                    status: client_1.SubmissionStatus.COMPLETED,
                    interviewerId: { not: null },
                    survey: { organizationId, deletedAt: null },
                },
                select: { id: true },
            });
            if (!submission) {
                throw new Error("No se encontró una entrevista completada para revisar.");
            }
            const activeReview = await transaction.submissionReview.findFirst({
                where: {
                    submissionId,
                    status: "CHANGES_REQUESTED",
                },
                select: { id: true },
            });
            if (activeReview) {
                throw new Error("Esta entrevista ya tiene una corrección pendiente.");
            }
            return transaction.submissionReview.create({
                data: {
                    submissionId,
                    supervisorId,
                    comment,
                },
                include: {
                    supervisor: {
                        select: { id: true, firstName: true, lastName: true },
                    },
                },
            });
        });
    }
    async approveReview(reviewId, organizationId) {
        const review = await prisma.submissionReview.findFirst({
            where: {
                id: reviewId,
                status: "UPDATED",
                submission: {
                    survey: { organizationId, deletedAt: null },
                },
            },
            select: { id: true },
        });
        if (!review) {
            throw new Error("Solo se pueden aprobar entrevistas ya modificadas.");
        }
        const updated = await prisma.submissionReview.updateMany({
            where: { id: reviewId, status: "UPDATED" },
            data: { status: "APPROVED", resolvedAt: new Date() },
        });
        if (updated.count !== 1) {
            throw new Error("La revisión cambió mientras se intentaba aprobar.");
        }
        return prisma.submissionReview.findUniqueOrThrow({
            where: { id: reviewId },
        });
    }
    async markLatestReviewUpdated(submissionId) {
        const latestReview = await prisma.submissionReview.findFirst({
            where: { submissionId, status: "CHANGES_REQUESTED" },
            orderBy: { requestedAt: "desc" },
            select: { id: true },
        });
        if (!latestReview) {
            return;
        }
        await prisma.submissionReview.update({
            where: { id: latestReview.id },
            data: { status: "UPDATED" },
        });
    }
    // =========================================================
    // GUARDAR RESPUESTAS
    // =========================================================
    async saveAnswers(submissionId, answers, organizationId, interviewerId) {
        const submission = await prisma.submission.findFirst({
            where: {
                id: submissionId,
                ...(interviewerId ? { interviewerId } : {}),
                survey: {
                    organizationId,
                    deletedAt: null,
                },
            },
        });
        if (!submission) {
            throw new Error("La encuesta no pertenece a esta organización");
        }
        return prisma.$transaction(async (tx) => {
            for (const answer of answers) {
                const existingAnswer = await tx.answer.findFirst({
                    where: {
                        submissionId,
                        questionId: answer.questionId,
                    },
                });
                let savedAnswer;
                if (existingAnswer) {
                    savedAnswer = await tx.answer.update({
                        where: {
                            id: existingAnswer.id,
                        },
                        data: {
                            value: answer.matrix?.length ||
                                answer.options?.length ||
                                answer.composite?.length
                                ? null
                                : answer.value,
                        },
                    });
                    await tx.answerOption.deleteMany({
                        where: {
                            answerId: existingAnswer.id,
                        },
                    });
                    await tx.answerMatrix.deleteMany({
                        where: {
                            answerId: existingAnswer.id,
                        },
                    });
                    await tx.compositeAnswer.deleteMany({
                        where: {
                            answerId: existingAnswer.id,
                        },
                    });
                }
                else {
                    savedAnswer = await tx.answer.create({
                        data: {
                            submissionId,
                            questionId: answer.questionId,
                            value: answer.matrix?.length ||
                                answer.options?.length ||
                                answer.composite?.length
                                ? null
                                : answer.value,
                        },
                    });
                }
                // =====================================================
                // GUARDAR OPCIONES
                // =====================================================
                if (answer.options?.length) {
                    for (const optionId of answer.options) {
                        const questionOption = await tx.questionOption.findUnique({
                            where: {
                                id: optionId,
                            },
                        });
                        if (!questionOption) {
                            continue;
                        }
                        await tx.answerOption.create({
                            data: {
                                answerId: savedAnswer.id,
                                questionOptionId: optionId,
                                // Si es "Otro", guardamos el texto escrito
                                value: questionOption.isOther ? (answer.value ?? null) : null,
                            },
                        });
                    }
                }
                // =====================================================
                // GUARDAR MATRIZ
                // =====================================================
                if (answer.matrix?.length) {
                    console.log("🟠 MATRIX QUE LLEGA AL REPOSITORY:", JSON.stringify(answer.matrix, null, 2));
                    for (const row of answer.matrix) {
                        const matrixRow = await tx.questionMatrixRow.findFirst({
                            where: {
                                id: row.rowId,
                                questionId: answer.questionId,
                            },
                        });
                        if (!matrixRow) {
                            continue;
                        }
                        console.log("🟡 CREANDO ANSWER MATRIX:", {
                            answerId: savedAnswer.id,
                            rowId: row.rowId,
                            value: row.value,
                        });
                        await tx.answerMatrix.create({
                            data: {
                                answerId: savedAnswer.id,
                                rowId: row.rowId,
                                value: row.value ?? null,
                            },
                        });
                    }
                }
                // =====================================================
                // GUARDAR COMPOSITE
                // =====================================================
                if (answer.composite?.length) {
                    for (const field of answer.composite) {
                        const compositeField = await tx.compositeField.findFirst({
                            where: {
                                id: field.fieldId,
                                questionId: answer.questionId,
                            },
                        });
                        console.log("🟡 REQUIRED DEL CAMPO:", {
                            fieldId: compositeField?.id,
                            label: compositeField?.label,
                            required: compositeField?.required,
                        });
                        console.log("🔵 COMPOSITE QUE LLEGA AL REPOSITORY:", {
                            questionId: answer.questionId,
                            fieldId: field.fieldId,
                            value: field.value,
                        });
                        if (!compositeField) {
                            continue;
                        }
                        const createdCompositeAnswer = await tx.compositeAnswer.create({
                            data: {
                                answerId: savedAnswer.id,
                                fieldId: field.fieldId,
                                value: field.value ?? null,
                            },
                        });
                        console.log("🟣 COMPOSITE ANSWER GUARDADO:", createdCompositeAnswer);
                    }
                }
            }
            return true;
        });
    }
    // =========================================================
    // COMPLETAR SUBMISSION
    // =========================================================
    async complete(submissionId, organizationId, interviewerId) {
        // Verificamos que pertenezca a la organización
        const submission = await prisma.submission.findFirst({
            where: {
                id: submissionId,
                ...(interviewerId ? { interviewerId } : {}),
                survey: {
                    organizationId,
                    deletedAt: null,
                },
            },
            include: {
                survey: {
                    include: {
                        sections: {
                            include: {
                                questions: {
                                    include: {
                                        options: true,
                                        compositeFields: { include: { options: true } },
                                    },
                                },
                            },
                        },
                    },
                },
                answers: {
                    include: {
                        options: true,
                        matrixAnswers: true,
                        compositeAnswers: true,
                    },
                },
            },
        });
        if (!submission) {
            throw new Error("La encuesta no pertenece a esta organización");
        }
        console.log("🟢 VALIDACIÓN COMPLETE - PREGUNTAS Y RESPUESTAS:", JSON.stringify({
            questions: submission.survey.sections.flatMap((section) => section.questions.map((question) => ({
                id: question.id,
                title: question.title,
                type: question.type,
                required: question.required,
                compositeFields: question.compositeFields.map((field) => ({
                    id: field.id,
                    label: field.label,
                    required: field.required,
                })),
            }))),
            answers: submission.answers.map((answer) => ({
                questionId: answer.questionId,
                value: answer.value,
                options: answer.options,
                matrixAnswers: answer.matrixAnswers,
                compositeAnswers: answer.compositeAnswers,
            })),
        }, null, 2));
        // =====================================================
        // VALIDAR PREGUNTAS OBLIGATORIAS
        // =====================================================
        const questions = submission.survey.sections.flatMap((section) => section.questions);
        const conditionalAnswers = (0, conditionalQuestions_1.buildConditionalAnswers)(submission.answers);
        for (const question of questions) {
            if (!question.required ||
                !(0, conditionalQuestions_1.isQuestionVisible)(question, conditionalAnswers, questions)) {
                continue;
            }
            const answer = submission.answers.find((answer) => answer.questionId === question.id);
            // ---------------------------------------------------
            // PREGUNTA COMPOSITE
            // ---------------------------------------------------
            if (question.type === "COMPOSITE") {
                for (const field of question.compositeFields) {
                    if (!field.required) {
                        continue;
                    }
                    const compositeAnswer = answer?.compositeAnswers.find((item) => item.fieldId === field.id);
                    if (!compositeAnswer ||
                        compositeAnswer.value === null ||
                        compositeAnswer.value === undefined ||
                        compositeAnswer.value.trim() === "") {
                        throw new Error(`El campo "${field.label}" es obligatorio`);
                    }
                }
                continue;
            }
            // ---------------------------------------------------
            // PREGUNTAS NORMALES
            // ---------------------------------------------------
            const hasValue = answer &&
                ((answer.value !== null &&
                    answer.value !== undefined &&
                    answer.value.trim() !== "") ||
                    answer.options.length > 0 ||
                    answer.matrixAnswers.length > 0);
            if (!hasValue) {
                throw new Error(`La pregunta "${question.title}" es obligatoria`);
            }
        }
        // =====================================================
        // COMPLETAR SUBMISSION
        // =====================================================
        return prisma.submission.update({
            where: {
                id: submissionId,
            },
            data: {
                status: client_1.SubmissionStatus.COMPLETED,
                completedAt: new Date(),
            },
        });
    }
    // =========================================================
    // OBTENER RESULTADOS
    // =========================================================
    async getResults(surveyId, organizationId) {
        return prisma.survey.findFirst({
            where: {
                id: surveyId,
                organizationId,
                deletedAt: null,
            },
            include: {
                submissions: {
                    include: {
                        interviewer: {
                            select: {
                                id: true,
                                firstName: true,
                                lastName: true,
                            },
                        },
                        answers: {
                            include: {
                                question: {
                                    include: {
                                        options: true,
                                        matrixRows: {
                                            orderBy: {
                                                order: "asc",
                                            },
                                        },
                                        compositeFields: {
                                            orderBy: {
                                                order: "asc",
                                            },
                                            include: {
                                                options: {
                                                    orderBy: {
                                                        order: "asc",
                                                    },
                                                },
                                            },
                                        },
                                    },
                                },
                                options: {
                                    include: {
                                        questionOption: true,
                                    },
                                },
                                matrixAnswers: {
                                    include: {
                                        row: true,
                                    },
                                },
                                compositeAnswers: {
                                    include: {
                                        field: true,
                                    },
                                },
                            },
                        },
                    },
                },
            },
        });
    }
    // =========================================================
    // BUSCAR SUBMISSION CON RESPUESTAS
    // =========================================================
    async findSubmissionWithAnswers(submissionId, organizationId, interviewerId) {
        return prisma.submission.findFirst({
            where: {
                id: submissionId,
                ...(interviewerId ? { interviewerId } : {}),
                survey: {
                    organizationId,
                    deletedAt: null,
                },
            },
            include: {
                survey: {
                    include: {
                        sections: {
                            include: {
                                questions: {
                                    include: {
                                        options: true,
                                        compositeFields: {
                                            orderBy: {
                                                order: "asc",
                                            },
                                            include: {
                                                options: true,
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                answers: {
                    include: {
                        matrixAnswers: {
                            include: {
                                row: true,
                            },
                        },
                        options: {
                            include: {
                                questionOption: true,
                            },
                        },
                        compositeAnswers: {
                            include: {
                                field: true,
                            },
                        },
                    },
                },
            },
        });
    }
    async findSubmissionOrganization(submissionId) {
        return prisma.submission.findUnique({
            where: {
                id: submissionId,
            },
            select: {
                survey: {
                    select: {
                        organizationId: true,
                    },
                },
            },
        });
    }
}
exports.SubmissionRepository = SubmissionRepository;

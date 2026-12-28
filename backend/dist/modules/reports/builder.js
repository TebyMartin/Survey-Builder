"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsBuilder = void 0;
function parseCompositeOptionValues(value) {
    try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed))
            return parsed.map((item) => String(item ?? ""));
        if (typeof parsed === "object" &&
            parsed !== null &&
            "options" in parsed &&
            Array.isArray(parsed.options)) {
            return parsed.options.map((item) => String(item ?? ""));
        }
    }
    catch {
        return [value];
    }
    return [value];
}
class ReportsBuilder {
    dashboard(data) {
        const completedSubmissions = data.completedSubmissions ?? [];
        // ==========================================
        // TIEMPO PROMEDIO
        // ==========================================
        const averageTime = completedSubmissions.length > 0
            ? Math.round(completedSubmissions.reduce((acc, submission) => {
                if (!submission.completedAt || !submission.startedAt) {
                    return acc;
                }
                return (acc +
                    (new Date(submission.completedAt).getTime() -
                        new Date(submission.startedAt).getTime()));
            }, 0) /
                completedSubmissions.length /
                1000)
            : 0;
        // ==========================================
        // RESUMEN DE PREGUNTAS
        // ==========================================
        const questionSummaries = (data.questions ?? [])
            .map((question) => {
            const answerList = question.answers ?? [];
            const answerDates = answerList
                .filter((answer) => answer.createdAt)
                .map((answer) => new Date(answer.createdAt).getTime());
            const firstAnswerAt = answerDates.length > 0
                ? Math.min(...answerDates)
                : Number.MAX_SAFE_INTEGER;
            // ==========================================
            // SCALE
            // ==========================================
            if (question.type === "SCALE") {
                const counts = {};
                answerList.forEach((answer) => {
                    if (answer.value === null || answer.value === undefined) {
                        return;
                    }
                    const value = String(answer.value);
                    counts[value] = (counts[value] ?? 0) + 1;
                });
                return {
                    id: question.id,
                    title: question.title,
                    type: question.type,
                    firstAnswerAt,
                    answered: answerList.length,
                    total: data.total,
                    answers: Object.entries(counts)
                        .sort(([a], [b]) => Number(a) - Number(b))
                        .map(([label, count]) => ({
                        label,
                        count,
                        percentage: answerList.length > 0 ? count / answerList.length : 0,
                    })),
                };
            }
            console.log("🔎 MATRIX DATA:", JSON.stringify((data.questions ?? [])
                .filter((q) => q.type === "MATRIX")
                .map((q) => ({
                id: q.id,
                title: q.title,
                matrixRows: q.matrixRows,
                answers: q.answers?.map((a) => ({
                    id: a.id,
                    questionId: a.questionId,
                    value: a.value,
                    matrixAnswers: a.matrixAnswers,
                })),
            })), null, 2));
            /* ==========================================
       MATRIX
    ========================================== */
            if (question.type === "MATRIX") {
                const answers = (question.matrixRows ?? []).map((row) => {
                    const values = answerList
                        .flatMap((answer) => answer.matrixAnswers ?? [])
                        .filter((matrixAnswer) => matrixAnswer.rowId === row.id)
                        .map((matrixAnswer) => String(matrixAnswer.value ?? "").trim())
                        .filter((value) => value !== "");
                    const counts = {};
                    values.forEach((value) => {
                        counts[value] = (counts[value] ?? 0) + 1;
                    });
                    return {
                        id: row.id,
                        label: row.label,
                        answered: values.length,
                        // Distribución de respuestas
                        values: Object.entries(counts)
                            .sort(([a], [b]) => Number(a) - Number(b))
                            .map(([value, count]) => ({
                            value,
                            count,
                            percentage: values.length > 0 ? count / values.length : 0,
                        })),
                    };
                });
                return {
                    id: question.id,
                    title: question.title,
                    type: question.type,
                    firstAnswerAt,
                    answered: answerList.length,
                    total: data.total,
                    answers,
                };
            }
            // ==========================================
            // PREGUNTAS CON OPCIONES
            // ==========================================
            /* ==========================================
       NPS
    ========================================== */
            if (question.type === "NPS") {
                return {
                    id: question.id,
                    title: question.title,
                    type: question.type,
                    firstAnswerAt,
                    answered: answerList.length,
                    total: data.total,
                    answers: answerList
                        .filter((answer) => answer.value !== null &&
                        answer.value !== undefined &&
                        String(answer.value).trim() !== "")
                        .map((answer) => Number(answer.value))
                        .filter((value) => !Number.isNaN(value)),
                };
            }
            if (question.type === "COMPOSITE") {
                if (question.isRepeatable) {
                    const responses = answerList
                        .map((answer) => {
                        const fieldValues = new Map();
                        let rowCount = 0;
                        for (const field of question.compositeFields ?? []) {
                            const storedValue = (answer.compositeAnswers ?? []).find((item) => item.fieldId === field.id)?.value;
                            let values = [];
                            if (typeof storedValue === "string") {
                                try {
                                    const parsed = JSON.parse(storedValue);
                                    values = Array.isArray(parsed)
                                        ? parsed.map((value) => String(value ?? ""))
                                        : [storedValue];
                                }
                                catch {
                                    values = [storedValue];
                                }
                            }
                            fieldValues.set(field.id, values);
                            rowCount = Math.max(rowCount, values.length);
                        }
                        const rows = Array.from({ length: rowCount }, (_, index) => Object.fromEntries((question.compositeFields ?? []).map((field) => {
                            const value = fieldValues.get(field.id)?.[index] ?? "";
                            const values = field.type === "CHECKBOX" ||
                                field.type === "MULTISELECT"
                                ? parseCompositeOptionValues(value)
                                : [value];
                            const labels = values.map((item) => {
                                const option = (field.options ?? []).find((candidate) => candidate.value === item ||
                                    candidate.id === item ||
                                    candidate.label?.toLowerCase() ===
                                        item.toLowerCase());
                                return option?.label ?? item;
                            });
                            return [field.id, labels.join(", ")];
                        }))).filter((row) => Object.values(row).some((value) => String(value ?? "").trim() !== ""));
                        return {
                            interviewNumber: answer.submission?.formNumber ?? null,
                            rows,
                        };
                    })
                        .filter((response) => response.rows.length > 0);
                    return {
                        id: question.id,
                        title: question.title,
                        type: question.type,
                        isRepeatable: true,
                        firstAnswerAt,
                        answered: responses.length,
                        total: data.total,
                        answers: [],
                        repeatableFields: (question.compositeFields ?? []).map((field) => ({
                            id: field.id,
                            label: field.label,
                        })),
                        responses,
                    };
                }
                const answers = (question.compositeFields ?? []).map((field) => {
                    const values = answerList
                        .flatMap((answer) => answer.compositeAnswers ?? [])
                        .filter((compositeAnswer) => compositeAnswer.fieldId === field.id)
                        .map((compositeAnswer) => String(compositeAnswer.value ?? "").trim())
                        .filter((value) => value !== "");
                    const baseField = {
                        id: field.id,
                        label: field.label || "",
                        type: field.type,
                        answered: values.length,
                    };
                    // NUMBER
                    if (field.type === "NUMBER") {
                        const numbers = values
                            .map((value) => Number(value))
                            .filter((value) => !Number.isNaN(value));
                        if (numbers.length === 0) {
                            return {
                                ...baseField,
                                values: [],
                                average: 0,
                                min: null,
                                max: null,
                            };
                        }
                        const sum = numbers.reduce((acc, value) => acc + value, 0);
                        return {
                            ...baseField,
                            values: numbers,
                            average: sum / numbers.length,
                            min: Math.min(...numbers),
                            max: Math.max(...numbers),
                        };
                    }
                    // SELECT / RADIO / SCALE
                    if (field.type === "SELECT" ||
                        field.type === "RADIO" ||
                        field.type === "SCALE") {
                        const counts = {};
                        values.forEach((value) => {
                            const matching = (field.options ?? []).find((opt) => opt.value === value ||
                                opt.id === value ||
                                opt.label?.toLowerCase() === value.toLowerCase());
                            const label = matching?.label ?? value;
                            counts[label] = (counts[label] ?? 0) + 1;
                        });
                        return {
                            ...baseField,
                            values: Object.entries(counts)
                                .sort(([, a], [, b]) => b - a)
                                .map(([value, count]) => ({
                                value,
                                count,
                                percentage: values.length > 0 ? count / values.length : 0,
                            })),
                        };
                    }
                    // CHECKBOX / MULTISELECT
                    if (field.type === "CHECKBOX" || field.type === "MULTISELECT") {
                        const counts = {};
                        values.forEach((value) => {
                            try {
                                const parsed = JSON.parse(value);
                                const selectedOptions = Array.isArray(parsed)
                                    ? parsed
                                    : Array.isArray(parsed?.options)
                                        ? parsed.options
                                        : null;
                                if (selectedOptions) {
                                    selectedOptions.forEach((item) => {
                                        const itemStr = String(item);
                                        const matching = (field.options ?? []).find((opt) => opt.value === itemStr ||
                                            opt.id === itemStr ||
                                            opt.label?.toLowerCase() === itemStr.toLowerCase());
                                        const label = matching?.label ?? itemStr;
                                        counts[label] = (counts[label] ?? 0) + 1;
                                    });
                                    return;
                                }
                            }
                            catch {
                                // Si no es JSON, lo tratamos como valor normal.
                            }
                            const matching = (field.options ?? []).find((opt) => opt.value === value ||
                                opt.id === value ||
                                opt.label?.toLowerCase() === value.toLowerCase());
                            const label = matching?.label ?? value;
                            counts[label] = (counts[label] ?? 0) + 1;
                        });
                        return {
                            ...baseField,
                            values: Object.entries(counts)
                                .sort(([, a], [, b]) => b - a)
                                .map(([value, count]) => ({
                                value,
                                count,
                                percentage: values.length > 0 ? count / values.length : 0,
                            })),
                        };
                    }
                    // EMAIL / TEXT / DATE / CUALQUIER OTRO
                    return {
                        ...baseField,
                        values,
                    };
                });
                return {
                    id: question.id,
                    title: question.title,
                    type: question.type,
                    firstAnswerAt,
                    answered: answerList.length,
                    total: data.total,
                    answers,
                };
            }
            const isOptionQuestion = [
                "RADIO",
                "SELECT",
                "CHECKBOX",
                "MULTISELECT",
            ].includes(question.type);
            if (isOptionQuestion) {
                const answers = [];
                const answeredCount = answerList.filter((answer) => (typeof answer.value === "string" &&
                    answer.value.trim() !== "") ||
                    (answer.options?.length ?? 0) > 0).length;
                (question.options ?? []).forEach((option) => {
                    // ======================================
                    // CHECKBOX / MULTISELECT
                    // ======================================
                    if (question.type === "CHECKBOX" ||
                        question.type === "MULTISELECT") {
                        const matchingAnswers = answerList.filter((answer) => answer.options?.some((o) => o.questionOptionId === option.id));
                        // ======================================
                        // OPCIÓN "OTRO"
                        // ======================================
                        if (option.isOther) {
                            const otherValues = {};
                            matchingAnswers.forEach((answer) => {
                                // El texto de "Otro" está guardado
                                // en answer.options[].value
                                answer.options?.forEach((answerOption) => {
                                    if (answerOption.questionOptionId === option.id &&
                                        typeof answerOption.value === "string") {
                                        const text = answerOption.value.trim();
                                        if (text) {
                                            otherValues[text] = (otherValues[text] ?? 0) + 1;
                                        }
                                    }
                                });
                            });
                            Object.entries(otherValues).forEach(([text, count]) => {
                                answers.push({
                                    label: `Otro: ${text}`,
                                    count,
                                    percentage: answerList.length > 0 ? count / answerList.length : 0,
                                });
                            });
                            const withText = Object.values(otherValues).reduce((acc, count) => acc + count, 0);
                            const withoutText = matchingAnswers.length - withText;
                            if (withoutText > 0) {
                                answers.push({
                                    label: "Otro",
                                    count: withoutText,
                                    percentage: answerList.length > 0
                                        ? withoutText / answerList.length
                                        : 0,
                                });
                            }
                            return;
                        }
                        // ======================================
                        // OPCIÓN NORMAL
                        // ======================================
                        const count = matchingAnswers.length;
                        answers.push({
                            label: option.label,
                            count,
                            percentage: answerList.length > 0 ? count / answerList.length : 0,
                        });
                        return;
                    }
                    // ======================================
                    // RADIO / SELECT / NPS
                    // ======================================
                    const matchingAnswers = answerList.filter((answer) => answer.value === option.id ||
                        answer.value === option.value ||
                        answer.value === option.label ||
                        answer.options?.some((answerOption) => answerOption.questionOptionId === option.id));
                    const count = matchingAnswers.length;
                    if (option.isOther) {
                        const otherValues = {};
                        matchingAnswers.forEach((answer) => {
                            // Para RADIO / SELECT el texto de "Otro"
                            // también debería estar disponible en answer.options
                            answer.options?.forEach((answerOption) => {
                                if (answerOption.questionOptionId === option.id &&
                                    typeof answerOption.value === "string") {
                                    const text = answerOption.value.trim();
                                    if (text) {
                                        otherValues[text] = (otherValues[text] ?? 0) + 1;
                                    }
                                }
                            });
                        });
                        Object.entries(otherValues).forEach(([text, count]) => {
                            answers.push({
                                label: `Otro: ${text}`,
                                count,
                                percentage: answerList.length > 0 ? count / answerList.length : 0,
                            });
                        });
                        const withText = Object.values(otherValues).reduce((acc, value) => acc + value, 0);
                        const withoutText = count - withText;
                        if (withoutText > 0) {
                            answers.push({
                                label: "Otro",
                                count: withoutText,
                                percentage: answerList.length > 0 ? withoutText / answerList.length : 0,
                            });
                        }
                        return;
                    }
                    answers.push({
                        label: option.label,
                        count,
                        percentage: answerList.length > 0 ? count / answerList.length : 0,
                    });
                });
                return {
                    id: question.id,
                    title: question.title,
                    type: question.type,
                    firstAnswerAt,
                    answered: answeredCount,
                    total: data.total,
                    answers,
                };
            }
            // ==========================================
            // TEXTO / EMAIL / NUMBER / DATE / ETC.
            // ==========================================
            return {
                id: question.id,
                title: question.title,
                type: question.type,
                firstAnswerAt,
                answered: answerList.length,
                total: data.total,
                answers: answerList
                    .filter((answer) => answer.value !== null &&
                    answer.value !== undefined &&
                    String(answer.value).trim() !== "")
                    .sort((a, b) => new Date(b.createdAt).getTime() -
                    new Date(a.createdAt).getTime())
                    .map((answer) => answer.value),
            };
        })
            // ==========================================
            // SACAR PREGUNTAS SIN RESPUESTAS
            // ==========================================
            .filter((question) => question &&
            (question.isRepeatable
                ? question.responses?.length > 0
                : question.answers && question.answers.length > 0));
        // ==========================================
        // SUBMISSIONS PARA EXCEL
        // ==========================================
        const formattedSubmissions = (data.submissions ?? []).map((submission) => {
            return {
                ...submission,
                answers: (submission.answers ?? [])
                    .sort((a, b) => new Date(a.createdAt).getTime() -
                    new Date(b.createdAt).getTime())
                    .map((answer) => {
                    // =====================================
                    // CHECKBOX / MULTISELECT
                    // =====================================
                    if (answer.question?.type === "CHECKBOX" ||
                        answer.question?.type === "MULTISELECT") {
                        const values = (answer.options ?? [])
                            .map((answerOption) => {
                            const option = answer.question?.options?.find((opt) => opt.id === answerOption.questionOptionId);
                            if (!option) {
                                return null;
                            }
                            if (option.isOther) {
                                const otherText = typeof answerOption.value === "string"
                                    ? answerOption.value.trim()
                                    : "";
                                if (otherText) {
                                    return `Otro: ${otherText}`;
                                }
                                return "Otro";
                            }
                            return option.label;
                        })
                            .filter(Boolean);
                        return {
                            ...answer,
                            value: values.join(", "),
                        };
                    }
                    // =====================================
                    // COMPOSITE
                    // =====================================
                    if (answer.question?.type === "COMPOSITE") {
                        // Preserve serialized field values: repeatable composites encode
                        // each row in JSON arrays, which the Excel exporter expands.
                        return answer;
                    }
                    // =====================================
                    // MATRIX
                    // =====================================
                    if (answer.question?.type === "MATRIX") {
                        const matrixAnswers = (answer.matrixAnswers ?? []).map((ma) => {
                            const opt = answer.question?.options?.find((o) => o.id === ma.value ||
                                o.value === ma.value ||
                                o.label?.toLowerCase() ===
                                    String(ma.value ?? "").toLowerCase());
                            return {
                                ...ma,
                                value: opt ? opt.label : ma.value,
                            };
                        });
                        return {
                            ...answer,
                            matrixAnswers,
                        };
                    }
                    // =====================================
                    // RADIO / SELECT / NPS
                    // =====================================
                    const option = answer.question?.options?.find((opt) => opt.id === answer.value ||
                        opt.value === answer.value ||
                        opt.label === answer.value);
                    // =====================================
                    // RADIO / SELECT "OTRO"
                    // =====================================
                    if (option?.isOther) {
                        const otherOption = (answer.options ?? []).find((answerOption) => answerOption.questionOptionId === option.id);
                        const otherText = typeof otherOption?.value === "string"
                            ? otherOption.value.trim()
                            : "";
                        return {
                            ...answer,
                            value: otherText ? `Otro: ${otherText}` : "Otro",
                        };
                    }
                    return {
                        ...answer,
                        value: option ? option.label : answer.value,
                    };
                }),
            };
        });
        // ==========================================
        // RESPUESTAS POR DÍA
        // ==========================================
        const responsesPerDay = (data.responsesPerDay ?? []).map((item) => {
            const date = new Date(item.date);
            return {
                date: `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`,
                count: Number(item.count),
            };
        });
        // ==========================================
        // UBICACIONES
        // ==========================================
        const locations = (data.locationSubmissions ?? data.submissions ?? [])
            .filter((submission) => submission.latitude !== null &&
            submission.longitude !== null &&
            submission.latitude !== undefined &&
            submission.longitude !== undefined)
            .map((submission) => ({
            id: submission.id,
            formNumber: submission.formNumber,
            surveyTitle: data.survey?.title ?? "",
            surveyId: submission.surveyId,
            assignmentId: submission.assignmentId,
            interviewerId: submission.interviewerId,
            status: submission.status,
            latitude: submission.latitude,
            longitude: submission.longitude,
            completedAt: submission.completedAt,
            startedAt: submission.startedAt,
            interviewer: submission.interviewer
                ? {
                    id: submission.interviewer.id,
                    firstName: submission.interviewer.firstName,
                    lastName: submission.interviewer.lastName,
                }
                : null,
        }));
        // ==========================================
        // RESULTADO FINAL
        // ==========================================
        return {
            survey: data.survey,
            stats: {
                totalResponses: data.total,
                completed: data.completed,
                inProgress: data.inProgress,
                averageTime,
                lastResponse: data.lastResponse?.completedAt
                    ? new Date(data.lastResponse.completedAt).toLocaleDateString("es-AR")
                    : "-",
                today: 0,
            },
            locations,
            responsesPerDay,
            questionSummaries,
            questionDefinitions: (data.questions ?? []).map((question) => ({
                id: question.id,
                title: question.title,
                type: question.type,
                order: question.order,
                sectionTitle: question.section?.title ?? "",
                sectionId: question.sectionId ?? question.section?.id ?? "",
                sectionOrder: question.section?.order ?? 0,
                required: question.required,
                isRepeatable: question.isRepeatable,
                showWhenQuestionId: question.showWhenQuestionId ?? null,
                showWhenValue: question.showWhenValue ?? null,
                options: (question.options ?? []).map((option) => ({
                    id: option.id,
                    label: option.label,
                    value: option.value,
                    isOther: option.isOther,
                    order: option.order,
                })),
                matrixRows: (question.matrixRows ?? []).map((matrixRow) => ({
                    id: matrixRow.id,
                    label: matrixRow.label,
                    value: matrixRow.value,
                    order: matrixRow.order,
                })),
                compositeFields: (question.compositeFields ?? []).map((field) => ({
                    id: field.id,
                    label: field.label,
                    type: field.type,
                    order: field.order,
                    options: (field.options ?? []).map((option) => ({
                        id: option.id,
                        label: option.label,
                        value: option.value,
                        isOther: option.isOther,
                        order: option.order,
                    })),
                })),
            })),
            submissions: formattedSubmissions,
        };
    }
}
exports.ReportsBuilder = ReportsBuilder;

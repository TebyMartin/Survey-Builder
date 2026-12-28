"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuestionRepository = void 0;
const client_1 = require("@prisma/client");
const AppError_1 = require("../../error/AppError");
const prisma = new client_1.PrismaClient();
class QuestionRepository {
    async create(data) {
        const lastQuestion = await prisma.question.findFirst({
            where: {
                sectionId: data.sectionId,
            },
            orderBy: {
                order: "desc",
            },
        });
        const nextOrder = lastQuestion ? lastQuestion.order + 1 : 0;
        return prisma.question.create({
            data: {
                ...data,
                order: nextOrder,
            },
        });
    }
    async update(id, data) {
        const { compositeFields, ...questionData } = data;
        return prisma.$transaction(async (tx) => {
            const currentQuestion = await tx.question.findUnique({
                where: { id },
                select: {
                    id: true,
                    showWhenQuestionId: true,
                    showWhenValue: true,
                    section: {
                        select: {
                            id: true,
                            surveyId: true,
                        },
                    },
                },
            });
            if (!currentQuestion) {
                throw new AppError_1.AppError("Pregunta no encontrada", 404);
            }
            const hasQuestionId = Object.prototype.hasOwnProperty.call(questionData, "showWhenQuestionId");
            const hasConditionValue = Object.prototype.hasOwnProperty.call(questionData, "showWhenValue");
            const nextQuestionId = hasQuestionId
                ? questionData.showWhenQuestionId
                : currentQuestion.showWhenQuestionId;
            const controllingQuestionChanged = hasQuestionId &&
                nextQuestionId !== currentQuestion.showWhenQuestionId;
            const requestedConditionValue = hasConditionValue
                ? questionData.showWhenValue
                : controllingQuestionChanged
                    ? null
                    : currentQuestion.showWhenValue;
            const nextConditionValue = requestedConditionValue === "" ? null : requestedConditionValue;
            if (nextQuestionId) {
                const controllingQuestion = await tx.question.findFirst({
                    where: {
                        id: nextQuestionId,
                        sectionId: currentQuestion.section.id,
                    },
                    select: {
                        id: true,
                        type: true,
                        options: {
                            select: {
                                id: true,
                                value: true,
                                label: true,
                            },
                        },
                        matrixRows: {
                            select: {
                                id: true,
                                value: true,
                                label: true,
                            },
                        },
                        compositeFields: {
                            select: {
                                options: {
                                    select: {
                                        id: true,
                                        value: true,
                                        label: true,
                                    },
                                },
                            },
                        },
                    },
                });
                if (!controllingQuestion || controllingQuestion.id === id) {
                    throw new AppError_1.AppError("La pregunta de origen no existe o no puede ser esta misma pregunta.", 400);
                }
                if (nextConditionValue != null) {
                    const selectableValues = [
                        ...controllingQuestion.options,
                        ...controllingQuestion.matrixRows,
                        ...controllingQuestion.compositeFields.flatMap((field) => field.options),
                    ].flatMap((option) => [option.id, option.value, option.label].filter((value) => value != null));
                    const requiresOptionValue = controllingQuestion.type === "NPS" ||
                        controllingQuestion.options.length > 0 ||
                        controllingQuestion.matrixRows.length > 0 ||
                        controllingQuestion.compositeFields.some((field) => field.options.length > 0);
                    const isValidValue = controllingQuestion.type === "NPS"
                        ? /^(?:[0-9]|10)$/.test(nextConditionValue)
                        : !requiresOptionValue ||
                            selectableValues.includes(nextConditionValue);
                    if (!isValidValue) {
                        throw new AppError_1.AppError("El valor condicional no pertenece a las opciones de la pregunta de origen.", 400);
                    }
                }
                const surveyQuestions = await tx.question.findMany({
                    where: {
                        sectionId: currentQuestion.section.id,
                    },
                    select: {
                        id: true,
                        showWhenQuestionId: true,
                    },
                });
                const conditionsByQuestionId = new Map(surveyQuestions.map((question) => [
                    question.id,
                    question.showWhenQuestionId,
                ]));
                conditionsByQuestionId.set(id, nextQuestionId);
                const visited = new Set();
                let parentId = nextQuestionId;
                while (parentId) {
                    if (parentId === id || visited.has(parentId)) {
                        throw new AppError_1.AppError("La condición generaría una referencia circular.", 400);
                    }
                    visited.add(parentId);
                    parentId = conditionsByQuestionId.get(parentId) ?? null;
                }
            }
            else if (nextConditionValue != null) {
                throw new AppError_1.AppError("El valor condicional requiere una pregunta de origen válida.", 400);
            }
            const normalizedQuestionData = {
                ...questionData,
                ...(!nextQuestionId || nextConditionValue === ""
                    ? { showWhenValue: null }
                    : {}),
                ...(controllingQuestionChanged && !hasConditionValue
                    ? { showWhenValue: null }
                    : {}),
            };
            const question = await tx.question.update({
                where: {
                    id,
                },
                data: normalizedQuestionData,
            });
            if (compositeFields !== undefined) {
                // Eliminamos los campos que ya no vienen
                await tx.compositeField.deleteMany({
                    where: {
                        questionId: id,
                        id: {
                            notIn: compositeFields
                                .filter((field) => field.id)
                                .map((field) => field.id),
                        },
                    },
                });
                for (const field of compositeFields) {
                    let savedField;
                    if (field.id) {
                        savedField = await tx.compositeField.update({
                            where: {
                                id: field.id,
                            },
                            data: {
                                label: field.label,
                                type: field.type,
                                placeholder: field.placeholder,
                                helpText: field.helpText,
                                required: field.required ?? false,
                                minLength: field.minLength,
                                maxLength: field.maxLength,
                                minValue: field.minValue,
                                maxValue: field.maxValue,
                                defaultValue: field.defaultValue,
                                order: field.order,
                            },
                        });
                    }
                    else {
                        savedField = await tx.compositeField.create({
                            data: {
                                questionId: id,
                                label: field.label,
                                type: field.type,
                                placeholder: field.placeholder,
                                helpText: field.helpText,
                                required: field.required ?? false,
                                minLength: field.minLength,
                                maxLength: field.maxLength,
                                minValue: field.minValue,
                                maxValue: field.maxValue,
                                defaultValue: field.defaultValue,
                                order: field.order,
                            },
                        });
                    }
                    if (field.options !== undefined) {
                        const currentOptions = await tx.compositeFieldOption.findMany({
                            where: {
                                fieldId: savedField.id,
                            },
                            orderBy: {
                                order: "asc",
                            },
                        });
                        const retainedOptionIds = new Set(field.options
                            .map((option) => option.id)
                            .filter((optionId) => Boolean(optionId)));
                        const removedOptionIds = currentOptions
                            .filter((option) => !retainedOptionIds.has(option.id))
                            .map((option) => option.id);
                        if (removedOptionIds.length > 0) {
                            await tx.compositeFieldOption.deleteMany({
                                where: {
                                    id: {
                                        in: removedOptionIds,
                                    },
                                    fieldId: savedField.id,
                                },
                            });
                        }
                        for (const option of field.options) {
                            if (option.id) {
                                const existingOption = currentOptions.find((current) => current.id === option.id);
                                if (!existingOption) {
                                    throw new AppError_1.AppError("Una opción compuesta no pertenece al campo que se está editando.", 400);
                                }
                                await tx.compositeFieldOption.update({
                                    where: { id: option.id },
                                    data: {
                                        label: option.label,
                                        value: option.value,
                                        isOther: option.isOther ?? false,
                                        isActive: option.isActive ?? true,
                                        order: option.order,
                                    },
                                });
                            }
                            else {
                                await tx.compositeFieldOption.create({
                                    data: {
                                        fieldId: savedField.id,
                                        label: option.label,
                                        value: option.value,
                                        isOther: option.isOther ?? false,
                                        isActive: option.isActive ?? true,
                                        order: option.order,
                                    },
                                });
                            }
                        }
                    }
                }
            }
            return tx.question.findUnique({
                where: {
                    id,
                },
                include: {
                    options: true,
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
            });
        });
    }
    async delete(id) {
        return prisma.$transaction(async (tx) => {
            await tx.question.updateMany({
                where: {
                    showWhenQuestionId: id,
                },
                data: {
                    showWhenQuestionId: null,
                    showWhenValue: null,
                },
            });
            return tx.question.delete({
                where: {
                    id,
                },
            });
        });
    }
    async reorder(questions) {
        if (questions.length === 0) {
            return;
        }
        const ids = questions.map((question) => question.id);
        const orders = questions.map((question) => question.order);
        if (new Set(ids).size !== ids.length ||
            new Set(orders).size !== orders.length ||
            orders.some((order) => !Number.isInteger(order) || order < 0) ||
            Math.max(...orders) !== orders.length - 1) {
            throw new Error("El orden de las preguntas no es válido.");
        }
        return prisma.$transaction(async (transaction) => {
            const currentQuestions = await transaction.question.findMany({
                where: { id: { in: ids } },
                select: { id: true, sectionId: true, order: true },
            });
            if (currentQuestions.length !== questions.length) {
                throw new Error("No se encontraron todas las preguntas a reordenar.");
            }
            const sectionId = currentQuestions[0].sectionId;
            const sectionQuestions = await transaction.question.findMany({
                where: { sectionId },
                select: { id: true, order: true },
            });
            if (sectionQuestions.length !== questions.length ||
                sectionQuestions.some((question) => !ids.includes(question.id))) {
                throw new Error("El orden debe incluir todas las preguntas de una misma sección.");
            }
            const temporaryOrder = Math.max(...sectionQuestions.map((question) => question.order), -1);
            for (const [index, question] of questions.entries()) {
                await transaction.question.update({
                    where: { id: question.id },
                    data: { order: temporaryOrder + index + 1 },
                });
            }
            for (const question of questions) {
                await transaction.question.update({
                    where: { id: question.id },
                    data: { order: question.order },
                });
            }
        });
    }
    async findById(id) {
        return prisma.question.findUnique({
            where: {
                id,
            },
            include: {
                options: true,
                matrixRows: true,
                compositeFields: {
                    include: {
                        options: true,
                    },
                },
                section: {
                    select: {
                        surveyId: true,
                    },
                },
            },
        });
    }
    async duplicate(id) {
        return prisma.$transaction(async (tx) => {
            const question = await tx.question.findUnique({
                where: { id },
                include: {
                    options: true,
                    matrixRows: true,
                    compositeFields: {
                        include: {
                            options: true,
                        },
                    },
                    section: {
                        select: {
                            surveyId: true,
                        },
                    },
                },
            });
            if (!question) {
                throw new AppError_1.AppError("Pregunta no encontrada", 404);
            }
            const controllingQuestion = question.showWhenQuestionId &&
                question.showWhenQuestionId !== question.id
                ? await tx.question.findFirst({
                    where: {
                        id: question.showWhenQuestionId,
                        sectionId: question.sectionId,
                    },
                    select: {
                        id: true,
                    },
                })
                : null;
            await tx.question.updateMany({
                where: {
                    sectionId: question.sectionId,
                    order: {
                        gt: question.order,
                    },
                },
                data: {
                    order: {
                        increment: 1,
                    },
                },
            });
            return tx.question.create({
                data: {
                    sectionId: question.sectionId,
                    title: `${question.title} (copia)`,
                    type: question.type,
                    placeholder: question.placeholder,
                    helpText: question.helpText,
                    required: question.required,
                    isRepeatable: question.isRepeatable,
                    description: question.description,
                    minLength: question.minLength,
                    maxLength: question.maxLength,
                    minValue: question.minValue,
                    maxValue: question.maxValue,
                    defaultValue: question.defaultValue,
                    showWhenQuestionId: controllingQuestion?.id ?? null,
                    showWhenValue: controllingQuestion
                        ? question.showWhenValue
                        : null,
                    order: question.order + 1,
                    options: {
                        create: question.options.map((option) => ({
                            label: option.label,
                            value: option.value,
                            isOther: option.isOther,
                            isActive: option.isActive,
                            order: option.order,
                        })),
                    },
                    matrixRows: {
                        create: question.matrixRows.map((row) => ({
                            label: row.label,
                            value: row.value,
                            order: row.order,
                        })),
                    },
                    compositeFields: {
                        create: question.compositeFields.map((field) => ({
                            label: field.label,
                            type: field.type,
                            placeholder: field.placeholder,
                            helpText: field.helpText,
                            minLength: field.minLength,
                            maxLength: field.maxLength,
                            minValue: field.minValue,
                            maxValue: field.maxValue,
                            defaultValue: field.defaultValue,
                            required: field.required,
                            order: field.order,
                            options: {
                                create: field.options.map((option) => ({
                                    label: option.label,
                                    value: option.value,
                                    isOther: option.isOther,
                                    isActive: option.isActive,
                                    order: option.order,
                                })),
                            },
                        })),
                    },
                },
                include: {
                    options: true,
                    matrixRows: true,
                    compositeFields: {
                        include: {
                            options: true,
                        },
                    },
                },
            });
        });
    }
    async increaseOrderAfter(sectionId, order) {
        return prisma.question.updateMany({
            where: {
                sectionId,
                order: {
                    gt: order,
                },
            },
            data: {
                order: {
                    increment: 1,
                },
            },
        });
    }
}
exports.QuestionRepository = QuestionRepository;

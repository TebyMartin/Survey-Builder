"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SectionRepository = void 0;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
class SectionRepository {
    async create(data) {
        const lastSection = await prisma.section.findFirst({
            where: {
                surveyId: data.surveyId,
            },
            orderBy: {
                order: "desc",
            },
        });
        const nextOrder = lastSection ? lastSection.order + 1 : 0;
        return prisma.section.create({
            data: {
                ...data,
                order: nextOrder,
            },
        });
    }
    async update(id, data) {
        return prisma.section.update({
            where: {
                id,
            },
            data,
        });
    }
    async delete(id) {
        return prisma.$transaction(async (tx) => {
            const questions = await tx.question.findMany({
                where: {
                    sectionId: id,
                },
                select: {
                    id: true,
                },
            });
            if (questions.length > 0) {
                await tx.question.updateMany({
                    where: {
                        showWhenQuestionId: {
                            in: questions.map((question) => question.id),
                        },
                    },
                    data: {
                        showWhenQuestionId: null,
                        showWhenValue: null,
                    },
                });
            }
            return tx.section.delete({
                where: {
                    id,
                },
            });
        });
    }
    async findById(id) {
        return prisma.section.findUnique({
            where: {
                id,
            },
            include: {
                questions: {
                    include: {
                        options: {
                            orderBy: {
                                order: "asc",
                            },
                        },
                    },
                    orderBy: {
                        order: "asc",
                    },
                },
            },
        });
    }
    async duplicate(id) {
        const section = await this.findById(id);
        if (!section) {
            throw new Error("Sección no encontrada");
        }
        return prisma.section.create({
            data: {
                surveyId: section.surveyId,
                title: `${section.title} (copia)`,
                description: section.description,
                order: section.order + 1,
                questions: {
                    create: section.questions.map((question) => ({
                        title: question.title,
                        type: question.type,
                        required: question.required,
                        placeholder: question.placeholder,
                        helpText: question.helpText,
                        order: question.order,
                        options: {
                            create: question.options.map((option) => ({
                                label: option.label,
                                value: option.value,
                                order: option.order,
                            })),
                        },
                    })),
                },
            },
            include: {
                questions: {
                    include: {
                        options: true,
                    },
                },
            },
        });
    }
    async reorder(sections) {
        return prisma.$transaction(sections.map((section) => prisma.section.update({
            where: {
                id: section.id,
            },
            data: {
                order: section.order,
            },
        })));
    }
}
exports.SectionRepository = SectionRepository;

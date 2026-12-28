"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UsersRepository = void 0;
const client_1 = require("@prisma/client");
const AppError_1 = require("../../error/AppError");
const prisma = new client_1.PrismaClient();
class UsersRepository {
    findAll(organizationId) {
        return prisma.user.findMany({
            where: {
                organizationId,
                role: {
                    not: "ADMIN",
                },
            },
            orderBy: {
                createdAt: "desc",
            },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                role: true,
                isActive: true,
                lastLoginAt: true,
                createdAt: true,
            },
        });
    }
    findById(id, organizationId) {
        return prisma.user.findFirst({
            where: {
                id,
                organizationId,
            },
        });
    }
    findByEmail(email) {
        return prisma.user.findUnique({
            where: {
                email,
            },
        });
    }
    create(data, organizationId) {
        return prisma.user.create({
            data: {
                ...data,
                organizationId,
            },
        });
    }
    async update(id, data, organizationId) {
        await prisma.user.updateMany({
            where: {
                id,
                organizationId,
            },
            data,
        });
        return this.findById(id, organizationId);
    }
    desactivate(id, organizationId) {
        return prisma.user.updateMany({
            where: {
                id,
                organizationId,
            },
            data: {
                isActive: false,
            },
        });
    }
    activate(id, organizationId) {
        return prisma.user.updateMany({
            where: {
                id,
                organizationId,
            },
            data: {
                isActive: true,
            },
        });
    }
    async delete(id, organizationId) {
        const relatedDataMessage = "No se puede eliminar este usuario porque tiene asignaciones, encuestas creadas o revisiones asociadas. Desactívalo para conservar el historial.";
        try {
            return await prisma.$transaction(async (transaction) => {
                const user = await transaction.user.findFirst({
                    where: {
                        id,
                        organizationId,
                    },
                    select: {
                        _count: {
                            select: {
                                assignments: true,
                                createdSurveys: true,
                                submissionReviews: true,
                            },
                        },
                    },
                });
                if (user &&
                    (user._count.assignments > 0 ||
                        user._count.createdSurveys > 0 ||
                        user._count.submissionReviews > 0)) {
                    throw new AppError_1.AppError(relatedDataMessage, 409);
                }
                return transaction.user.deleteMany({
                    where: {
                        id,
                        organizationId,
                    },
                });
            });
        }
        catch (error) {
            if (error instanceof client_1.Prisma.PrismaClientKnownRequestError &&
                error.code === "P2003") {
                throw new AppError_1.AppError(relatedDataMessage, 409);
            }
            throw error;
        }
    }
}
exports.UsersRepository = UsersRepository;

import { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "../../error/AppError";

const prisma = new PrismaClient();

export class UsersRepository {
  findAll(organizationId: string) {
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

  findById(id: string, organizationId: string) {
    return prisma.user.findFirst({
      where: {
        id,
        organizationId,
      },
    });
  }

  findByEmail(email: string) {
    return prisma.user.findUnique({
      where: {
        email,
      },
    });
  }

  create(data: any, organizationId: string) {
    return prisma.user.create({
      data: {
        ...data,
        organizationId,
      },
    });
  }

  async update(id: string, data: any, organizationId: string) {
    await prisma.user.updateMany({
      where: {
        id,
        organizationId,
      },
      data,
    });
    return this.findById(id, organizationId);
  }

  desactivate(id: string, organizationId: string) {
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

  activate(id: string, organizationId: string) {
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

  async delete(id: string, organizationId: string) {
    const relatedDataMessage =
      "No se puede eliminar este usuario porque tiene asignaciones, encuestas creadas o revisiones asociadas. Desactívalo para conservar el historial.";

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

        if (
          user &&
          (user._count.assignments > 0 ||
            user._count.createdSurveys > 0 ||
            user._count.submissionReviews > 0)
        ) {
          throw new AppError(relatedDataMessage, 409);
        }

        return transaction.user.deleteMany({
          where: {
            id,
            organizationId,
          },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2003"
      ) {
        throw new AppError(relatedDataMessage, 409);
      }

      throw error;
    }
  }
}

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsRepository = void 0;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
class ReportsRepository {
    async getDashboard(surveyId, organizationId) {
        const survey = await prisma.survey.findFirst({
            where: {
                id: surveyId,
                organizationId,
                deletedAt: null,
            },
            select: {
                id: true,
                title: true,
            },
        });
        if (!survey) {
            throw new Error("La encuesta no existe o no pertenece a esta organización.");
        }
        const total = await prisma.submission.count({
            where: {
                surveyId,
            },
        });
        const completed = await prisma.submission.count({
            where: {
                surveyId,
                status: client_1.SubmissionStatus.COMPLETED,
            },
        });
        const inProgress = await prisma.submission.count({
            where: {
                surveyId,
                status: client_1.SubmissionStatus.IN_PROGRESS,
            },
        });
        const completedSubmissions = await prisma.submission.findMany({
            where: {
                surveyId,
                status: client_1.SubmissionStatus.COMPLETED,
            },
            include: {
                answers: {
                    include: {
                        question: {
                            include: {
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
            orderBy: {
                completedAt: "asc",
            },
        });
        const submissions = await prisma.submission.findMany({
            where: {
                surveyId,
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
                completedAt: true,
                startedAt: true,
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
                        compositeAnswers: {
                            include: {
                                field: true,
                            },
                        },
                        matrixAnswers: {
                            include: {
                                row: true,
                            },
                        },
                    },
                },
            },
        });
        const locationSubmissions = await prisma.submission.findMany({
            where: { surveyId },
            select: {
                id: true,
                formNumber: true,
                surveyId: true,
                assignmentId: true,
                interviewerId: true,
                status: true,
                latitude: true,
                longitude: true,
                completedAt: true,
                startedAt: true,
                interviewer: {
                    select: { id: true, firstName: true, lastName: true },
                },
            },
            orderBy: [{ startedAt: "desc" }, { formNumber: "desc" }],
        });
        const responsesPerDay = await prisma.$queryRaw `
  SELECT
    DATE(
      "completedAt"
      AT TIME ZONE 'America/Argentina/Buenos_Aires'
    ) AS date,
    COUNT(*) AS count
  FROM submissions
  WHERE "surveyId" = ${surveyId}
    AND status = 'COMPLETED'
  GROUP BY DATE(
    "completedAt"
    AT TIME ZONE 'America/Argentina/Buenos_Aires'
  )
  ORDER BY DATE(
    "completedAt"
    AT TIME ZONE 'America/Argentina/Buenos_Aires'
  );
`;
        const questions = await prisma.question.findMany({
            where: {
                section: {
                    surveyId,
                },
            },
            include: {
                section: true,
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
                answers: {
                    orderBy: {
                        createdAt: "asc",
                    },
                    include: {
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
                        submission: {
                            select: {
                                formNumber: true,
                                status: true,
                            },
                        },
                    },
                },
            },
        });
        questions.sort((a, b) => {
            if (a.section.order !== b.section.order) {
                return a.section.order - b.section.order;
            }
            return a.order - b.order;
        });
        const lastResponse = await prisma.submission.findFirst({
            where: {
                surveyId,
                status: client_1.SubmissionStatus.COMPLETED,
            },
            orderBy: {
                completedAt: "desc",
            },
            select: {
                completedAt: true,
            },
        });
        return {
            survey,
            total,
            completed,
            inProgress,
            completedSubmissions,
            locationSubmissions,
            responsesPerDay,
            questions,
            submissions,
            lastResponse,
        };
    }
    async getSubmissionExport(surveyId, organizationId) {
        const survey = await prisma.survey.findFirst({
            where: {
                id: surveyId,
                organizationId,
                deletedAt: null,
            },
            select: {
                id: true,
                title: true,
            },
        });
        if (!survey) {
            throw new Error("La encuesta no existe o no pertenece a esta organización.");
        }
        const submissions = await prisma.submission.findMany({
            where: {
                surveyId: survey.id,
            },
            select: {
                id: true,
                formNumber: true,
                interviewerId: true,
                surveyId: true,
                assignmentId: true,
                latitude: true,
                longitude: true,
                startedAt: true,
                completedAt: true,
                status: true,
                interviewer: {
                    select: { firstName: true, lastName: true },
                },
            },
            orderBy: {
                formNumber: "asc",
            },
        });
        return { survey, submissions };
    }
}
exports.ReportsRepository = ReportsRepository;

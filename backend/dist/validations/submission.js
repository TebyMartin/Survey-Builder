"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.syncOfflineSubmissionSchema = exports.saveAnswersSchema = exports.createSubmissionSchema = void 0;
const zod_1 = require("zod");
exports.createSubmissionSchema = zod_1.z.object({
    surveyId: zod_1.z.string().uuid("Survey inválida"),
    assignmentId: zod_1.z.string().uuid("Assignment inválido"),
    formNumber: zod_1.z
        .string()
        .trim()
        .min(1)
        .max(32)
        .regex(/^[A-Za-z0-9]+$/, "Usá solo letras y números")
        .refine((value) => !/^\d+$/.test(value) ||
        (Number(value) >= 1 && Number(value) <= 999999999), "El número debe estar entre 1 y 999999999"),
    latitude: zod_1.z.number().optional(),
    longitude: zod_1.z.number().optional(),
});
exports.saveAnswersSchema = zod_1.z.object({
    answers: zod_1.z.array(zod_1.z.object({
        questionId: zod_1.z.string().uuid(),
        value: zod_1.z.string().optional(),
        options: zod_1.z.array(zod_1.z.string().uuid()).optional(),
        matrix: zod_1.z
            .array(zod_1.z.object({
            rowId: zod_1.z.string().uuid(),
            value: zod_1.z.string().optional(),
        }))
            .optional(),
        composite: zod_1.z
            .array(zod_1.z.object({
            fieldId: zod_1.z.string().uuid(),
            value: zod_1.z.string().optional(),
        }))
            .optional(),
    })),
});
exports.syncOfflineSubmissionSchema = zod_1.z.object({
    id: zod_1.z.string().uuid(),
    surveyId: zod_1.z.string().uuid(),
    assignmentId: zod_1.z.string().uuid(),
    formNumber: zod_1.z
        .string()
        .trim()
        .min(1)
        .max(32)
        .regex(/^[A-Za-z0-9]+$/, "Usá solo letras y números")
        .refine((value) => !/^\d+$/.test(value) ||
        (Number(value) >= 1 && Number(value) <= 999999999), "El número debe estar entre 1 y 999999999"),
    startedAt: zod_1.z.string().datetime(),
    completedAt: zod_1.z.string().datetime(),
    latitude: zod_1.z.number().finite().nullable().optional(),
    longitude: zod_1.z.number().finite().nullable().optional(),
    answers: exports.saveAnswersSchema.shape.answers,
});

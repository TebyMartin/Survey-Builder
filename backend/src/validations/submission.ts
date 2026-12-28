import { z } from "zod";

export const createSubmissionSchema = z.object({
  surveyId: z.string().uuid("Survey inválida"),
  assignmentId: z.string().uuid("Assignment inválido"),
  formNumber: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9]+$/, "Usá solo letras y números")
    .refine(
      (value) =>
        !/^\d+$/.test(value) ||
        (Number(value) >= 1 && Number(value) <= 999999999),
      "El número debe estar entre 1 y 999999999",
    ),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

export const saveAnswersSchema = z.object({
  answers: z.array(
    z.object({
      questionId: z.string().uuid(),

      value: z.string().optional(),

      options: z.array(z.string().uuid()).optional(),

      matrix: z
        .array(
          z.object({
            rowId: z.string().uuid(),
            value: z.string().optional(),
          }),
        )
        .optional(),

      composite: z
        .array(
          z.object({
            fieldId: z.string().uuid(),
            value: z.string().optional(),
          }),
        )
        .optional(),
    }),
  ),
});

export const syncOfflineSubmissionSchema = z.object({
  id: z.string().uuid(),
  surveyId: z.string().uuid(),
  assignmentId: z.string().uuid(),
  formNumber: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9]+$/, "Usá solo letras y números")
    .refine(
      (value) =>
        !/^\d+$/.test(value) ||
        (Number(value) >= 1 && Number(value) <= 999999999),
      "El número debe estar entre 1 y 999999999",
    ),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime(),
  latitude: z.number().finite().nullable().optional(),
  longitude: z.number().finite().nullable().optional(),
  answers: saveAnswersSchema.shape.answers,
});

import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import type {
  ReportDashboard,
  ReportOption,
  ReportSubmission,
  ReportSubmissionAnswer,
  ReportSubmissionQuestion,
} from "../../types/report";
import { formatInterviewNumber } from "../formatInterviewNumber";

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function parseValues(value: string | null | undefined): string[] {
  if (!value) return [];
  const trimmed = String(value).trim();
  if (!trimmed) return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return parsed.map(asText).filter((item) => item.trim() !== "");
    }
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "options" in parsed &&
      Array.isArray(parsed.options)
    ) {
      return parsed.options.map(asText).filter((item) => item.trim() !== "");
    }
  } catch {
    return [trimmed];
  }
  return [trimmed];
}

/**
 * Parsea los valores de un campo de una tabla compuesta repetible preservando
 * todas las posiciones (incluso valores vacíos "") para que los índices de cada
 * fila se correspondan estrictamente entre todos los campos (NOMBRE, EDAD, RESPONDENTE, etc.).
 */
export function parseRepeatableRowValues(value: string | null | undefined): string[] {
  if (value === null || value === undefined) return [];
  const trimmed = String(value).trim();
  if (!trimmed) return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return parsed.map(asText);
    }
  } catch {
    return [trimmed];
  }
  return [trimmed];
}

function resolveOptionLabel(value: string, options: ReportOption[] = []): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const normalized = trimmed.toLocaleLowerCase("es");
  const match = options.find(
    (option) =>
      option.id === value ||
      option.value === value ||
      option.label.trim().toLocaleLowerCase("es") === normalized,
  );
  return match?.label ?? trimmed;
}

function resolveSingleAnswerValue(
  value: string,
  options: ReportOption[] = [],
  type?: string,
): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const parsed = parseValues(trimmed);
  if (parsed.length > 1 && ["CHECKBOX", "MULTISELECT"].includes(type ?? "")) {
    return parsed
      .map((item) => resolveOptionLabel(item, options))
      .filter(Boolean)
      .join(", ");
  }
  return resolveOptionLabel(trimmed, options) || trimmed;
}

function numberCellValue(value: string): string | number {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const numericValue = Number(trimmed);
  return Number.isFinite(numericValue) ? numericValue : trimmed;
}

function statusLabel(status: string): string {
  switch (status) {
    case "COMPLETED":
      return "Completada";
    case "IN_PROGRESS":
      return "Incompleta";
    case "ABANDONED":
      return "Abandonada";
    default:
      return status;
  }
}

export function isRespondentMarked(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  const s = String(val).trim().toLowerCase();
  return (
    s === "sí" ||
    s === "si" ||
    s === "x" ||
    s === "1" ||
    s === "true" ||
    s === "s" ||
    s === "yes" ||
    s === "respondente" ||
    s === "principal"
  );
}

/**
 * Recopila y consolida todas las definiciones de preguntas de la encuesta.
 * Combina `data.questionDefinitions`, `data.questionSummaries` y `submission.answers`,
 * garantizando que ninguna pregunta se pierda y ordenándolas por sección y orden.
 */
export function getConsolidatedQuestions(
  data: ReportDashboard,
): ReportSubmissionQuestion[] {
  const map = new Map<string, ReportSubmissionQuestion>();

  for (const q of data.questionDefinitions ?? []) {
    if (q && q.id) {
      map.set(q.id, {
        ...q,
        options: q.options ? [...q.options] : [],
        matrixRows: q.matrixRows ? [...q.matrixRows] : [],
        compositeFields: q.compositeFields ? [...q.compositeFields] : [],
      });
    }
  }

  for (const qs of data.questionSummaries ?? []) {
    if (!qs || !qs.id) continue;
    const existing = map.get(qs.id);
    const qsAny = qs as any;
    if (!existing) {
      map.set(qs.id, {
        id: qs.id,
        title: qs.title,
        type: qs.type,
        options: qsAny.options ? [...qsAny.options] : [],
        matrixRows: qsAny.matrixRows
          ? [...qsAny.matrixRows]
          : qs.type === "MATRIX" && Array.isArray(qsAny.answers)
          ? qsAny.answers.map((a: any) => ({
              id: a.id,
              label: a.label ?? a.id,
            }))
          : [],
        compositeFields: qsAny.compositeFields
          ? [...qsAny.compositeFields]
          : qsAny.repeatableFields
          ? [...qsAny.repeatableFields]
          : [],
      });
    } else {
      if (
        (!existing.matrixRows || existing.matrixRows.length === 0) &&
        qsAny.matrixRows?.length
      ) {
        existing.matrixRows = [...qsAny.matrixRows];
      }
      if (!existing.compositeFields || existing.compositeFields.length === 0) {
        if (qsAny.compositeFields?.length) {
          existing.compositeFields = [...qsAny.compositeFields];
        } else if (qsAny.repeatableFields?.length) {
          existing.compositeFields = [...qsAny.repeatableFields];
        }
      }
      if (
        (!existing.options || existing.options.length === 0) &&
        qsAny.options?.length
      ) {
        existing.options = [...qsAny.options];
      }
    }
  }

  for (const sub of data.submissions ?? []) {
    for (const ans of sub.answers ?? []) {
      const q = ans.question;
      if (!q || !q.id) continue;
      const existing = map.get(q.id);
      if (!existing) {
        map.set(q.id, {
          ...q,
          options: q.options ? [...q.options] : [],
          matrixRows: q.matrixRows ? [...q.matrixRows] : [],
          compositeFields: q.compositeFields ? [...q.compositeFields] : [],
        });
      } else {
        if (!existing.sectionTitle && q.sectionTitle) {
          existing.sectionTitle = q.sectionTitle;
        }
        if (existing.order === undefined && q.order !== undefined) {
          existing.order = q.order;
        }
        if (existing.sectionOrder === undefined && q.sectionOrder !== undefined) {
          existing.sectionOrder = q.sectionOrder;
        }
        if (!existing.showWhenQuestionId && q.showWhenQuestionId) {
          existing.showWhenQuestionId = q.showWhenQuestionId;
          existing.showWhenValue = q.showWhenValue;
        }
        if (
          (!existing.matrixRows || existing.matrixRows.length === 0) &&
          q.matrixRows?.length
        ) {
          existing.matrixRows = [...q.matrixRows];
        }
        if (
          (!existing.compositeFields || existing.compositeFields.length === 0) &&
          q.compositeFields?.length
        ) {
          existing.compositeFields = [...q.compositeFields];
        }
        if (
          (!existing.options || existing.options.length === 0) &&
          q.options?.length
        ) {
          existing.options = [...q.options];
        }
      }

      if (existing && existing.type === "MATRIX" && ans.matrixAnswers?.length) {
        const rows = existing.matrixRows ?? [];
        for (const ma of ans.matrixAnswers) {
          if (ma.rowId && !rows.some((r) => r.id === ma.rowId)) {
            rows.push({
              id: ma.rowId,
              label: ma.row?.label ?? ma.rowId,
            });
          }
        }
        existing.matrixRows = rows;
      }
    }
  }

  return [...map.values()].sort((a, b) => {
    const secA = a.sectionOrder ?? 0;
    const secB = b.sectionOrder ?? 0;
    if (secA !== secB) return secA - secB;
    return (a.order ?? 0) - (b.order ?? 0);
  });
}

/**
 * Evalúa recursivamente si una pregunta debía mostrarse a un encuestado dado,
 * basándose en su lógica condicional (showWhenQuestionId y showWhenValue).
 */
export function isQuestionVisibleForSubmission(
  question: ReportSubmissionQuestion,
  answersMap: Map<string, ReportSubmissionAnswer>,
  questionsMap: Map<string, ReportSubmissionQuestion>,
  visited = new Set<string>(),
): boolean {
  if (!question.showWhenQuestionId) {
    return true;
  }

  if (visited.has(question.id)) {
    return true;
  }
  visited.add(question.id);

  const parentQuestion = questionsMap.get(question.showWhenQuestionId);
  if (
    parentQuestion &&
    !isQuestionVisibleForSubmission(parentQuestion, answersMap, questionsMap, visited)
  ) {
    return false;
  }

  const parentAnswer = answersMap.get(question.showWhenQuestionId);
  if (!parentAnswer) {
    return false;
  }

  const expected = String(question.showWhenValue ?? "").trim();
  if (!expected) {
    return false;
  }
  const expectedLower = expected.toLowerCase();

  const directValue = asText(parentAnswer.value).trim();
  if (directValue) {
    if (directValue.toLowerCase() === expectedLower) return true;
    if (parentQuestion?.options) {
      const matchOpt = parentQuestion.options.find(
        (o) =>
          o.id === directValue ||
          o.value === directValue ||
          o.label.trim().toLowerCase() === directValue.toLowerCase(),
      );
      if (
        matchOpt &&
        (matchOpt.id.toLowerCase() === expectedLower ||
          (matchOpt.value && matchOpt.value.toLowerCase() === expectedLower) ||
          matchOpt.label.trim().toLowerCase() === expectedLower)
      ) {
        return true;
      }
    }
    const parsedList = parseValues(directValue);
    if (parsedList.some((p) => p.trim().toLowerCase() === expectedLower)) {
      return true;
    }
  }

  if (parentAnswer.options && parentAnswer.options.length > 0) {
    for (const opt of parentAnswer.options) {
      if (opt.questionOptionId?.toLowerCase() === expectedLower) return true;
      if (opt.value && opt.value.trim().toLowerCase() === expectedLower) return true;
      if (opt.questionOption) {
        if (opt.questionOption.id?.toLowerCase() === expectedLower) return true;
        if (
          opt.questionOption.value &&
          opt.questionOption.value.toLowerCase() === expectedLower
        ) {
          return true;
        }
        if (opt.questionOption.label?.trim().toLowerCase() === expectedLower) {
          return true;
        }
      }
      if (parentQuestion?.options) {
        const matchOpt = parentQuestion.options.find(
          (o) => o.id === opt.questionOptionId,
        );
        if (
          matchOpt &&
          (matchOpt.id.toLowerCase() === expectedLower ||
            (matchOpt.value && matchOpt.value.toLowerCase() === expectedLower) ||
            matchOpt.label.trim().toLowerCase() === expectedLower)
        ) {
          return true;
        }
      }
    }
  }

  if (parentAnswer.matrixAnswers?.length) {
    for (const matrixAnswer of parentAnswer.matrixAnswers) {
      const matrixValue = asText(matrixAnswer.value).trim();
      if (matrixValue.toLowerCase() === expectedLower) return true;

      const matchingOption = parentQuestion?.options?.find(
        (option) =>
          option.id === matrixValue ||
          option.value === matrixValue ||
          option.label.trim().toLowerCase() === matrixValue.toLowerCase(),
      );
      if (
        matchingOption &&
        [matchingOption.id, matchingOption.value, matchingOption.label]
          .filter((value): value is string => Boolean(value))
          .some((value) => value.trim().toLowerCase() === expectedLower)
      ) {
        return true;
      }
    }
  }

  if (parentAnswer.compositeAnswers && parentAnswer.compositeAnswers.length > 0) {
    for (const ca of parentAnswer.compositeAnswers) {
      const caVal = asText(ca.value).trim();
      if (caVal.toLowerCase() === expectedLower) return true;
      const parsedList = parseValues(caVal);
      if (parsedList.some((p) => p.trim().toLowerCase() === expectedLower)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Detecta la pregunta de composición del hogar (tabla repetible con datos de integrantes).
 */
function findHouseholdQuestion(
  questions: ReportSubmissionQuestion[],
): ReportSubmissionQuestion | undefined {
  return questions.find((q) => {
    if (q.type !== "COMPOSITE" || !q.isRepeatable) return false;
    const fields = q.compositeFields ?? [];
    return (
      fields.some((f) => /respondente/i.test(f.label)) ||
      (fields.some((f) => /nombre/i.test(f.label)) &&
        fields.some((f) => /edad/i.test(f.label))) ||
      /integrante|hogar|persona|miembro/i.test(q.title)
    );
  });
}

type ColumnDefinition = {
  key: string;
  header: string;
  width: number;
};

/**
 * Define las columnas de la tabla horizontal:
 * 1. NÚMERO DE ENTREVISTA | 2. INTEGRANTES | 3. NOMBRE | 4. SEXO | 5. EDAD | 6. NIVEL EDUCATIVO ACTUAL | 7. RESPONDENTE | [Preguntas del cuestionario...] | Estado | Fecha | Encuestador | Longitud | Latitud
 */
function buildHorizontalColumns(
  questions: ReportSubmissionQuestion[],
  householdQ: ReportSubmissionQuestion | undefined,
): ColumnDefinition[] {
  const columns: ColumnDefinition[] = [
    { key: "interviewNumber", header: "NÚMERO DE ENTREVISTA", width: 22 },
    { key: "col_integrantes", header: "INTEGRANTES", width: 22 },
    { key: "col_nombre", header: "NOMBRE", width: 28 },
    { key: "col_sexo", header: "SEXO", width: 16 },
    { key: "col_edad", header: "EDAD", width: 14 },
    { key: "col_nivel_educativo", header: "NIVEL EDUCATIVO ACTUAL", width: 26 },
    { key: "col_respondente", header: "RESPONDENTE", width: 18 },
  ];

  for (const question of questions) {
    // La pregunta del hogar ya está desglosada en las columnas INTEGRANTES, NOMBRE, SEXO, EDAD, RESPONDENTE
    if (householdQ && question.id === householdQ.id) {
      continue;
    }

    const questionTitle = question.title.trim() || `Pregunta ${question.id}`;

    if (question.type === "MATRIX") {
      for (const row of question.matrixRows ?? []) {
        columns.push({
          key: `${question.id}_matrix_${row.id}`,
          header: `${questionTitle} — ${row.label || row.id}`,
          width: 38,
        });
      }
      continue;
    }

    if (question.type === "COMPOSITE") {
      for (const field of question.compositeFields ?? []) {
        columns.push({
          key: `${question.id}_field_${field.id}`,
          header: `${questionTitle} — ${field.label || field.id}`,
          width: 32,
        });
      }
      if (!question.compositeFields?.length) {
        columns.push({
          key: question.id,
          header: questionTitle,
          width: 36,
        });
      }
      continue;
    }

    columns.push({
      key: question.id,
      header: questionTitle,
      width: 36,
    });
  }

  columns.push(
    { key: "status", header: "Estado", width: 16 },
    { key: "date", header: "Fecha", width: 18 },
    { key: "interviewer", header: "Encuestador", width: 26 },
    { key: "longitude", header: "Longitud", width: 16 },
    { key: "latitude", header: "Latitud", width: 16 },
  );

  return columns;
}

/**
 * Genera las respuestas formateadas para todas las preguntas del cuestionario
 * (excluyendo la tabla de integrantes del hogar) correspondientes a una entrevista.
 */
function resolveQuestionnaireAnswers(
  submission: ReportSubmission,
  questions: ReportSubmissionQuestion[],
  householdQ: ReportSubmissionQuestion | undefined,
  questionsMap: Map<string, ReportSubmissionQuestion>,
): Map<string, string | number> {
  const result = new Map<string, string | number>();
  const answerMap = new Map(
    (submission.answers ?? []).map((answer) => [answer.questionId, answer]),
  );

  for (const question of questions) {
    if (householdQ && question.id === householdQ.id) {
      continue;
    }

    const isVisible = isQuestionVisibleForSubmission(
      question,
      answerMap,
      questionsMap,
    );

    if (!isVisible) {
      if (question.type === "MATRIX") {
        for (const row of question.matrixRows ?? []) {
          result.set(`${question.id}_matrix_${row.id}`, "(No aplica)");
        }
      } else if (question.type === "COMPOSITE") {
        for (const field of question.compositeFields ?? []) {
          result.set(`${question.id}_field_${field.id}`, "(No aplica)");
        }
        if (!question.compositeFields?.length) {
          result.set(question.id, "(No aplica)");
        }
      } else {
        result.set(question.id, "(No aplica)");
      }
      continue;
    }

    const answer = answerMap.get(question.id);

    if (question.type === "MATRIX") {
      for (const matrixRow of question.matrixRows ?? []) {
        const matrixAnswer = (answer?.matrixAnswers ?? []).find(
          (item) => item.rowId === matrixRow.id,
        );
        const rawVal = asText(matrixAnswer?.value ?? "");
        const display = rawVal
          ? resolveSingleAnswerValue(rawVal, question.options, question.type)
          : "";
        result.set(`${question.id}_matrix_${matrixRow.id}`, display);
      }
      continue;
    }

    if (question.type === "COMPOSITE") {
      for (const field of question.compositeFields ?? []) {
        const ca = (answer?.compositeAnswers ?? []).find(
          (item) => item.fieldId === field.id,
        );
        const rawVal = asText(ca?.value ?? "");
        const rendered =
          field.type === "CHECKBOX" || field.type === "MULTISELECT"
            ? parseValues(rawVal)
                .map((item) => resolveOptionLabel(item, field.options ?? []))
                .filter(Boolean)
                .join(", ")
            : field.type === "NUMBER"
            ? numberCellValue(rawVal)
            : resolveSingleAnswerValue(rawVal, field.options ?? [], field.type);
        result.set(`${question.id}_field_${field.id}`, rendered);
      }
      if (!question.compositeFields?.length) {
        result.set(question.id, asText(answer?.value ?? ""));
      }
      continue;
    }

    if (answer?.options?.length) {
      const values = answer.options
        .map((option) => {
          const selected =
            option.questionOption ??
            question.options?.find(
              (candidate) => candidate.id === option.questionOptionId,
            );
          return selected?.isOther
            ? asText(option.value).trim() || "Otro"
            : selected?.label ?? asText(option.value);
        })
        .filter(Boolean);
      result.set(question.id, values.join(", "));
      continue;
    }

    const rawValue = asText(answer?.value ?? "");
    const value =
      question.type === "NUMBER"
        ? numberCellValue(rawValue)
        : question.options?.length
        ? resolveSingleAnswerValue(rawValue, question.options, question.type)
        : rawValue;
    result.set(question.id, value);
  }

  return result;
}

/**
 * Crea la tabla en la hoja de cálculo con encabezados únicos, estilos y congelamiento de paneles.
 */
function createTable(
  sheet: ExcelJS.Worksheet,
  name: string,
  headers: string[],
  rows: (string | number | Date | null)[][],
  widths: number[],
) {
  const tableHeaders: string[] = [];
  const usedHeaders = new Set<string>();
  for (const [index, header] of headers.entries()) {
    const baseHeader = (header.trim() || `Columna ${index + 1}`).slice(0, 255);
    let uniqueHeader = baseHeader;
    let suffix = 2;
    while (usedHeaders.has(uniqueHeader.toLocaleLowerCase("es"))) {
      const suffixText = ` (${suffix})`;
      uniqueHeader = `${baseHeader.slice(0, 255 - suffixText.length)}${suffixText}`;
      suffix++;
    }
    usedHeaders.add(uniqueHeader.toLocaleLowerCase("es"));
    tableHeaders.push(uniqueHeader);
  }

  sheet.addTable({
    name,
    ref: "A1",
    headerRow: true,
    style: { theme: "TableStyleMedium2", showRowStripes: true },
    columns: tableHeaders.map((header) => ({ name: header, filterButton: true })),
    rows,
  });

  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });

  sheet.views = [
    { state: "frozen", ySplit: 1, xSplit: 7, zoomScale: 95, showGridLines: false },
  ];
  sheet.getRow(1).height = 42;
  sheet.getRow(1).font = {
    name: "Calibri",
    size: 11,
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF17324D" },
  };
  sheet.getRow(1).alignment = {
    vertical: "middle",
    horizontal: "center",
    wrapText: true,
  };

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
      row.height = 26;
      row.font = {
        name: "Calibri",
        size: 10,
        color: { argb: "FF243746" },
      };
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.alignment = {
          vertical: "middle",
          horizontal: "left",
          indent: 1,
          wrapText: true,
        };
        cell.border = {
          right: { style: "hair", color: { argb: "FFD9E2E8" } },
          bottom: { style: "hair", color: { argb: "FFD9E2E8" } },
        };
      });
    }
  });
}

/**
 * Genera el Excel de reporte en formato horizontal estructurado por integrante:
 * - Una fila por cada integrante del hogar.
 * - Columnas INTEGRANTES (1, 2, 3...), NOMBRE, SEXO, EDAD y RESPONDENTE (marcado con 'X').
 * - Para el integrante marcado como RESPONDENTE, se vuelcan en esa misma fila las respuestas completas del cuestionario.
 * - Para los integrantes que no son respondentes, las columnas del cuestionario quedan vacías (evitando desplazamientos o mezcla de datos).
 */
export async function generateReadableReportExcel(data: ReportDashboard): Promise<{
  interviewCount: number;
  savedAnswerCount: number;
  responseRowCount: number;
  populatedResponseRowCount: number;
}> {
  if (!data.survey) {
    throw new Error("No se encontró la encuesta para generar el reporte.");
  }

  const { default: ExcelJSModule } = await import("exceljs");

  // 1. Obtener catálogo exhaustivo de preguntas ordenado
  const questions = getConsolidatedQuestions(data);
  const questionsMap = new Map(questions.map((q) => [q.id, q]));
  const householdQ = findHouseholdQuestion(questions);

  // 2. Definir columnas horizontales
  const columns = buildHorizontalColumns(questions, householdQ);

  // 3. Ordenar entrevistas por número de formulario
  const sortedSubmissions = [...(data.submissions ?? [])].sort((left, right) =>
    formatInterviewNumber(left.formNumber).localeCompare(
      formatInterviewNumber(right.formNumber),
      "es",
      { numeric: true },
    ) ||
    (new Date(left.startedAt ?? left.completedAt ?? 0).getTime() -
      new Date(right.startedAt ?? right.completedAt ?? 0).getTime()),
  );

  // 4. Construir filas de integrantes
  const rows: (string | number | Date | null)[][] = [];
  let totalIntegrantesCount = 0;
  let populatedRowCount = 0;

  for (const submission of sortedSubmissions) {
    const interviewNumber = formatInterviewNumber(submission.formNumber);
    const interviewerName = [
      submission.interviewer?.firstName,
      submission.interviewer?.lastName,
    ]
      .filter(Boolean)
      .join(" ");
    const interviewDate =
      submission.completedAt || submission.startedAt
        ? new Date(submission.completedAt ?? submission.startedAt ?? "")
        : null;
    const statusText = statusLabel(submission.status);
    const longitude = submission.longitude ?? "";
    const latitude = submission.latitude ?? "";

    // Respuestas completas del cuestionario correspondientes a esta entrevista
    const questionnaireAnswers = resolveQuestionnaireAnswers(
      submission,
      questions,
      householdQ,
      questionsMap,
    );

    // Extraer datos de los integrantes del hogar si existe la pregunta compuesta repetible
    let nombres: string[] = [];
    let sexos: string[] = [];
    let edades: string[] = [];
    let respondentes: string[] = [];
    let integrantes: string[] = [];

    // Buscar la respuesta de composición del hogar en esta entrevista
    let householdAns = householdQ
      ? (submission.answers ?? []).find((a) => a.questionId === householdQ.id)
      : undefined;

    if (!householdAns) {
      householdAns = (submission.answers ?? []).find((a) => {
        const q = a.question;
        if (q && q.type === "COMPOSITE" && q.isRepeatable) return true;
        return (a.compositeAnswers ?? []).some((ca) =>
          /respondente|integrante|parentesco|rol/i.test(ca.field?.label ?? ""),
        );
      });
    }

    if (householdAns) {
      const fieldMap = new Map<string, string>();
      for (const ca of householdAns.compositeAnswers ?? []) {
        fieldMap.set(ca.fieldId, asText(ca.value));
      }

      const qFields = householdAns.question?.compositeFields?.length
        ? householdAns.question.compositeFields
        : householdQ?.compositeFields?.length
        ? householdQ.compositeFields
        : (householdAns.compositeAnswers ?? [])
            .map((ca) => ca.field)
            .filter(Boolean) as ReportSubmissionQuestion["compositeFields"];

      const fields = qFields ?? [];
      const nombreField = fields.find((f) => /nombre/i.test(f.label));
      const sexoField = fields.find((f) => /sexo|genero/i.test(f.label));
      const edadField = fields.find((f) => /edad/i.test(f.label));
      const respField = fields.find((f) => /respondente|informante/i.test(f.label));
      const integField =
        fields.find((f) => /integrante|rol|parentesco|vinculo/i.test(f.label)) ??
        fields.find(
          (f) =>
            f.id !== nombreField?.id &&
            f.id !== sexoField?.id &&
            f.id !== edadField?.id &&
            f.id !== respField?.id,
        );

      if (nombreField) nombres = parseRepeatableRowValues(fieldMap.get(nombreField.id));
      if (sexoField) {
        sexos = parseRepeatableRowValues(fieldMap.get(sexoField.id)).map((val) =>
          resolveOptionLabel(val, sexoField.options ?? []),
        );
      }
      if (edadField) edades = parseRepeatableRowValues(fieldMap.get(edadField.id));
      if (respField) respondentes = parseRepeatableRowValues(fieldMap.get(respField.id));
      if (integField) {
        integrantes = parseRepeatableRowValues(fieldMap.get(integField.id)).map((val) =>
          resolveOptionLabel(val, integField.options ?? []),
        );
      }
    }

    const memberCount = Math.max(
      nombres.length,
      sexos.length,
      edades.length,
      respondentes.length,
      integrantes.length,
    );

    // Caso A: La encuesta no tiene tabla de hogar o no se ingresaron integrantes
    if (memberCount === 0) {
      totalIntegrantesCount++;
      populatedRowCount++;

      const rowValues = columns.map((col) => {
        if (col.key === "col_integrantes") return "";
        if (col.key === "col_nombre") return "";
        if (col.key === "col_sexo") return "";
        if (col.key === "col_edad") return "";
        if (col.key === "col_nivel_educativo") return "";
        if (col.key === "col_respondente") return "";
        if (col.key === "interviewNumber") return interviewNumber;
        if (col.key === "status") return statusText;
        if (col.key === "date") return interviewDate;
        if (col.key === "interviewer") return interviewerName;
        if (col.key === "longitude") return longitude;
        if (col.key === "latitude") return latitude;

        return questionnaireAnswers.get(col.key) ?? "";
      });

      rows.push(rowValues);
      continue;
    }

    // Caso B: Encuesta con integrantes del hogar
    // Identificar quién es el respondente basándose exclusivamente en la respuesta real
    const isRespList: boolean[] = [];

    for (let i = 0; i < memberCount; i++) {
      const isMarked = isRespondentMarked(respondentes[i]);
      isRespList.push(isMarked);
    }

    // Generar una fila horizontal por cada integrante
    for (let i = 0; i < memberCount; i++) {
      totalIntegrantesCount++;
      const isResp = isRespList[i];
      if (isResp) populatedRowCount++;

      const rowValues = columns.map((col) => {
        if (col.key === "col_integrantes") return integrantes[i] || "";
        if (col.key === "col_nombre") return nombres[i] || "";
        if (col.key === "col_sexo") return sexos[i] || "";
        if (col.key === "col_edad") return numberCellValue(edades[i] || "");
        if (col.key === "col_nivel_educativo") return "";
        if (col.key === "col_respondente") return isResp ? "X" : "";
        if (col.key === "interviewNumber") return interviewNumber;
        if (col.key === "status") return statusText;
        if (col.key === "date") return interviewDate;
        if (col.key === "interviewer") return interviewerName;
        if (col.key === "longitude") return longitude;
        if (col.key === "latitude") return latitude;

        // Las respuestas del cuestionario SOLO se vuelcan en la fila del integrante respondente
        if (isResp) {
          return questionnaireAnswers.get(col.key) ?? "";
        }

        // Para los demás integrantes, las columnas del cuestionario quedan vacías
        return "";
      });

      rows.push(rowValues);
    }
  }

  // 5. Crear el libro de Excel
  const workbook = new ExcelJSModule.Workbook();
  workbook.creator = "Survey Builder";
  workbook.subject = `Respuestas: ${data.survey.title}`;

  const sheet = workbook.addWorksheet("Respuestas");
  sheet.properties.tabColor = { argb: "FF17324D" };

  createTable(
    sheet,
    "TablaRespuestas",
    columns.map((col) => col.header),
    rows,
    columns.map((col) => col.width),
  );

  // Formato para la columna Fecha (columna G o la correspondiente)
  const dateColIndex = columns.findIndex((c) => c.key === "date");
  if (dateColIndex >= 0) {
    sheet.getColumn(dateColIndex + 1).numFmt = "dd/mm/yyyy";
  }

  // Estilos visuales para el estado de la entrevista
  const statusColIndex = columns.findIndex((c) => c.key === "status");
  if (statusColIndex >= 0) {
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const statusCell = row.getCell(statusColIndex + 1);
      if (statusCell.value === "Completada") {
        statusCell.font = { color: { argb: "FF176B4D" }, bold: true };
        statusCell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFE4F3EB" },
        };
      } else if (statusCell.value === "Incompleta") {
        statusCell.font = { color: { argb: "FF8A5A00" }, bold: true };
        statusCell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFFFF2D5" },
        };
      }
    });
  }

  // Centrar las columnas RESPONDENTE y EDAD para lectura óptima
  const respColIndex = columns.findIndex((c) => c.key === "col_respondente");
  if (respColIndex >= 0) {
    sheet.getColumn(respColIndex + 1).alignment = {
      vertical: "middle",
      horizontal: "center",
    };
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const cell = row.getCell(respColIndex + 1);
      if (cell.value === "X") {
        cell.font = { bold: true, color: { argb: "FF17324D" } };
      }
    });
  }

  const edadColIndex = columns.findIndex((c) => c.key === "col_edad");
  if (edadColIndex >= 0) {
    sheet.getColumn(edadColIndex + 1).alignment = {
      vertical: "middle",
      horizontal: "center",
    };
  }

  // 6. Descargar archivo
  const safeTitle = data.survey.title.replace(/[\\/:*?"<>|]/g, "_");
  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer]), `${safeTitle}_respuestas.xlsx`);

  return {
    interviewCount: sortedSubmissions.length,
    savedAnswerCount: (data.submissions ?? []).reduce(
      (total, submission) => total + (submission.answers?.length ?? 0),
      0,
    ),
    responseRowCount: rows.length,
    populatedResponseRowCount: populatedRowCount,
  };
}

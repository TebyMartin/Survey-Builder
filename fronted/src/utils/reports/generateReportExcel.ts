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

type CellValue = string | number | boolean | Date | null;
interface AnalysisRecord {
  surveyId: string;
  surveyName: string;
  submissionId: string;
  interviewNumber: string;
  interviewerId: string;
  interviewerName: string;
  interviewDate: Date | null;
  status: string;
  assignmentId: string;
  latitude: number | null;
  longitude: number | null;
  questionId: string;
  questionName: string;
  questionType: string;
  sectionTitle: string;
  questionDimensionId: string;
  questionDimension: string;
  fieldId: string;
  fieldName: string;
  fieldType: string;
  fieldDimensionId: string;
  fieldDimension: string;
  matrixRowId: string;
  matrixRowName: string;
  matrixDimensionId: string;
  matrixDimension: string;
  optionId: string;
  optionName: string;
  answer: string;
  originalValue: string;
  repeatableRow: number | null;
  answered: boolean;
}

interface AnalysisVariable {
  key: string;
  name: string;
  type: string;
  isMultiple: boolean;
  isRepeatable: boolean;
  valuesBySubmission: Map<string, Set<string>>;
}

interface NumberedQuestion {
  question: ReportSubmissionQuestion;
  questionNumber: string;
  sectionNumber: string;
  sectionTitle: string;
}

const REPORT_COLORS = {
  navy: "17324D",
  blue: "245B78",
  teal: "2A9D8F",
  pale: "EAF2F5",
  white: "FFFFFF",
  ink: "243746",
  muted: "647783",
};

function asString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function parseValues(value: string): string[] {
  if (!value.trim()) return [];

  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.map(asString).filter((item) => item.trim() !== "");
    }
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "options" in parsed &&
      Array.isArray(parsed.options)
    ) {
      return parsed.options.map(asString).filter((item) => item.trim() !== "");
    }
  } catch {
    return [value];
  }

  return [value];
}

function findOption(value: string, options: ReportOption[] = []) {
  const normalized = value.trim().toLocaleLowerCase("es");
  return options.find(
    (option) =>
      option.id === value ||
      option.value === value ||
      option.label.trim().toLocaleLowerCase("es") === normalized,
  );
}

function displayOptionValue(value: string, options: ReportOption[] = []) {
  return findOption(value, options)?.label ?? value;
}

function dateValue(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function statusLabel(status: string) {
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

function makeRecord(
  data: ReportDashboard,
  submission: ReportSubmission,
  question: ReportSubmissionQuestion,
  answer: string,
  additions: Partial<AnalysisRecord> = {},
): AnalysisRecord {
  const date = dateValue(submission.completedAt ?? submission.startedAt);
  const interviewerName = [
    submission.interviewer?.firstName,
    submission.interviewer?.lastName,
  ]
    .filter(Boolean)
    .join(" ");

  return {
    surveyId: submission.surveyId || data.survey?.id || "",
    surveyName: data.survey?.title ?? "",
    submissionId: submission.id,
    interviewNumber: formatInterviewNumber(submission.formNumber),
    interviewerId: submission.interviewerId ?? "",
    interviewerName,
    interviewDate: date,
    status: statusLabel(submission.status),
    assignmentId: submission.assignmentId ?? "",
    latitude: submission.latitude ?? null,
    longitude: submission.longitude ?? null,
    questionId: question.id,
    questionName: question.title,
    questionType: question.type,
    sectionTitle: question.sectionTitle?.trim() || "Sin sección",
    questionDimensionId: "",
    questionDimension: "",
    fieldId: "",
    fieldName: "",
    fieldType: "",
    fieldDimensionId: "",
    fieldDimension: "",
    matrixRowId: "",
    matrixRowName: "",
    matrixDimensionId: "",
    matrixDimension: "",
    optionId: "",
    optionName: "",
    answer,
    originalValue: answer,
    repeatableRow: null,
    answered: answer.trim() !== "",
    ...additions,
  };
}

function addBlankRecord(
  records: AnalysisRecord[],
  data: ReportDashboard,
  submission: ReportSubmission,
  question: ReportSubmissionQuestion,
  additions: Partial<AnalysisRecord> = {},
) {
  records.push(makeRecord(data, submission, question, "", additions));
}

function addChoiceRecords(
  records: AnalysisRecord[],
  data: ReportDashboard,
  submission: ReportSubmission,
  question: ReportSubmissionQuestion,
  rawValues: string[],
  options: ReportOption[],
  additions: Partial<AnalysisRecord> = {},
) {
  if (rawValues.length === 0) {
    addBlankRecord(records, data, submission, question, additions);
    return;
  }

  for (const rawValue of rawValues) {
    const option = findOption(rawValue, options);
    records.push(
      makeRecord(
        data,
        submission,
        question,
        displayOptionValue(rawValue, options),
        {
          ...additions,
          optionId: option?.id ?? "",
          optionName: option?.label ?? "",
          originalValue: rawValue,
        },
      ),
    );
  }
}

function addAnswerRecords(
  records: AnalysisRecord[],
  data: ReportDashboard,
  submission: ReportSubmission,
  question: ReportSubmissionQuestion,
  answer?: ReportSubmissionAnswer,
) {
  if (question.type === "MATRIX") {
    const answerByRow = new Map(
      (answer?.matrixAnswers ?? []).map((item) => [item.rowId, item.value]),
    );
    for (const row of question.matrixRows ?? []) {
      const value = asString(answerByRow.get(row.id)).trim();
      records.push(
        makeRecord(data, submission, question, value, {
          originalValue: value,
          matrixRowId: row.id,
          matrixRowName: row.label,
        }),
      );
    }
    if (!question.matrixRows?.length) {
      addBlankRecord(records, data, submission, question);
    }
    return;
  }

  if (question.type === "COMPOSITE") {
    const answerByField = new Map(
      (answer?.compositeAnswers ?? []).map((item) => [
        item.fieldId,
        asString(item.value),
      ]),
    );
    const fields = question.compositeFields ?? [];
    for (const field of fields) {
      const rawValue = answerByField.get(field.id) ?? "";
      const fieldInfo = {
        fieldId: field.id,
        fieldName: field.label,
        fieldType: field.type,
      };

      if (question.isRepeatable) {
        const values = parseValues(rawValue);
        if (values.length === 0) {
          addBlankRecord(records, data, submission, question, fieldInfo);
          continue;
        }
        values.forEach((value, index) => {
          if (["CHECKBOX", "MULTISELECT"].includes(field.type)) {
            addChoiceRecords(
              records,
              data,
              submission,
              question,
              parseValues(value),
              field.options ?? [],
              { ...fieldInfo, repeatableRow: index + 1 },
            );
            return;
          }
          const option = findOption(value, field.options);
          records.push(
            makeRecord(
              data,
              submission,
              question,
              displayOptionValue(value, field.options),
              {
                ...fieldInfo,
                optionId: option?.id ?? "",
                optionName: option?.label ?? "",
                originalValue: value,
                repeatableRow: index + 1,
              },
            ),
          );
        });
        continue;
      }

      if (["CHECKBOX", "MULTISELECT"].includes(field.type)) {
        addChoiceRecords(
          records,
          data,
          submission,
          question,
          parseValues(rawValue),
          field.options ?? [],
          fieldInfo,
        );
        continue;
      }

      const value = rawValue.trim();
      const option = findOption(value, field.options);
      records.push(
        makeRecord(
          data,
          submission,
          question,
          displayOptionValue(value, field.options),
          {
            ...fieldInfo,
            optionId: option?.id ?? "",
            optionName: option?.label ?? "",
            originalValue: value,
          },
        ),
      );
    }
    if (fields.length === 0) {
      addBlankRecord(records, data, submission, question);
    }
    return;
  }

  if (["CHECKBOX", "MULTISELECT"].includes(question.type)) {
    const selected = (answer?.options ?? []).map((item) => {
      const option = item.questionOption;
      return {
        optionId: option?.id ?? item.questionOptionId,
        optionName: option?.label ?? "",
        otherText: option?.isOther ? asString(item.value).trim() : "",
      };
    });

    if (selected.length === 0) {
      addBlankRecord(records, data, submission, question);
      return;
    }

    for (const item of selected) {
      const option =
        findOption(item.optionId, question.options) ??
        findOption(item.optionName, question.options);
      records.push(
        makeRecord(
          data,
          submission,
          question,
          item.otherText || option?.label || item.optionName || item.optionId,
          {
            optionId: option?.id ?? item.optionId,
            optionName: option?.label ?? item.optionName,
            originalValue: item.otherText || item.optionId,
          },
        ),
      );
    }
    return;
  }

  const value = asString(answer?.value).trim();
  const option = findOption(value, question.options);
  const otherText =
    option?.isOther === true
      ? asString(
          answer?.options?.find(
            (item) => item.questionOptionId === option.id,
          )?.value,
        ).trim()
      : "";

  records.push(
    makeRecord(
      data,
      submission,
      question,
      otherText || option?.label || value,
      {
        optionId: option?.id ?? "",
        optionName: option?.label ?? "",
        originalValue: otherText || value,
      },
    ),
  );
}

function getQuestionDefinitions(data: ReportDashboard) {
  const definitions = new Map<string, ReportSubmissionQuestion>();
  for (const question of data.questionDefinitions ?? []) {
    definitions.set(question.id, question);
  }
  for (const submission of data.submissions ?? []) {
    for (const answer of submission.answers ?? []) {
      if (answer.question && !definitions.has(answer.question.id)) {
        definitions.set(answer.question.id, answer.question);
      }
    }
  }
  return [...definitions.values()].sort(
    (left, right) => (left.order ?? 0) - (right.order ?? 0),
  );
}

function buildAnalysisRecords(
  data: ReportDashboard,
  questions: ReportSubmissionQuestion[],
) {
  const records: AnalysisRecord[] = [];
  for (const submission of data.submissions ?? []) {
    const answers = new Map(
      (submission.answers ?? []).map((answer) => [answer.questionId, answer]),
    );
    for (const question of questions) {
      addAnswerRecords(
        records,
        data,
        submission,
        question,
        answers.get(question.id),
      );
    }
  }
  return records;
}

function createTable(
  sheet: ExcelJS.Worksheet,
  tableName: string,
  headers: string[],
  rows: CellValue[][],
  widths: number[],
) {
  sheet.addTable({
    name: tableName,
    ref: "A1",
    headerRow: true,
    style: {
      theme: "TableStyleMedium2",
      showRowStripes: true,
    },
    columns: headers.map((name) => ({ name, filterButton: true })),
    rows: rows.map((row) => row.map((value) => value ?? null)),
  });

  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.properties.tabColor = { argb: `FF${REPORT_COLORS.teal}` };
  sheet.views[0].zoomScale = 85;
  sheet.getRow(1).height = 32;
  sheet.getRow(1).font = {
    bold: true,
    color: { argb: `FF${REPORT_COLORS.white}` },
    size: 10,
  };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: `FF${REPORT_COLORS.navy}` },
  };
  sheet.getRow(1).alignment = {
    vertical: "middle",
    horizontal: "center",
    wrapText: true,
  };
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) {
      row.alignment = { vertical: "top", wrapText: true };
      row.font = {
        name: "Aptos",
        size: 10,
        color: { argb: `FF${REPORT_COLORS.ink}` },
      };
    }
  });
}

function numberQuestions(
  questions: ReportSubmissionQuestion[],
): NumberedQuestion[] {
  const sectionNumbers = new Map<string, string>();

  return questions.map((question, index) => {
    const sectionTitle = question.sectionTitle?.trim() || "Sin sección";
    if (sectionTitle !== "Sin sección" && !sectionNumbers.has(sectionTitle)) {
      sectionNumbers.set(
        sectionTitle,
        `S${String(sectionNumbers.size + 1).padStart(2, "0")}`,
      );
    }

    return {
      question,
      questionNumber: `P${String(index + 1).padStart(2, "0")}`,
      sectionNumber: sectionNumbers.get(sectionTitle) ?? "",
      sectionTitle,
    };
  });
}

function getBaseQuestionColumns(numberedQuestions: NumberedQuestion[]) {
  const columns: {
    header: string;
    questionId: string;
    fieldId?: string;
    matrixRowId?: string;
    isRepeatable?: boolean;
  }[] = [];

  for (const {
    question,
    questionNumber,
    sectionNumber,
    sectionTitle,
  } of numberedQuestions) {
    const sectionPrefix = sectionNumber
      ? `${sectionNumber} · ${sectionTitle} | `
      : "";
    const questionPrefix = `${sectionPrefix}${questionNumber} · `;
    const questionHeader = (detail: string) =>
      `${questionPrefix}${detail}`.slice(0, 255);

    if (question.type === "MATRIX") {
      for (const [index, row] of (question.matrixRows ?? []).entries()) {
        columns.push({
          header: questionHeader(
            `${question.title} / R${String(index + 1).padStart(2, "0")} · ${row.label}`,
          ),
          questionId: question.id,
          matrixRowId: row.id,
        });
      }
      continue;
    }
    if (question.type === "COMPOSITE") {
      if (question.isRepeatable) {
        columns.push({
          header: questionHeader(`${question.title} (ver respuestas repetibles)`),
          questionId: question.id,
          isRepeatable: true,
        });
      } else {
        for (const [index, field] of (question.compositeFields ?? []).entries()) {
          columns.push({
            header: questionHeader(
              `${question.title} / C${String(index + 1).padStart(2, "0")} · ${field.label}`,
            ),
            questionId: question.id,
            fieldId: field.id,
          });
        }
      }
      continue;
    }
    columns.push({
      header: questionHeader(question.title),
      questionId: question.id,
    });
  }
  return columns;
}

function buildBaseRows(
  submissions: ReportSubmission[],
  questionColumns: ReturnType<typeof getBaseQuestionColumns>,
  records: AnalysisRecord[],
  data: ReportDashboard,
): CellValue[][] {
  const recordsBySubmissionQuestion = new Map<string, AnalysisRecord[]>();
  for (const record of records) {
    const key = `${record.submissionId}:${record.questionId}`;
    const existing = recordsBySubmissionQuestion.get(key) ?? [];
    existing.push(record);
    recordsBySubmissionQuestion.set(key, existing);
  }

  return submissions.map((submission) => {
    const base: CellValue[] = [
      formatInterviewNumber(submission.formNumber),
      data.survey?.title ?? "",
      statusLabel(submission.status),
      dateValue(submission.completedAt ?? submission.startedAt),
      [
        submission.interviewer?.firstName,
        submission.interviewer?.lastName,
      ]
        .filter(Boolean)
        .join(" "),
      submission.id,
      submission.surveyId || data.survey?.id || "",
      submission.interviewerId ?? "",
      submission.assignmentId ?? "",
      submission.latitude ?? null,
      submission.longitude ?? null,
    ];

    for (const column of questionColumns) {
      const questionRecords =
        recordsBySubmissionQuestion.get(
          `${submission.id}:${column.questionId}`,
        ) ?? [];
      const matching = questionRecords.filter(
        (record) =>
          (column.fieldId === undefined || record.fieldId === column.fieldId) &&
          (column.matrixRowId === undefined ||
            record.matrixRowId === column.matrixRowId),
      );

      if (column.isRepeatable) {
        const repeatRows = new Map<
          number,
          { fieldId: string; field: string; value: string }[]
        >();
        for (const record of matching) {
          if (!record.answered || record.repeatableRow == null) continue;
          const row = repeatRows.get(record.repeatableRow) ?? [];
          row.push({
            fieldId: record.fieldId,
            field: record.fieldName,
            value: record.answer,
          });
          repeatRows.set(record.repeatableRow, row);
        }
        base.push(
          repeatRows.size > 0
            ? JSON.stringify(
                [...repeatRows.entries()].map(([row, fields]) => ({
                  fila: row,
                  campos: fields,
                })),
              )
            : "",
        );
      } else {
        const values = [
          ...new Set(
            matching
              .filter((record) => record.answered)
              .map((record) => record.answer),
          ),
        ];
        base.push(values.join(" | "));
      }
      }
      return base;
  });
}

function getAnalysisVariableKey(record: AnalysisRecord) {
  if (record.matrixRowId) {
    return `${record.questionId}:matrix:${record.matrixRowId}`;
  }
  if (record.fieldId) {
    return `${record.questionId}:field:${record.fieldId}`;
  }
  return record.questionId;
}

function getAnalysisVariableName(record: AnalysisRecord) {
  if (record.matrixRowName) {
    return `${record.questionName} · ${record.matrixRowName}`;
  }
  if (record.fieldName) return `${record.questionName} · ${record.fieldName}`;
  return record.questionName;
}

function buildStatistics(
  records: AnalysisRecord[],
  completedSubmissions: ReportSubmission[],
) {
  const variables = new Map<string, AnalysisRecord[]>();
  for (const record of records) {
    const key = getAnalysisVariableKey(record);
    const list = variables.get(key) ?? [];
    list.push(record);
    variables.set(key, list);
  }

  const rows: CellValue[][] = [];
  for (const items of variables.values()) {
    const questionType = items[0].fieldType || items[0].questionType;
    const isMultiple = ["CHECKBOX", "MULTISELECT"].includes(questionType);
    const isRepeatable = items.some((item) => item.repeatableRow != null);
    const completedRecords = items.filter(
      (item) => item.status === "Completada",
    );
    const validRecords = completedRecords.filter((item) => item.answered);
    const validInterviewIds = new Set(
      validRecords.map((item) => item.submissionId),
    );
    const denominator = isRepeatable
      ? validRecords.length
      : validInterviewIds.size;
    const countByValue = new Map<string, AnalysisRecord[]>();
    for (const item of validRecords) {
      const valueRecords = countByValue.get(item.answer) ?? [];
      valueRecords.push(item);
      countByValue.set(item.answer, valueRecords);
    }

    const dimensionId =
      items.find((item) => item.fieldId)?.fieldDimensionId ||
      items[0].questionDimensionId;
    const dimensionName =
      items.find((item) => item.fieldId)?.fieldDimension ||
      items[0].questionDimension;
    const variableName = getAnalysisVariableName(items[0]);

    for (const [value, valueRecords] of countByValue) {
      const interviewCount = new Set(
        valueRecords.map((item) => item.submissionId),
      ).size;
      const valueCount = isMultiple
        ? interviewCount
        : isRepeatable
          ? valueRecords.length
          : interviewCount;
      rows.push([
        items[0].questionId,
        variableName,
        dimensionId,
        dimensionName,
        items[0].fieldId,
        questionType,
        value,
        interviewCount,
        valueRecords.length,
        denominator,
        denominator > 0 ? valueCount / denominator : 0,
        completedSubmissions.length - validInterviewIds.size,
        "Entrevistas completadas; en campos repetibles, el porcentaje usa valores no vacíos.",
      ]);
    }

    const missing = completedSubmissions.length - validInterviewIds.size;
    if (missing > 0) {
      rows.push([
        items[0].questionId,
        variableName,
        dimensionId,
        dimensionName,
        items[0].fieldId,
        questionType,
        "(Sin respuesta)",
        missing,
        0,
        completedSubmissions.length,
        completedSubmissions.length > 0
          ? missing / completedSubmissions.length
          : 0,
        missing,
        "Porcentaje calculado sobre todas las entrevistas completadas.",
      ]);
    }
  }
  return rows;
}

function isCategorical(type: string) {
  return [
    "SHORT_TEXT",
    "NUMBER",
    "RADIO",
    "SELECT",
    "CHECKBOX",
    "MULTISELECT",
    "SCALE",
    "NPS",
  ].includes(type);
}

function buildCrosstabRows(
  records: AnalysisRecord[],
  completedSubmissions: ReportSubmission[],
) {
  const variables = new Map<string, AnalysisVariable>();
  const interviewerVariable: AnalysisVariable = {
    key: "interviewer",
    name: "Encuestador",
    type: "CATEGORÍA",
    isMultiple: false,
    isRepeatable: false,
    valuesBySubmission: new Map(),
  };
  for (const submission of completedSubmissions) {
    const name = [
      submission.interviewer?.firstName,
      submission.interviewer?.lastName,
    ]
      .filter(Boolean)
      .join(" ");
    interviewerVariable.valuesBySubmission.set(
      submission.id,
      new Set([name || "(Sin encuestador)"]),
    );
  }
  variables.set(interviewerVariable.key, interviewerVariable);

  for (const record of records) {
    if (record.status !== "Completada") continue;
    const type = record.fieldType || record.questionType;
    if (!isCategorical(type) && !record.matrixRowId) continue;

    const key = getAnalysisVariableKey(record);
    const variable = variables.get(key) ?? {
      key,
      name: getAnalysisVariableName(record),
      type,
      isMultiple: ["CHECKBOX", "MULTISELECT"].includes(type),
      isRepeatable: record.repeatableRow != null,
      valuesBySubmission: new Map<string, Set<string>>(),
    };
    if (record.answered) {
      const values = variable.valuesBySubmission.get(record.submissionId) ?? new Set();
      values.add(record.answer);
      variable.valuesBySubmission.set(record.submissionId, values);
    }
    variables.set(key, variable);
  }

  const candidates = [...variables.values()].filter((variable) =>
    completedSubmissions.some((submission) =>
      variable.valuesBySubmission.has(submission.id),
    ),
  );
  const output: CellValue[][] = [];
  let pairCount = 0;
  for (let leftIndex = 0; leftIndex < candidates.length; leftIndex++) {
    for (
      let rightIndex = leftIndex + 1;
      rightIndex < candidates.length;
      rightIndex++
    ) {
      const left = candidates[leftIndex];
      const right = candidates[rightIndex];
      const leftValues = new Set(
        [...left.valuesBySubmission.values()].flatMap((values) => [...values]),
      );
      const rightValues = new Set(
        [...right.valuesBySubmission.values()].flatMap((values) => [...values]),
      );
      if (leftValues.size > 30 || rightValues.size > 30) continue;
      pairCount++;

      const rowCategories = new Set(leftValues);
      const columnCategories = new Set(rightValues);
      for (const submission of completedSubmissions) {
        if (!left.valuesBySubmission.has(submission.id)) {
          rowCategories.add("(Sin respuesta)");
        }
        if (!right.valuesBySubmission.has(submission.id)) {
          columnCategories.add("(Sin respuesta)");
        }
      }

      const cellSubmissions = new Map<string, Set<string>>();
      const rowTotals = new Map<string, Set<string>>();
      for (const submission of completedSubmissions) {
        const rowValues = [
          ...(left.valuesBySubmission.get(submission.id) ?? ["(Sin respuesta)"]),
        ];
        const columnValues = [
          ...(right.valuesBySubmission.get(submission.id) ?? [
            "(Sin respuesta)",
          ]),
        ];
        for (const rowValue of rowValues) {
          for (const columnValue of columnValues) {
            const cellKey = `${rowValue}\u0000${columnValue}`;
            const cellIds = cellSubmissions.get(cellKey) ?? new Set<string>();
            cellIds.add(submission.id);
            cellSubmissions.set(cellKey, cellIds);
            const rowIds = rowTotals.get(rowValue) ?? new Set<string>();
            rowIds.add(submission.id);
            rowTotals.set(rowValue, rowIds);
          }
        }
      }

      for (const rowValue of rowCategories) {
        for (const columnValue of columnCategories) {
          const cellIds =
            cellSubmissions.get(`${rowValue}\u0000${columnValue}`) ?? new Set();
          const denominator = rowTotals.get(rowValue)?.size ?? 0;
          output.push([
            left.name,
            right.name,
            rowValue,
            columnValue,
            cellIds.size,
            denominator > 0 ? cellIds.size / denominator : 0,
            denominator,
            "Entrevistas completadas; con selección múltiple una entrevista puede aparecer en más de una celda.",
          ]);
        }
      }
      if (pairCount >= 10) return output;
    }
  }

  if (pairCount === 0) {
    output.push([
      "No hay dos variables categóricas con datos para generar un ejemplo.",
      "",
      "",
      "",
      0,
      0,
      0,
      "Usá «Datos para cruzamientos» para crear una tabla dinámica propia.",
    ]);
  }
  return output;
}

function guideRows(): CellValue[][] {
  return [
    ["Pestaña", "Para qué sirve y cómo utilizarla"],
    [
      "Base de entrevistas",
      "Una fila por entrevista. El número de entrevista queda visible al inicio; las preguntas se identifican con su número y sección. Filtrá por número, estado o encuestador.",
    ],
    [
      "Estructura de encuesta",
      "Diccionario numerado de preguntas y secciones, con sus IDs internos, tipos, obligatoriedad y opciones o campos disponibles.",
    ],
    [
      "Datos para cruzamientos",
      "Base normalizada: una fila por respuesta, opción seleccionada, fila de matriz o campo compuesto. Incluye número de entrevista, sección, IDs internos y «Respondida» para filtrar los casos sin respuesta.",
    ],
    [
      "Estadísticas generales",
      "Distribuciones calculadas solo con entrevistas completadas. «N válido» es el denominador de cada porcentaje. En selección múltiple el porcentaje es sobre entrevistas válidas para esa pregunta y puede superar 100% al sumar opciones.",
    ],
    [
      "Tablas de cruzamiento",
      "Incluye hasta diez cruces de ejemplo entre variables categóricas. La base anterior permite crear otros: seleccioná una celda de la tabla y usá Insertar > Tabla dinámica; llevá pregunta/dimensión a Filas, respuesta a Columnas y Submission ID a Valores como recuento distinto cuando Excel lo permita.",
    ],
    [
      "Tablas repetibles y respuestas múltiples",
      "Detalle fila por fila de CHECKBOX, MULTISELECT, MATRIX, COMPOSITE y tablas repetibles. No dependas de celdas concatenadas para contar opciones: usá esta pestaña o la base normalizada.",
    ],
    [
      "Identificar una entrevista",
      "El número visible es el número de entrevista, no el UUID. El UUID interno y el ID de encuesta permiten distinguir registros incluso si el número se repite en otra encuesta.",
    ],
    [
      "Estados y porcentajes",
      "Completada, Incompleta y Abandonada se mantienen separadas. Las estadísticas excluyen incompletas; filtrá Estado para analizarlas por separado. Los casos sin respuesta se identifican y no cuentan como opciones elegidas.",
    ],
    [
      "Ubicación y QGIS",
      "Latitud y longitud son campos numéricos en WGS84. En QGIS, cargá «Base de entrevistas» como tabla delimitada por coordenadas y elegí longitud como X y latitud como Y.",
    ],
  ];
}

export async function generateReportExcel(data: ReportDashboard) {
  if (!data.survey) {
    throw new Error("No se encontró la encuesta para generar el reporte.");
  }

  const submissions = [...(data.submissions ?? [])].sort((left, right) =>
    formatInterviewNumber(left.formNumber).localeCompare(
      formatInterviewNumber(right.formNumber),
      "es",
      { numeric: true },
    ),
  );
  const questions = getQuestionDefinitions(data);
  const numberedQuestions = numberQuestions(questions);
  const analysisRecords = buildAnalysisRecords(data, questions);
  const completedSubmissions = submissions.filter(
    (submission) => submission.status === "COMPLETED",
  );
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Survey Builder";
  workbook.created = new Date();
  workbook.subject = "Base de entrevistas y análisis de encuesta";

  const guide = workbook.addWorksheet("Inicio");
  guide.properties.tabColor = { argb: `FF${REPORT_COLORS.navy}` };
  guide.mergeCells("A1:H1");
  guide.getCell("A1").value = "REPORTE DE ENCUESTA";
  guide.mergeCells("A2:H2");
  guide.getCell("A2").value = data.survey.title;
  guide.mergeCells("A3:H3");
  guide.getCell("A3").value =
    `ID ${data.survey.id}  ·  Generado ${new Date().toLocaleDateString("es-AR")}`;
  for (const rowNumber of [1, 2, 3]) {
    for (let column = 1; column <= 8; column++) {
      guide.getCell(rowNumber, column).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: `FF${rowNumber === 1 ? REPORT_COLORS.navy : rowNumber === 2 ? REPORT_COLORS.blue : REPORT_COLORS.pale}`,
        },
      };
    }
  }
  guide.getCell("A1").font = {
    name: "Aptos Display",
    bold: true,
    size: 18,
    color: { argb: `FF${REPORT_COLORS.white}` },
  };
  guide.getCell("A2").font = {
    name: "Aptos Display",
    bold: true,
    size: 15,
    color: { argb: `FF${REPORT_COLORS.white}` },
  };
  guide.getCell("A3").font = {
    name: "Aptos",
    size: 10,
    color: { argb: `FF${REPORT_COLORS.ink}` },
  };
  guide.getRow(1).height = 34;
  guide.getRow(2).height = 30;
  guide.getRow(3).height = 23;
  guide.getCell("A1").alignment = { vertical: "middle", indent: 1 };
  guide.getCell("A2").alignment = { vertical: "middle", indent: 1 };
  guide.getCell("A3").alignment = { vertical: "middle", indent: 1 };

  const sectionCount = new Set(
    numberedQuestions
      .filter(({ sectionNumber }) => sectionNumber)
      .map(({ sectionTitle }) => sectionTitle),
  ).size;
  const metrics = [
    { columns: "A:B", title: "ENTREVISTAS", value: submissions.length },
    { columns: "C:D", title: "COMPLETADAS", value: completedSubmissions.length },
    { columns: "E:F", title: "SECCIONES", value: sectionCount },
    { columns: "G:H", title: "PREGUNTAS", value: numberedQuestions.length },
  ];
  for (const metric of metrics) {
    const [startColumn, endColumn] = metric.columns.split(":");
    guide.mergeCells(`${startColumn}5:${endColumn}5`);
    guide.mergeCells(`${startColumn}6:${endColumn}7`);
    const label = guide.getCell(`${startColumn}5`);
    label.value = metric.title;
    label.font = { bold: true, size: 9, color: { argb: `FF${REPORT_COLORS.muted}` } };
    label.alignment = { horizontal: "center", vertical: "middle" };
    label.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: `FF${REPORT_COLORS.pale}` },
    };
    const value = guide.getCell(`${startColumn}6`);
    value.value = metric.value;
    value.font = {
      name: "Aptos Display",
      bold: true,
      size: 22,
      color: { argb: `FF${REPORT_COLORS.navy}` },
    };
    value.alignment = { horizontal: "center", vertical: "middle" };
    value.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: `FF${REPORT_COLORS.pale}` },
    };
  }
  guide.getRow(6).height = 26;
  guide.getRow(7).height = 18;
  guide.mergeCells("A9:H9");
  guide.getCell("A9").value = "CONTENIDO DEL ARCHIVO";
  guide.getCell("A9").font = {
    bold: true,
    size: 12,
    color: { argb: `FF${REPORT_COLORS.navy}` },
  };
  guideRows().forEach((values, index) => {
    guide.getRow(index + 10).getCell(1).value = values[0] ?? null;
    guide.getRow(index + 10).getCell(2).value = values[1] ?? null;
  });
  guide.getColumn(1).width = 34;
  guide.getColumn(2).width = 105;
  for (let column = 3; column <= 8; column++) guide.getColumn(column).width = 12;
  guide.eachRow((row, rowNumber) => {
    row.alignment = { vertical: "top", wrapText: true };
    if (rowNumber >= 10 && row.getCell(1).value) {
      row.height = 34;
      if (rowNumber === 10) {
        row.font = { bold: true, color: { argb: `FF${REPORT_COLORS.white}` } };
        row.eachCell((cell) => {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: `FF${REPORT_COLORS.blue}` },
          };
        });
      } else {
        row.getCell(1).font = { bold: true, color: { argb: `FF${REPORT_COLORS.navy}` } };
      }
    }
  });
  guide.views = [{ state: "frozen", ySplit: 10, zoomScale: 90 }];

  const structure = workbook.addWorksheet("Estructura de encuesta");
  const structureHeaders = [
    "Sección",
    "N.º pregunta",
    "ID pregunta",
    "Pregunta",
    "Tipo",
    "Obligatoria",
    "Campos o filas",
    "Opciones",
  ];
  const structureRows = numberedQuestions.map(
    ({ question, questionNumber, sectionNumber, sectionTitle }) => {
      const fields =
        question.type === "MATRIX"
          ? (question.matrixRows ?? []).map((row) => row.label).join(" | ")
          : (question.compositeFields ?? [])
              .map((field) => `${field.label} (${field.type})`)
              .join(" | ");
      const options = [
        ...(question.options ?? []).map((option) => option.label),
        ...(question.compositeFields ?? []).flatMap((field) =>
          (field.options ?? []).map(
            (option) => `${field.label}: ${option.label}`,
          ),
        ),
      ].join(" | ");

      return [
        sectionNumber ? `${sectionNumber} · ${sectionTitle}` : sectionTitle,
        questionNumber,
        question.id,
        question.title,
        question.type,
        question.required === undefined ? "—" : question.required ? "Sí" : "No",
        question.isRepeatable ? `Repetible · ${fields}` : fields,
        options,
      ];
    },
  );
  createTable(
    structure,
    "EstructuraEncuesta",
    structureHeaders,
    structureRows,
    [32, 16, 38, 52, 20, 16, 48, 60],
  );

  const base = workbook.addWorksheet("Base de entrevistas");
  const questionColumns = getBaseQuestionColumns(numberedQuestions);
  const baseHeaders = [
    "N.º entrevista",
    "Encuesta",
    "Estado",
    "Fecha",
    "Encuestador",
    "ID interno Submission",
    "ID de encuesta",
    "ID de encuestador",
    "ID de asignación",
    "Latitud",
    "Longitud",
    ...questionColumns.map((column) => column.header),
  ];
  const baseRows = buildBaseRows(
    submissions,
    questionColumns,
    analysisRecords,
    data,
  );
  createTable(
    base,
    "BaseEntrevistas",
    baseHeaders,
    baseRows,
    [
      18, 32, 18, 22, 28, 38, 38, 38, 38, 14, 14,
      ...questionColumns.map(() => 42),
    ],
  );
  base.getColumn(4).numFmt = "dd/mm/yyyy hh:mm";

  const analysis = workbook.addWorksheet("Datos para cruzamientos");
  const analysisHeaders = [
    "ID de encuesta",
    "Encuesta",
    "ID interno Submission",
    "N.º entrevista",
    "ID de encuestador",
    "Encuestador",
    "Fecha",
    "Estado",
    "ID de asignación",
    "Latitud",
    "Longitud",
    "ID de pregunta",
    "Sección",
    "Pregunta",
    "ID de dimensión de pregunta",
    "Dimensión de pregunta",
    "ID de campo",
    "Campo",
    "Tipo de campo",
    "ID de dimensión de campo",
    "Dimensión de campo",
    "ID de fila de matriz",
    "Fila de matriz",
    "ID de dimensión de fila",
    "Dimensión de fila",
    "ID de opción",
    "Opción",
    "Respuesta",
    "Valor original",
    "Tipo de pregunta",
    "Fila repetible",
    "Respondida",
  ];
  const analysisRows = analysisRecords.map((record) => [
    record.surveyId,
    record.surveyName,
    record.submissionId,
    record.interviewNumber,
    record.interviewerId,
    record.interviewerName,
    record.interviewDate,
    record.status,
    record.assignmentId,
    record.latitude,
    record.longitude,
    record.questionId,
    record.sectionTitle,
    record.questionName,
    record.questionDimensionId,
    record.questionDimension,
    record.fieldId,
    record.fieldName,
    record.fieldType,
    record.fieldDimensionId,
    record.fieldDimension,
    record.matrixRowId,
    record.matrixRowName,
    record.matrixDimensionId,
    record.matrixDimension,
    record.optionId,
    record.optionName,
    record.answer,
    record.originalValue,
    record.questionType,
    record.repeatableRow,
    record.answered ? "Sí" : "No",
  ]);
  createTable(
    analysis,
    "DatosCruzamientos",
    analysisHeaders,
    analysisRows,
    analysisHeaders.map((_, index) =>
      [0, 2, 4, 8, 11, 15, 20, 24].includes(index)
        ? 38
        : [6].includes(index)
          ? 22
          : [26, 27].includes(index)
            ? 42
            : 24,
    ),
  );
  analysis.getColumn(7).numFmt = "dd/mm/yyyy hh:mm";

  const stats = workbook.addWorksheet("Estadísticas generales");
  const statsHeaders = [
    "ID de pregunta",
    "Pregunta / campo",
    "ID de dimensión",
    "Dimensión",
    "ID de campo",
    "Tipo de respuesta",
    "Opción o respuesta",
    "Entrevistas con la respuesta",
    "Cantidad de selecciones / valores",
    "N válido (denominador)",
    "Porcentaje válido",
    "Entrevistas sin respuesta",
    "Universo del cálculo",
  ];
  const statsRows = buildStatistics(analysisRecords, completedSubmissions);
  createTable(
    stats,
    "EstadisticasGenerales",
    statsHeaders,
    statsRows,
    [38, 42, 38, 28, 38, 22, 38, 24, 28, 24, 20, 26, 70],
  );
  stats.getColumn(11).numFmt = "0.00%";

  const crosstab = workbook.addWorksheet("Tablas de cruzamiento");
  const crosstabHeaders = [
    "Variable de filas",
    "Variable de columnas",
    "Categoría de fila",
    "Categoría de columna",
    "Entrevistas",
    "Porcentaje de fila",
    "Denominador de fila",
    "Universo y denominador",
  ];
  const crosstabRows = buildCrosstabRows(
    analysisRecords,
    completedSubmissions,
  );
  createTable(
    crosstab,
    "TablasCruzamiento",
    crosstabHeaders,
    crosstabRows,
    [40, 40, 36, 36, 18, 20, 24, 88],
  );
  crosstab.getColumn(6).numFmt = "0.00%";

  const multiple = workbook.addWorksheet("Múltiples y tablas repetibles");
  const multipleRows = analysisRecords
    .map((record, index) => ({ record, row: analysisRows[index] }))
    .filter(({ record }) =>
      ["CHECKBOX", "MULTISELECT", "MATRIX", "COMPOSITE"].includes(
        record.questionType,
      ) || record.repeatableRow != null,
    )
    .map(({ row }) => row);
  createTable(
    multiple,
    "RespuestasMultiples",
    analysisHeaders,
    multipleRows,
    analysisHeaders.map((_, index) =>
      index < 3 || [3, 4, 9, 10].includes(index) ? 38 : 28,
    ),
  );
  multiple.getColumn(7).numFmt = "dd/mm/yyyy hh:mm";

  const buffer = await workbook.xlsx.writeBuffer();
  const safeTitle = data.survey.title.replace(/[\\/:*?"<>|]/g, "_");
  saveAs(new Blob([buffer]), `${safeTitle}_analisis.xlsx`);
}

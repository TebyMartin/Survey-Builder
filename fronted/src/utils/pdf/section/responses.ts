import type jsPDF from "jspdf";
import type {
  ReportDashboard,
  ReportOption,
  ReportSubmission,
  ReportSubmissionAnswer,
  ReportSubmissionQuestion,
} from "../../../types/report";
import { formatInterviewNumber } from "../../formatInterviewNumber";

const PAGE_BOTTOM = 276;
const LEFT = 14;
const WIDTH = 182;
const PURPLE = [103, 58, 183] as const;
const TEXT = [35, 35, 35] as const;
const MUTED = [100, 100, 100] as const;

type ResponseLine = { label: string; value: string };

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function parseValues(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(asText);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "options" in parsed &&
      Array.isArray(parsed.options)
    ) {
      return parsed.options.map(asText);
    }
  } catch {
    return value ? [value] : [];
  }
  return value ? [value] : [];
}

function optionLabel(value: string, options: ReportOption[] = []): string {
  const normalized = value.trim().toLocaleLowerCase("es");
  return (
    options.find(
      (option) =>
        option.id === value ||
        option.value === value ||
        option.label.trim().toLocaleLowerCase("es") === normalized,
    )?.label ?? value
  );
}

function formatValue(value: string, options: ReportOption[] = []): string {
  return parseValues(value)
    .map((item) => optionLabel(item, options))
    .filter(Boolean)
    .join(", ");
}

function getQuestion(
  definition: ReportSubmissionQuestion | undefined,
  answer: ReportSubmissionAnswer,
): ReportSubmissionQuestion {
  const nested = answer.question;
  if (!definition && nested) return nested;
  if (!definition) {
    return {
      id: answer.questionId,
      title: `Pregunta ${answer.questionId}`,
      type: "TEXT",
    };
  }
  if (!nested) return definition;

  return {
    ...definition,
    ...nested,
    options: nested.options?.length ? nested.options : definition.options,
    matrixRows: nested.matrixRows?.length
      ? nested.matrixRows
      : definition.matrixRows,
    compositeFields: nested.compositeFields?.length
      ? nested.compositeFields
      : definition.compositeFields,
  };
}

function getResponseLines(
  question: ReportSubmissionQuestion,
  answer?: ReportSubmissionAnswer,
): ResponseLine[] {
  if (!answer) return [{ label: question.title, value: "Sin respuesta registrada" }];

  if (question.type === "MATRIX") {
    const answers = new Map(
      (answer.matrixAnswers ?? []).map((item) => [item.rowId, item]),
    );
    const rows = [...(question.matrixRows ?? [])];
    for (const item of answer.matrixAnswers ?? []) {
      if (!rows.some((row) => row.id === item.rowId)) {
        rows.push({
          id: item.rowId,
          label: item.row?.label ?? item.rowId,
        });
      }
    }

    if (rows.length) {
      return rows.map((row) => {
        const value = asText(answers.get(row.id)?.value);
        return {
          label: `${question.title} — ${row.label}`,
          value: value ? formatValue(value, question.options) : "Sin respuesta",
        };
      });
    }
  }

  if (question.type === "COMPOSITE" && question.compositeFields?.length) {
    return question.compositeFields.flatMap((field) => {
      const stored = (answer.compositeAnswers ?? []).find(
        (item) => item.fieldId === field.id,
      );
      const rawValue = asText(stored?.value);
      const values = question.isRepeatable
        ? parseValues(rawValue)
        : [rawValue];

      if (!values.length || values.every((value) => !value.trim())) {
        return [
          {
            label: `${question.title} — ${field.label}`,
            value: "Sin respuesta",
          },
        ];
      }

      return values.map((value, index) => {
        const fieldValue = ["CHECKBOX", "MULTISELECT"].includes(field.type)
          ? formatValue(value, field.options)
          : optionLabel(value, field.options);
        const suffix = question.isRepeatable ? ` (fila ${index + 1})` : "";
        return {
          label: `${question.title} — ${field.label}${suffix}`,
          value: fieldValue || "Sin respuesta",
        };
      });
    });
  }

  if (answer.options?.length) {
    const values = answer.options.map((selected) => {
      const option =
        selected.questionOption ??
        question.options?.find((item) => item.id === selected.questionOptionId);
      if (option?.isOther) {
        return asText(selected.value).trim()
          ? `Otro: ${asText(selected.value).trim()}`
          : "Otro";
      }
      return option?.label ?? formatValue(asText(selected.value), question.options);
    });
    return [
      {
        label: question.title,
        value: values.filter(Boolean).join(", ") || "Sin respuesta",
      },
    ];
  }

  const value = asText(answer.value).trim();
  if (value) {
    const selectedOption = question.options?.find(
      (option) =>
        option.isOther &&
        (option.id === value || option.value === value || option.label === value),
    );
    const otherText = selectedOption
      ? asText(
          answer.options?.find(
            (item) => item.questionOptionId === selectedOption.id,
          )?.value,
        ).trim()
      : "";
    return [
      {
        label: question.title,
        value: selectedOption
          ? otherText
            ? `Otro: ${otherText}`
            : "Otro"
          : formatValue(value, question.options),
      },
    ];
  }

  return [{ label: question.title, value: "Sin respuesta registrada" }];
}

function statusLabel(status: string): string {
  switch (status) {
    case "COMPLETED":
      return "Completada";
    case "IN_PROGRESS":
      return "En progreso";
    case "ABANDONED":
      return "Abandonada";
    default:
      return status;
  }
}

function continuationPage(doc: jsPDF, interviewLabel: string): number {
  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(
    `Respuestas por entrevista — ${interviewLabel} (continuación)`,
    LEFT,
    14,
  );
  doc.setDrawColor(220, 220, 220);
  doc.line(LEFT, 18, LEFT + WIDTH, 18);
  return 25;
}

function drawWrapped(
  doc: jsPDF,
  text: string,
  x: number,
  width: number,
  initialY: number,
  font: "normal" | "bold",
  fontSize: number,
  color: readonly [number, number, number],
  interviewLabel: string,
): number {
  doc.setFont("helvetica", font);
  doc.setFontSize(fontSize);
  doc.setTextColor(...color);

  const lines = doc.splitTextToSize(text, width) as string[];
  const lineHeight = fontSize * 0.45;
  let y = initialY;

  for (let index = 0; index < lines.length;) {
    let availableLines = Math.floor((PAGE_BOTTOM - y) / lineHeight);
    if (availableLines < 1) {
      y = continuationPage(doc, interviewLabel);
      doc.setFont("helvetica", font);
      doc.setFontSize(fontSize);
      doc.setTextColor(...color);
      availableLines = Math.floor((PAGE_BOTTOM - y) / lineHeight);
    }
    const pageLines = lines.slice(index, index + availableLines);
    doc.text(pageLines, x, y);
    y += pageLines.length * lineHeight;
    index += pageLines.length;
  }

  return y;
}

function sortQuestions(questions: ReportSubmissionQuestion[]) {
  return questions
    .map((question, index) => ({ question, index }))
    .sort(
      (a, b) =>
        (a.question.sectionOrder ?? 0) - (b.question.sectionOrder ?? 0) ||
        (a.question.order ?? a.index) - (b.question.order ?? b.index) ||
        a.index - b.index,
    )
    .map(({ question }) => question);
}

function drawSubmission(
  doc: jsPDF,
  submission: ReportSubmission,
  definitions: ReportSubmissionQuestion[],
  initialY: number,
): number {
  const interviewNumber = formatInterviewNumber(submission.formNumber);
  const interviewLabel = `Entrevista N.º ${interviewNumber || "sin número"}`;
  let y = initialY;

  const interviewer = [
    submission.interviewer?.firstName,
    submission.interviewer?.lastName,
  ]
    .filter(Boolean)
    .join(" ");
  const date = submission.completedAt ?? submission.startedAt;
  const metadata = [
    `Estado: ${statusLabel(submission.status)}`,
    interviewer ? `Encuestador: ${interviewer}` : "",
    date && !Number.isNaN(new Date(date).getTime())
      ? `Fecha: ${new Date(date).toLocaleDateString("es-AR")}`
      : "",
  ]
    .filter(Boolean)
    .join("   •   ");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  const interviewLines = doc.splitTextToSize(interviewLabel, WIDTH - 8) as string[];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const metadataLines = doc.splitTextToSize(metadata, WIDTH - 8) as string[];
  const cardHeight = Math.max(
  20,
  interviewLines.length * 5 + metadataLines.length * 4 + 8,
  );
  if (y + cardHeight + 2 > PAGE_BOTTOM) {
  y = continuationPage(doc, interviewLabel);
  }

  doc.setFillColor(245, 242, 250);
  doc.setDrawColor(220, 212, 235);
  doc.roundedRect(LEFT, y, WIDTH, cardHeight, 2, 2, "FD");
  y = drawWrapped(
    doc,
    interviewLabel,
    LEFT + 4,
    WIDTH - 8,
    y + 7,
    "bold",
    11,
    PURPLE,
    interviewLabel,
  );
  y = drawWrapped(
    doc,
    metadata,
    LEFT + 4,
    WIDTH - 8,
    y + 1,
    "normal",
    8,
    MUTED,
    interviewLabel,
  );
  y += 6;

  const answerByQuestion = new Map(
    (submission.answers ?? []).map((answer) => [answer.questionId, answer]),
  );
  const questions = new Map(
    definitions.map((question) => [question.id, question]),
  );
  for (const answer of submission.answers ?? []) {
    questions.set(
      answer.questionId,
      getQuestion(questions.get(answer.questionId), answer),
    );
  }

  let currentSection: string | undefined;
  for (const question of sortQuestions([...questions.values()])) {
    const section = question.sectionTitle?.trim();
    if (section && section !== currentSection) {
      if (y + 10 > PAGE_BOTTOM) y = continuationPage(doc, interviewLabel);
      y += 2;
      y = drawWrapped(
        doc,
        section,
        LEFT,
        WIDTH,
        y,
        "bold",
        9,
        PURPLE,
        interviewLabel,
      );
      y += 2;
      currentSection = section;
    }

    const lines = getResponseLines(question, answerByQuestion.get(question.id));
    for (const line of lines) {
      if (y + 10 > PAGE_BOTTOM) y = continuationPage(doc, interviewLabel);
      y = drawWrapped(
        doc,
        line.label,
        LEFT + 2,
        WIDTH - 4,
        y,
        "bold",
        9,
        TEXT,
        interviewLabel,
      );
      y = drawWrapped(
        doc,
        line.value,
        LEFT + 6,
        WIDTH - 10,
        y + 1,
        "normal",
        9,
        TEXT,
        interviewLabel,
      );
      y += 3;
    }
    y += 2;
  }

  return y + 5;
}

export function drawSubmissionResponses(
  doc: jsPDF,
  initialY: number,
  data: ReportDashboard,
): number {
  let y = initialY;
  if (y + 18 > PAGE_BOTTOM) {
    doc.addPage();
    y = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...PURPLE);
  doc.text("Respuestas por entrevista", LEFT, y);
  y += 8;

  const submissions = [...(data.submissions ?? [])].sort((a, b) =>
    a.formNumber.localeCompare(b.formNumber, "es", {
      numeric: true,
      sensitivity: "base",
    }),
  );
  if (submissions.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(...TEXT);
    doc.text("No hay formularios registrados.", LEFT, y + 2);
    return y + 12;
  }

  const definitions = sortQuestions(data.questionDefinitions ?? []);
  submissions.forEach((submission, index) => {
    if (index > 0) {
      y += 4;
      if (y + 22 > PAGE_BOTTOM) {
        doc.addPage();
        y = 20;
      } else {
        doc.setDrawColor(225, 225, 225);
        doc.line(LEFT, y, LEFT + WIDTH, y);
        y += 5;
      }
    }
    y = drawSubmission(doc, submission, definitions, y);
  });

  return y;
}

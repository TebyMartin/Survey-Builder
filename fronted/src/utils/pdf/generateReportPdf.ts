import { getChartImage } from "./chartImage";
import { drawHeader } from "./section/header";
import { drawStats } from "./section/stats";
import { drawChart } from "./section/chart";
import { drawQuestions } from "./section/questions";
import { drawFooter } from "./section/footer";
import { drawCover } from "./section/cover";
import { drawSubmissionResponses } from "./section/responses";
import type { ReportDashboard } from "../../types/report";

export async function generateReportPdf(data: ReportDashboard) {
  if (!data.survey) {
    throw new Error("No se encontró la encuesta para generar el reporte.");
  }

  const { default: jsPDF } = await import("jspdf");
  const doc = new jsPDF();

  drawCover(doc, data.survey);

  let y = drawHeader(doc, data.survey);

  y = drawStats(doc, y, data.stats);

  const chart = await getChartImage();

  y = drawChart(doc, y, chart);

  y = drawQuestions(doc, y, data.questionSummaries);

  drawSubmissionResponses(doc, y, data);

  drawFooter(doc);

  const fileName =
    data.survey.title.replace(/[<>:"/\\|?*]/g, "-").trim().replace(/[. ]+$/g, "") ||
    "reporte-encuesta";
  doc.save(`${fileName}.pdf`);
}

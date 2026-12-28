import type jsPDF from "jspdf";
import type { ReportDashboard } from "../../../types/report";

export function drawHeader(
  doc: jsPDF,
  survey: NonNullable<ReportDashboard["survey"]>,
) {
  doc.setFillColor(103, 58, 183);

  doc.rect(0, 0, 210, 40, "F");

  doc.setTextColor(255);

  doc.setFont("helvetica", "bold");

  doc.setFontSize(16);

  doc.text(doc.splitTextToSize(survey.title, 145), 14, 16);

  doc.setFont("helvetica", "normal");

  doc.setFontSize(10);

  doc.text(`Generado: ${new Date().toLocaleString("es-AR")}`, 14, 32);

  doc.text("Survey Builder", 196, 32, {
    align: "right",
  });

  doc.setTextColor(0);

  return 50;
}

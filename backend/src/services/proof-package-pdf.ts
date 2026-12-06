import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

interface PackageReport {
  id: string;
  embarcadorId: string;
  quantidadeEntregas: number;
  valorTotal: number;
  entregas: Array<{ id: string; numeroNF: string; valorTotal: number; criadoEm: string }>;
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const ROWS = 29;

export async function createProofPackagePdf(report: PackageReport) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Resumo do pacote de comprovação");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.09, .16, .27);
  for (let first = 0; first < report.entregas.length; first += ROWS) {
    const page = pdf.addPage([595, 842]);
    const text = (value: string, x: number, y: number, size: number, header = false) =>
      page.drawText(value.replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, " "), { x, y, size, color: ink, font: header ? bold : regular });
    text("Pacote de comprovação", 36, 791, 21, true);
    text(`Pacote ${report.id}   |   Embarcador ${report.embarcadorId}`, 36, 764, 10);
    text(`${report.quantidadeEntregas} entrega(s)   |   Total ${BRL.format(report.valorTotal)}`, 36, 745, 10);
    text("Chave da NF-e", 36, 714, 10, true);
    text("Nota", 307, 714, 10, true);
    text("Importação UTC", 390, 714, 10, true);
    text("Valor", 477, 714, 10, true);
    report.entregas.slice(first, first + ROWS).forEach((entry, row) => {
      const y = 690 - row * 22;
      text(entry.id, 36, y, 9);
      text(entry.numeroNF.slice(0, 13), 307, y, 9);
      text(entry.criadoEm.slice(0, 10), 390, y, 9);
      text(BRL.format(entry.valorTotal), 477, y, 9);
    });
    text(`Página ${pdf.getPageCount()} de ${Math.ceil(report.entregas.length / ROWS)}`, 36, 35, 9);
  }
  return pdf.save();
}

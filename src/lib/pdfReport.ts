import { jsPDF } from 'jspdf';
import { formatCredits, formatCurrencyUSD } from './financialEngine.ts';
import type { CarbonProject } from '../types/carbonflow.ts';

export function downloadProjectForecastPdf(project: CarbonProject): void {
  const forecast = project.confirmedForecast;
  if (!forecast) return;

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 54) {
      doc.addPage();
      y = 48;
    }
  };

  // Header band
  doc.setFillColor(11, 43, 28); // #0B2B1C
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('CarbonFlow', margin, 36);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(167, 243, 208);
  doc.text('Carbon Credit Delivery & Financial Exposure Forecast', margin, 56);

  const dateText = `Forecast Date: ${new Date(forecast.confirmedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })}`;
  doc.setTextColor(229, 231, 235);
  doc.text(dateText, pageWidth - margin, 36, { align: 'right' });

  y = 116;

  // Project identification
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(project.name, margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(75, 85, 99);
  const metaParts = [
    project.projectType || 'Carbon Project',
    project.location || '',
    forecast.buyerName ? `Buyer: ${forecast.buyerName}` : '',
    forecast.deliveryDate ? `Delivery Date: ${forecast.deliveryDate}` : '',
  ].filter(Boolean);
  doc.text(metaParts.join('  ·  '), margin, y);
  y += 24;

  // Four Primary Metrics Grid
  const boxWidth = (contentWidth - 18) / 2;
  const boxHeight = 64;
  const metrics = [
    { label: 'Forecast Credits', value: `${formatCredits(forecast.forecastCredits)} Credits` },
    { label: 'Buyer Commitments', value: `${formatCredits(forecast.buyerCommitments)} Credits` },
    { label: 'Projected Shortfall', value: `${formatCredits(forecast.projectedShortfall)} Credits` },
    { label: 'Contract Value at Risk', value: formatCurrencyUSD(forecast.contractValueAtRisk) },
  ];

  metrics.forEach((m, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = margin + col * (boxWidth + 18);
    const boxY = y + row * (boxHeight + 12);

    doc.setFillColor(247, 248, 245);
    doc.setDrawColor(226, 230, 223);
    doc.roundedRect(x, boxY, boxWidth, boxHeight, 6, 6, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(107, 114, 128);
    doc.text(m.label, x + 14, boxY + 22);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(17, 24, 39);
    doc.text(m.value, x + 14, boxY + 46);
  });

  y += boxHeight * 2 + 34;

  if (forecast.incompleteWarning) {
    ensureSpace(46);
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(245, 158, 11);
    doc.roundedRect(margin, y, contentWidth, 36, 4, 4, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(146, 64, 14);
    const warnLines = doc.splitTextToSize(forecast.incompleteWarning, contentWidth - 20);
    doc.text(warnLines, margin + 10, y + 22);
    y += 50;
  }

  // Issues & Recommended Actions
  ensureSpace(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 43, 28);
  doc.text('Identified Issues & Recommended Actions', margin, y);
  y += 18;

  if (forecast.issues.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(75, 85, 99);
    doc.text('No material compliance or delivery issues were identified.', margin, y);
    y += 24;
  } else {
    for (const issue of forecast.issues) {
      const expLines = doc.splitTextToSize(issue.explanation, contentWidth - 20);
      const actLines = doc.splitTextToSize(`Recommended action: ${issue.recommendedAction}`, contentWidth - 20);
      const cardHeight = 44 + expLines.length * 13 + actLines.length * 13;
      ensureSpace(cardHeight + 10);

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 230, 223);
      doc.roundedRect(margin, y, contentWidth, cardHeight, 5, 5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(17, 24, 39);
      doc.text(issue.title, margin + 12, y + 20);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(75, 85, 99);
      doc.text(expLines, margin + 12, y + 36);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(22, 101, 52);
      doc.text(actLines, margin + 12, y + 38 + expLines.length * 13);

      y += cardHeight + 10;
    }
  }

  // Assumptions & Incomplete Information
  if (forecast.assumptions.length > 0) {
    ensureSpace(60);
    y += 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(11, 43, 28);
    doc.text('Methodology & Supporting Assumptions', margin, y);
    y += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(75, 85, 99);
    for (const assumption of forecast.assumptions) {
      const lines = doc.splitTextToSize(`• ${assumption}`, contentWidth);
      ensureSpace(lines.length * 12 + 4);
      doc.text(lines, margin, y);
      y += lines.length * 12 + 4;
    }
  }

  // Footer disclaimer
  const footerY = pageHeight - 28;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(156, 163, 175);
  doc.text(
    'CarbonFlow provides decision-support forecasting and does not certify projects or guarantee contractual revenue.',
    margin,
    footerY,
  );

  const safeFile = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
  doc.save(`carbonflow-${safeFile}-forecast.pdf`);
}

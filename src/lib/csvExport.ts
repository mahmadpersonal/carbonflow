import type { CarbonProject } from '../types/carbonflow.ts';

function csvEscape(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadPortfolioCsv(projects: CarbonProject[]): void {
  const headers = [
    'Project Name',
    'Project Type',
    'Location',
    'Status',
    'Buyer Name',
    'Delivery Date',
    'Forecast Deliverable Credits',
    'Buyer Commitments',
    'Projected Shortfall',
    'Price Per Credit (USD)',
    'Contract Value at Risk (USD)',
    'Originally Expected Credits',
    'Officially Issued Credits',
    'Estimated Project Costs (USD)',
    'Open Issues Count',
    'Confirmed At',
  ];

  const rows = projects.map((project) => {
    const f = project.confirmedForecast;
    return [
      project.name,
      project.projectType,
      project.location,
      project.status,
      f?.buyerName ?? '',
      f?.deliveryDate ?? '',
      f?.forecastCredits ?? '',
      f?.buyerCommitments ?? '',
      f?.projectedShortfall ?? '',
      f?.contractPricePerCredit ?? '',
      f?.contractValueAtRisk ?? '',
      f?.originallyExpectedCredits ?? '',
      f?.issuedCredits ?? '',
      f?.estimatedProjectCosts ?? '',
      f ? f.issues.length : '',
      f?.confirmedAt ?? '',
    ]
      .map(csvEscape)
      .join(',');
  });

  const csvContent = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `carbonflow-portfolio-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

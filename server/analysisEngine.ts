import OpenAI from 'openai';
import type {
  DocumentCategoryKey,
  ExtractedDraft,
  ManualRevenuePricing,
  ProjectIssue,
  SourceReferenceMap,
} from '../src/types/carbonflow.ts';
import type { ParsedDocumentContent } from './documentParser.ts';

function parseNumericToken(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function findNumberByPatterns(text: string, patterns: RegExp[]): number | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const parsed = parseNumericToken(match[1]);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

function findStringByPatterns(text: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return '';
}

function extractFromRows(
  rows: Record<string, unknown>[] | undefined,
  keyCandidates: string[],
): number | null {
  if (!rows || rows.length === 0) return null;
  for (const row of rows) {
    const entries = Object.entries(row);
    for (const [k, v] of entries) {
      const normalizedKey = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (keyCandidates.some((c) => normalizedKey.includes(c))) {
        const val = typeof v === 'number' ? v : parseNumericToken(String(v ?? ''));
        if (val !== null) return val;
      }
    }
    // Also support key-value style 2-column sheets (Metric | Value)
    if (entries.length >= 2) {
      const label = String(entries[0]?.[1] ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (keyCandidates.some((c) => label.includes(c))) {
        const rawVal = entries[1]?.[1];
        const val = typeof rawVal === 'number' ? rawVal : parseNumericToken(String(rawVal ?? ''));
        if (val !== null) return val;
      }
    }
  }
  return null;
}

function buildComplianceIssues(params: {
  docsByCat: Partial<Record<DocumentCategoryKey, ParsedDocumentContent>>;
  forecastCredits: number | null;
  committedCredits: number | null;
  originallyExpectedCredits: number | null;
  issuedCredits: number | null;
  contractPricePerCredit: number | null;
  deliveryDate: string;
}): ProjectIssue[] {
  const issues: ProjectIssue[] = [];
  const {
    docsByCat,
    forecastCredits,
    committedCredits,
    originallyExpectedCredits,
    issuedCredits,
    contractPricePerCredit,
    deliveryDate,
  } = params;

  if (!docsByCat.projectReports) {
    issues.push({
      id: 'missing-project-report',
      title: 'Missing environmental monitoring report',
      explanation: 'No monitoring report was uploaded under Project Reports to substantiate operational performance.',
      impact: 'Forecast deliverable credits rely on unverified or partial records until monitoring reports are attached.',
      recommendedAction: 'Upload the latest PDF or DOCX environmental monitoring report and re-run analysis.',
      severity: 'high',
    });
  }

  if (!docsByCat.carbonData) {
    issues.push({
      id: 'missing-carbon-data',
      title: 'Missing emission reduction measurement records',
      explanation: 'No XLSX or CSV measurement dataset was provided under Carbon Data.',
      impact: 'Quantitative emission reductions cannot be cross-checked against reported project outcomes.',
      recommendedAction: 'Upload the project carbon measurement spreadsheet to validate credit generation.',
      severity: 'high',
    });
  }

  if (!docsByCat.certificatesEvidence) {
    issues.push({
      id: 'missing-certificates',
      title: 'Missing verification certificates or evidence',
      explanation: 'Supporting verification records or registry certificates have not been provided.',
      impact: 'Credits remain ineligible for formal registry issuance or buyer delivery until verification evidence is confirmed.',
      recommendedAction: 'Obtain and upload third-party verification documentation under Certificates & Evidence.',
      severity: 'high',
    });
  } else {
    const certText = docsByCat.certificatesEvidence.extractedText.toLowerCase();
    if (
      certText.includes('incomplete') ||
      certText.includes('pending') ||
      certText.includes('missing') ||
      certText.includes('expired') ||
      certText.includes('delay')
    ) {
      issues.push({
        id: 'incomplete-verification-records',
        title: 'Incomplete verification records',
        explanation: 'Supporting verification records indicate pending, incomplete, or delayed certification for part of the reported emission reductions.',
        impact: 'Restricts the volume of verified credits available to fulfil buyer delivery obligations on schedule.',
        recommendedAction: 'Obtain the missing verification documentation and submit it for registry review.',
        sourceDocument: docsByCat.certificatesEvidence.fileName,
        severity: 'high',
      });
    }
  }

  if (!docsByCat.buyerAgreements) {
    issues.push({
      id: 'missing-buyer-agreement',
      title: 'Missing signed buyer agreement',
      explanation: 'No customer contract or delivery schedule was uploaded under Buyer Agreements.',
      impact: 'Committed delivery volumes and contractual pricing cannot be verified against executed terms.',
      recommendedAction: 'Upload the executed buyer agreement PDF or DOCX to confirm delivery commitments.',
      severity: 'medium',
    });
  }

  if (forecastCredits !== null && committedCredits !== null && committedCredits > forecastCredits) {
    const shortfall = committedCredits - forecastCredits;
    issues.push({
      id: 'projected-delivery-shortfall',
      title: 'Projected credit delivery shortfall',
      explanation: `Current forecast deliverable volume (${forecastCredits.toLocaleString('en-US')} credits) falls short of buyer commitments (${committedCredits.toLocaleString('en-US')} credits) by ${shortfall.toLocaleString('en-US')} credits.`,
      impact:
        contractPricePerCredit !== null
          ? `Creates contractual revenue exposure of $${(shortfall * contractPricePerCredit).toLocaleString('en-US')} at $${contractPricePerCredit}/credit.`
          : 'Exposes the project to contractual delivery breach or make-good obligations.',
      recommendedAction:
        'Accelerate corrective monitoring actions, secure replacement credits if permitted by contract, or initiate an early buyer delivery schedule adjustment.',
      sourceDocument: docsByCat.buyerAgreements?.fileName || docsByCat.carbonData?.fileName,
      severity: 'high',
    });
  }

  if (
    originallyExpectedCredits !== null &&
    forecastCredits !== null &&
    forecastCredits < originallyExpectedCredits
  ) {
    issues.push({
      id: 'output-below-expectations',
      title: 'Forecast output below initial project expectations',
      explanation: `Forecast deliverable credits (${forecastCredits.toLocaleString('en-US')}) are lower than originally expected (${originallyExpectedCredits.toLocaleString('en-US')}).`,
      impact: 'Reduces project margin and buffer capacity against buyer commitments.',
      recommendedAction: 'Review operational monitoring logs to identify measurement gaps or equipment downtime.',
      sourceDocument: docsByCat.projectReports?.fileName || docsByCat.carbonData?.fileName,
      severity: 'medium',
    });
  }

  if (issuedCredits !== null && forecastCredits !== null && issuedCredits < forecastCredits) {
    issues.push({
      id: 'unissued-forecast-credits',
      title: 'Forecast credits not yet officially issued',
      explanation: `Only ${issuedCredits.toLocaleString('en-US')} credits are currently recorded as officially issued compared with ${forecastCredits.toLocaleString('en-US')} forecast deliverable credits.`,
      impact: 'Remaining credits depend on completing registry issuance before the delivery date.',
      recommendedAction: 'Confirm registry submission milestones and outstanding verification sign-offs.',
      sourceDocument: docsByCat.certificatesEvidence?.fileName,
      severity: 'medium',
    });
  }

  if (docsByCat.buyerAgreements && !deliveryDate) {
    issues.push({
      id: 'missing-delivery-date',
      title: 'Delivery deadline not explicitly confirmed',
      explanation: 'A clear contractual delivery date could not be confirmed from the uploaded buyer agreement.',
      impact: 'Timelines for resolving verification gaps cannot be anchored to a contractual cutoff.',
      recommendedAction: 'Verify and enter the exact contractual delivery deadline during review.',
      sourceDocument: docsByCat.buyerAgreements.fileName,
      severity: 'low',
    });
  }

  return issues;
}

function runDeterministicExtraction(params: {
  docs: ParsedDocumentContent[];
  manualRevenuePricing?: ManualRevenuePricing;
  projectName: string;
  openaiNote?: string;
}): ExtractedDraft {
  const docsByCat: Partial<Record<DocumentCategoryKey, ParsedDocumentContent>> = {};
  for (const d of params.docs) {
    docsByCat[d.category] = d;
  }

  const sourceReferences: SourceReferenceMap = {};
  const uncertaintyNotes: string[] = [];
  if (params.openaiNote) uncertaintyNotes.push(params.openaiNote);

  const carbonDoc = docsByCat.carbonData;
  const reportDoc = docsByCat.projectReports;
  const certDoc = docsByCat.certificatesEvidence;
  const revDoc = docsByCat.revenuePricing;
  const buyerDoc = docsByCat.buyerAgreements;

  // 1. Forecast deliverable credits (prefer Carbon Data -> Project Reports -> Certificates)
  let forecastCredits: number | null = null;
  if (carbonDoc) {
    forecastCredits =
      extractFromRows(carbonDoc.structuredRows, [
        'forecastdeliverablecredits',
        'forecastcredits',
        'deliverablecredits',
        'verifieddeliverable',
        'projectedcredits',
      ]) ??
      findNumberByPatterns(carbonDoc.extractedText, [
        /forecast(?:\s+deliverable)?\s+credits?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
        /deliverable\s+credits?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
        /estimated\s+(?:credit\s+)?generation\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      ]);
    if (forecastCredits !== null) sourceReferences.forecastCredits = carbonDoc.fileName;
  }
  if (forecastCredits === null && reportDoc) {
    forecastCredits = findNumberByPatterns(reportDoc.extractedText, [
      /forecast(?:\s+deliverable)?\s+credits?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /deliverable\s+credits?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /only\s+([0-9][0-9,]*(?:\.[0-9]+)?)\s+credits?\s+(?:are\s+)?(?:currently\s+)?(?:forecast|deliverable)/i,
    ]);
    if (forecastCredits !== null) sourceReferences.forecastCredits = reportDoc.fileName;
  }

  // 2. Buyer Commitments (Buyer Agreements)
  let committedCredits: number | null = null;
  let contractPricePerCredit: number | null = null;
  let deliveryDate = '';
  let buyerName = '';

  if (buyerDoc) {
    committedCredits = findNumberByPatterns(buyerDoc.extractedText, [
      /(?:buyer\s+)?commitment(?:s)?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /committed\s+(?:carbon\s+)?credits?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /contracted\s+(?:volume|quantity|credits?)\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /deliver\s+([0-9][0-9,]*(?:\.[0-9]+)?)\s+(?:verified\s+)?(?:carbon\s+)?credits?/i,
    ]);
    if (committedCredits !== null) sourceReferences.committedCredits = buyerDoc.fileName;

    contractPricePerCredit = findNumberByPatterns(buyerDoc.extractedText, [
      /(?:contractual\s+)?(?:selling\s+)?price(?:\s+per\s+credit)?\s*[:=\-]?\s*\$\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      /\$\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:per\s+credit|\/\s*credit|\/\s*tco2e)/i,
    ]);
    if (contractPricePerCredit !== null) sourceReferences.contractPricePerCredit = buyerDoc.fileName;

    deliveryDate = findStringByPatterns(buyerDoc.extractedText, [
      /delivery\s+date\s*[:=\-]?\s*([A-Za-z0-9,\-\/\s]{4,32})/i,
      /deliver(?:y|ed)?\s+by\s*[:=\-]?\s*([A-Za-z0-9,\-\/\s]{4,32})/i,
    ]);
    if (deliveryDate) sourceReferences.deliveryDate = buyerDoc.fileName;

    buyerName = findStringByPatterns(buyerDoc.extractedText, [
      /buyer(?:\s+name)?\s*[:=\-]?\s*([^\n\r;]{2,80})/i,
      /purchaser\s*[:=\-]?\s*([^\n\r;]{2,80})/i,
    ]);
    if (buyerName) sourceReferences.buyerName = buyerDoc.fileName;
  }

  // 3. Revenue & Pricing (Spreadsheet or Manual Entry)
  let originallyExpectedCredits: number | null = params.manualRevenuePricing?.expectedCredits ?? null;
  let estimatedProjectCosts: number | null = params.manualRevenuePricing?.estimatedProjectCosts ?? null;

  if (revDoc) {
    const revExpected =
      extractFromRows(revDoc.structuredRows, ['expectedcredits', 'expectedcarboncredits', 'targetcredits']) ??
      findNumberByPatterns(revDoc.extractedText, [
        /expected\s+(?:carbon\s+)?credits?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      ]);
    if (revExpected !== null && originallyExpectedCredits === null) {
      originallyExpectedCredits = revExpected;
    }

    const revPrice =
      extractFromRows(revDoc.structuredRows, ['sellingprice', 'expectedprice', 'pricepercredit', 'unitprice']) ??
      findNumberByPatterns(revDoc.extractedText, [
        /(?:expected\s+)?(?:selling\s+)?price(?:\s*\([^)]*\))?\s*[:=\-]?\s*\$?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      ]);
    if (contractPricePerCredit === null && revPrice !== null) {
      contractPricePerCredit = revPrice;
      sourceReferences.contractPricePerCredit = revDoc.fileName;
    }

    const revCosts =
      extractFromRows(revDoc.structuredRows, ['projectcosts', 'estimatedcosts', 'estimatedprojectcosts', 'costs']) ??
      findNumberByPatterns(revDoc.extractedText, [
        /(?:estimated\s+)?project\s+costs?\s*[:=\-]?\s*\$?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
      ]);
    if (revCosts !== null && estimatedProjectCosts === null) {
      estimatedProjectCosts = revCosts;
      sourceReferences.estimatedProjectCosts = revDoc.fileName;
    }
  } else if (params.manualRevenuePricing) {
    if (params.manualRevenuePricing.estimatedProjectCosts !== null) {
      sourceReferences.estimatedProjectCosts = 'Manual Revenue & Pricing entry';
    }
    if (contractPricePerCredit === null && params.manualRevenuePricing.expectedPricePerCredit !== null) {
      contractPricePerCredit = params.manualRevenuePricing.expectedPricePerCredit;
      sourceReferences.contractPricePerCredit = 'Manual Revenue & Pricing entry';
    }
  }

  // 4. Certificates & Issued Credits
  let issuedCredits: number | null = null;
  if (certDoc) {
    issuedCredits = findNumberByPatterns(certDoc.extractedText, [
      /(?:officially\s+)?(?:issued|verified)\s+credits?\s*[:=\-]?\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
    ]);
  }

  if (forecastCredits === null) {
    uncertaintyNotes.push('Forecast deliverable credits could not be confirmed automatically. Please enter or verify during review.');
  }
  if (committedCredits === null) {
    uncertaintyNotes.push('Buyer commitment quantity could not be confirmed automatically. Please enter or verify during review.');
  }
  if (contractPricePerCredit === null) {
    uncertaintyNotes.push('Contractual price per credit was not explicitly confirmed.');
  }
  if (certDoc?.imageDataUrl && !params.openaiNote) {
    uncertaintyNotes.push('An image certificate was attached; connect OpenAI in Settings for automated image OCR.');
  }

  const issues = buildComplianceIssues({
    docsByCat,
    forecastCredits,
    committedCredits,
    originallyExpectedCredits,
    issuedCredits,
    contractPricePerCredit,
    deliveryDate,
  });

  return {
    forecastCredits,
    committedCredits,
    contractPricePerCredit,
    deliveryDate: deliveryDate.slice(0, 60),
    estimatedProjectCosts,
    originallyExpectedCredits,
    issuedCredits,
    buyerName: buyerName.slice(0, 100),
    extractionEngine: 'deterministic',
    uncertaintyNotes,
    sourceReferences,
    issues,
    analyzedAt: new Date().toISOString(),
  };
}

export async function analyzeProjectDocuments(params: {
  projectName: string;
  docs: ParsedDocumentContent[];
  manualRevenuePricing?: ManualRevenuePricing;
  openaiApiKey?: string;
  openaiModel?: string;
}): Promise<ExtractedDraft> {
  const { projectName, docs, manualRevenuePricing, openaiApiKey, openaiModel } = params;

  if (!openaiApiKey) {
    return runDeterministicExtraction({
      docs,
      manualRevenuePricing,
      projectName,
      openaiNote:
        docs.some((d) => Boolean(d.imageDataUrl))
          ? 'Image-based certificates require an active OpenAI connection in Settings for automated visual reading.'
          : undefined,
    });
  }

  const client = new OpenAI({ apiKey: openaiApiKey });
  const model = openaiModel || 'gpt-4o-mini';

  const documentSections = docs.map((d) => ({
    category: d.category,
    fileName: d.fileName,
    contentPreview: d.extractedText.slice(0, 18000),
  }));

  const userContent: OpenAI.Chat.Completions.ChatCompletionContentPart[] = [
    {
      type: 'text',
      text: `You are an expert carbon credit compliance and contract analyst.
Analyze the following project records for "${projectName}".

STRICT RULES:
1. Extract ONLY figures explicitly supported by the documents or manual revenue/pricing entry. NEVER invent or guess numbers. If a figure is absent or ambiguous, return null.
2. Distinguish carefully between:
   - forecastCredits: currently forecast deliverable carbon credits
   - committedCredits: contractually committed buyer credits
   - originallyExpectedCredits: originally expected credits from commercial projections
   - issuedCredits: officially issued or verified credits on certificates
3. Do NOT invent issue-specific dollar amounts unless directly calculated from stated unit prices.
4. Identify compliance gaps, missing categories, verification delays, or cross-document discrepancies in "issues".

Manual Revenue & Pricing Entry:
${JSON.stringify(manualRevenuePricing ?? null)}

Uploaded Documents:
${JSON.stringify(documentSections, null, 2)}

Return strict JSON matching this exact shape:
{
  "forecastCredits": number | null,
  "committedCredits": number | null,
  "contractPricePerCredit": number | null,
  "deliveryDate": string,
  "estimatedProjectCosts": number | null,
  "originallyExpectedCredits": number | null,
  "issuedCredits": number | null,
  "buyerName": string,
  "uncertaintyNotes": string[],
  "sourceReferences": {
    "forecastCredits": string,
    "committedCredits": string,
    "contractPricePerCredit": string,
    "deliveryDate": string,
    "estimatedProjectCosts": string,
    "buyerName": string
  },
  "issues": [
    {
      "id": string,
      "title": string,
      "explanation": string,
      "impact": string,
      "recommendedAction": string,
      "sourceDocument": string,
      "severity": "high" | "medium" | "low"
    }
  ]
}`,
    },
  ];

  for (const d of docs) {
    if (d.imageDataUrl) {
      userContent.push({
        type: 'image_url',
        image_url: { url: d.imageDataUrl },
      });
    }
  }

  const completion = await client.chat.completions.create({
    model,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: 'You extract structured carbon credit compliance and contract figures accurately in JSON without inventing missing values.',
      },
      {
        role: 'user',
        content: userContent,
      },
    ],
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) {
    throw new Error('OpenAI returned an empty analysis response.');
  }

  const parsed = JSON.parse(raw) as Partial<ExtractedDraft>;
  const docsByCat: Partial<Record<DocumentCategoryKey, ParsedDocumentContent>> = {};
  for (const d of docs) docsByCat[d.category] = d;

  const toNullableNum = (v: unknown): number | null => {
    if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, v);
    return null;
  };

  const forecastCredits = toNullableNum(parsed.forecastCredits);
  const committedCredits = toNullableNum(parsed.committedCredits);
  const contractPricePerCredit =
    toNullableNum(parsed.contractPricePerCredit) ??
    toNullableNum(manualRevenuePricing?.expectedPricePerCredit);
  const estimatedProjectCosts =
    toNullableNum(parsed.estimatedProjectCosts) ??
    toNullableNum(manualRevenuePricing?.estimatedProjectCosts);
  const originallyExpectedCredits =
    toNullableNum(parsed.originallyExpectedCredits) ??
    toNullableNum(manualRevenuePricing?.expectedCredits);
  const issuedCredits = toNullableNum(parsed.issuedCredits);

  const aiIssues: ProjectIssue[] = Array.isArray(parsed.issues)
    ? parsed.issues.slice(0, 12).map((issue, idx) => ({
        id: typeof issue.id === 'string' && issue.id ? issue.id : `issue-${idx + 1}`,
        title: String(issue.title || 'Compliance review item').slice(0, 140),
        explanation: String(issue.explanation || '').slice(0, 400),
        impact: String(issue.impact || '').slice(0, 300),
        recommendedAction: String(issue.recommendedAction || '').slice(0, 300),
        sourceDocument: typeof issue.sourceDocument === 'string' ? issue.sourceDocument : undefined,
        severity:
          issue.severity === 'high' || issue.severity === 'medium' || issue.severity === 'low'
            ? issue.severity
            : 'medium',
      }))
    : [];

  // Ensure deterministic checks for missing categories are also surfaced
  const deterministicChecks = buildComplianceIssues({
    docsByCat,
    forecastCredits,
    committedCredits,
    originallyExpectedCredits,
    issuedCredits,
    contractPricePerCredit,
    deliveryDate: typeof parsed.deliveryDate === 'string' ? parsed.deliveryDate : '',
  });

  const mergedIssues = [...aiIssues];
  for (const det of deterministicChecks) {
    if (!mergedIssues.some((m) => m.title.toLowerCase() === det.title.toLowerCase())) {
      mergedIssues.push(det);
    }
  }

  return {
    forecastCredits,
    committedCredits,
    contractPricePerCredit,
    deliveryDate: typeof parsed.deliveryDate === 'string' ? parsed.deliveryDate.slice(0, 60) : '',
    estimatedProjectCosts,
    originallyExpectedCredits,
    issuedCredits,
    buyerName: typeof parsed.buyerName === 'string' ? parsed.buyerName.slice(0, 100) : '',
    extractionEngine: 'openai',
    uncertaintyNotes: Array.isArray(parsed.uncertaintyNotes)
      ? parsed.uncertaintyNotes.map((s) => String(s).slice(0, 250))
      : [],
    sourceReferences: parsed.sourceReferences ?? {},
    issues: mergedIssues,
    analyzedAt: new Date().toISOString(),
  };
}

import OpenAI from 'openai';
import type {
  DocumentCategoryKey,
  ExtractedDraft,
  ManualRevenuePricing,
  ProjectIssue,
} from '../src/types/carbonflow.ts';
import {
  buildComplianceIssues,
  normalizeOpenAIModel,
  runDeterministicExtraction,
  type ParsedDocumentContent,
} from '../src/lib/deterministicAnalysis.ts';

async function createCompletionWithModelFallback(
  client: OpenAI,
  requestedModel: string,
  userContent: OpenAI.Chat.Completions.ChatCompletionContentPart[],
) {
  const payload = {
    temperature: 0,
    response_format: { type: 'json_object' as const },
    messages: [
      {
        role: 'system' as const,
        content:
          'You extract structured carbon credit compliance and contract figures accurately in JSON without inventing missing values.',
      },
      {
        role: 'user' as const,
        content: userContent,
      },
    ],
  };

  try {
    return await client.chat.completions.create({
      ...payload,
      model: requestedModel,
    });
  } catch (err) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? (err as { status?: number }).status
        : undefined;
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: string }).code || '')
        : '';
    const message = err instanceof Error ? err.message.toLowerCase() : '';
    const isModelUnavailable =
      status === 404 ||
      code === 'model_not_found' ||
      message.includes('model_not_found') ||
      message.includes('does not exist');

    if (requestedModel === 'gpt-luna' && isModelUnavailable) {
      return await client.chat.completions.create({
        ...payload,
        model: 'gpt-4o',
      });
    }
    throw err;
  }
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
      openaiNote: docs.some((d) => Boolean(d.imageDataUrl))
        ? 'Image-based certificates require an active OpenAI connection in Settings for automated visual reading.'
        : undefined,
    });
  }

  const client = new OpenAI({ apiKey: openaiApiKey });
  const model = normalizeOpenAIModel(openaiModel);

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

  const completion = await createCompletionWithModelFallback(client, model, userContent);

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

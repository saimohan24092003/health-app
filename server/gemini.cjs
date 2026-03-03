const OpenAI = require('openai');
const fs = require('fs');
const path = require('path');
const pdfParse = require('pdf-parse');

// ===================== PDF TEXT CLEANING =====================
// Fixes garbled PDF encoding artifacts (e.g., &7&,&2&0&8 → 7,208)

function cleanPdfText(text) {
  if (!text) return '';

  let cleaned = text;

  // Fix common PDF encoding: characters wrapped in & signs (e.g., &7&,&2&0&8)
  // Pattern: if we see &X& where X is 1-2 chars repeatedly, strip all & signs
  if ((text.match(/&\w/g) || []).length > 5) {
    cleaned = cleaned.replace(/&/g, '');
  }

  // Fix ligature replacements (common in PDFs)
  cleaned = cleaned
    .replace(/\uFB00/g, 'ff')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/\uFB03/g, 'ffi')
    .replace(/\uFB04/g, 'ffl');

  // Remove non-printable/control characters except newlines and tabs
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  // Collapse excessive whitespace but preserve newlines for structure
  cleaned = cleaned.replace(/[ \t]{2,}/g, ' ');
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');

  return cleaned.trim();
}

async function extractPDFText(buffer) {
  try {
    const data = await pdfParse(buffer);
    const rawText = (data.text || '').trim();
    const cleanedText = cleanPdfText(rawText);
    console.log(`[PDF] Raw: ${rawText.length} chars → Cleaned: ${cleanedText.length} chars`);
    return cleanedText;
  } catch (err) {
    console.error('[pdf-parse] extraction error:', err.message);
    return '';
  }
}

// ===================== AI PROMPT =====================

const ANALYSIS_PROMPT = `You are an expert medical lab report analyzer. Analyze the provided health test report carefully and extract all biomarker data.

IMPORTANT - Data Accuracy Rules:
1. ONLY extract data ACTUALLY written in the report. NEVER guess or fabricate values.
2. Parse complex table structures correctly. Double-check values and units.
3. If the text has encoding artifacts (extra characters between numbers), interpret the actual numerical values.
4. If no medical results are present, return an empty "results" array.
5. Return ONLY valid JSON — no markdown code fences, no explanation text.

For each biomarker/test found, extract:
- name: Test/biomarker name (e.g., "HbA1c", "Total Cholesterol", "WBC Count")
- value: Exact measured value with units (e.g., "6.2%", "220 mg/dL", "7,200 /μL")
- normalRange: Reference range if shown (e.g., "4.0-5.6%"). Use "N/A" if not present.
- status: Exactly one of: "danger" (critically abnormal), "warning" (borderline), or "normal" (healthy)
- recommendation: Specific, actionable medical recommendation for this result
- followUp: When to follow up (e.g., "Retest in 3 months", "See doctor within 1 week")
- followUpDays: Integer number of days until recommended retest
- urgency: One of "critical", "high", "medium", "low"

Output format (strict JSON only):
{
  "patientName": "Name if found in report, else null",
  "reportDate": "Date if found, else null",
  "labName": "Lab/Hospital name if found, else null",
  "results": [
    {
      "name": "Test Name",
      "value": "measured value with units",
      "normalRange": "reference range",
      "status": "danger|warning|normal",
      "recommendation": "specific actionable advice",
      "followUp": "when to retest or see doctor",
      "followUpDays": 90,
      "urgency": "critical|high|medium|low"
    }
  ],
  "overallSummary": "Brief overall health assessment based only on observed results"
}`;

// ===================== JSON PARSING =====================

function parseAndValidateJSON(text) {
  let cleaned = text.trim();

  // Strip markdown code fences if present
  if (cleaned.startsWith('```json')) cleaned = cleaned.replace(/^```json\s*\n?/, '');
  else if (cleaned.startsWith('```')) cleaned = cleaned.replace(/^```\s*\n?/, '');
  if (cleaned.endsWith('```')) cleaned = cleaned.replace(/\n?```$/, '');
  cleaned = cleaned.trim();

  const parsed = JSON.parse(cleaned);

  if (!parsed.results || !Array.isArray(parsed.results)) {
    throw new Error('Invalid response structure: missing results array');
  }

  // Validate and sanitize each result row
  parsed.results = parsed.results.map(r => ({
    name: String(r.name || 'Unknown').trim(),
    value: String(r.value || 'N/A').trim(),
    normalRange: String(r.normalRange || 'N/A').trim(),
    status: ['danger', 'warning', 'normal'].includes(r.status) ? r.status : 'normal',
    recommendation: String(r.recommendation || 'Consult your doctor').trim(),
    followUp: String(r.followUp || 'Regular checkup').trim(),
    followUpDays: parseInt(r.followUpDays) || 180,
    urgency: ['critical', 'high', 'medium', 'low'].includes(r.urgency) ? r.urgency : 'low'
  }));

  return parsed;
}

// ===================== OPENAI CLIENT =====================

function getOpenAIClient() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey.includes('YOUR_OPENAI')) {
    throw new Error('OPENAI_API_KEY is not configured in your .env file.');
  }
  return new OpenAI({ apiKey });
}

// ===================== ANALYSIS FUNCTIONS =====================

async function analyzeImageWithOpenAI(client, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg';
  const base64 = fs.readFileSync(filePath).toString('base64');

  console.log(`[OpenAI] Analyzing image via GPT-4o vision (${mimeType})...`);
  const response = await client.chat.completions.create({
    model: 'gpt-4o',
    max_tokens: 4096,
    messages: [
      {
        role: 'user',
        content: [
          {
            type: 'image_url',
            image_url: {
              url: `data:${mimeType};base64,${base64}`,
              detail: 'high'
            }
          },
          { type: 'text', text: ANALYSIS_PROMPT }
        ]
      }
    ],
    response_format: { type: 'json_object' }
  });

  return response.choices[0].message.content;
}

async function analyzePDFWithOpenAI(client, filePath) {
  const buffer = fs.readFileSync(filePath);
  const pdfText = await extractPDFText(buffer);

  console.log(`[OpenAI] Extracted ${pdfText.length} chars from PDF (cleaned)`);

  if (!pdfText || pdfText.length < 30) {
    throw new Error(
      'This PDF appears to be a scanned document with no extractable text. ' +
      'Please upload a JPEG/PNG screenshot of your lab report instead, ' +
      'or use a digital PDF directly exported from lab software.'
    );
  }

  // Log a preview of the cleaned PDF text for debugging
  console.log('[PDF Preview]:', pdfText.substring(0, 300));

  console.log('[OpenAI] Analyzing cleaned PDF text via gpt-4o...');
  const response = await client.chat.completions.create({
    model: 'gpt-4o',
    max_tokens: 4096,
    messages: [
      {
        role: 'system',
        content: 'You are an expert medical lab report analyzer. Output strictly in JSON format. The text may have come from a PDF and might have minor formatting artifacts — interpret numerical values correctly.'
      },
      {
        role: 'user',
        content: `${ANALYSIS_PROMPT}\n\n--- HEALTH REPORT TEXT (extracted from PDF) ---\n${pdfText.substring(0, 14000)}`
      }
    ],
    response_format: { type: 'json_object' }
  });

  return response.choices[0].message.content;
}

async function analyzeReport(filePath) {
  const client = getOpenAIClient();
  const ext = path.extname(filePath).toLowerCase();
  const filename = path.basename(filePath);

  console.log(`[OpenAI] Processing: ${filename} (${ext})`);

  let responseText;

  if (ext === '.pdf') {
    responseText = await analyzePDFWithOpenAI(client, filePath);
  } else if (['.jpg', '.jpeg', '.png'].includes(ext)) {
    responseText = await analyzeImageWithOpenAI(client, filePath);
  } else {
    throw new Error(`Unsupported file type: ${ext}. Please upload PDF, JPG, or PNG.`);
  }

  console.log(`[OpenAI] Response received (${responseText.length} chars)`);

  try {
    return parseAndValidateJSON(responseText);
  } catch (parseError) {
    console.error('[OpenAI] Parse error:', parseError.message);
    throw new Error('Failed to parse AI response. The report may not contain readable medical data.');
  }
}

module.exports = { analyzeReport };

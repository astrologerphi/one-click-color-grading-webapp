import {
  HSL_BAND_KEYS,
  clampGradeParams,
  type GeminiGradeResult,
  type RawPhotoMeta,
} from '../types/grading';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export const PRESET_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.1-pro-preview',
  'gemini-2.5-flash',
];

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const SYSTEM_INSTRUCTION = `You are a master photographic colorist specializing in Sony Alpha (ILCE-7CM2 / A7C II) RAW photo grading.
Analyze the target photograph carefully (exposure, dynamic range, white balance, skin tones, sky, foliage, shadow depth, highlight headroom).
When a reference image is also provided, study its color palette, tonal curve, matte shadow lift, highlight tint, contrast, and saturation distribution, and adapt those aesthetic qualities naturally to the target photo (without blindly overexposing or clipping).

Return ONLY valid JSON matching the requested schema with realistic, tasteful, cinematic grading parameters within the exact bounds:
- exposure: -3.0 to 3.0 EV (usually -1.2 to +1.2 unless badly under/overexposed)
- contrast: -100 to 100
- highlights: -100 to 100 (negative recovers bright skies/highlights)
- shadows: -100 to 100 (positive lifts shadow detail)
- whites: -100 to 100
- blacks: -100 to 100
- temperature: -100 to 100 (negative cool blue, positive warm amber)
- tint: -100 to 100 (negative green, positive magenta)
- vibrance: -100 to 100
- saturation: -100 to 100 (-100 for black & white)
- curveBlack: 0 to 40 (matte faded black lift; 0 = deep black, 10-24 = analog film fade)
- curveShadows: -30 to 30
- curveMidtones: -30 to 30
- curveHighlights: -30 to 30
- curveWhite: 215 to 255 (lower values roll off bright highlights softly)
- shadowsHue: 0 to 360 (degrees, e.g. 195-225 teal/cyan/blue)
- shadowsSat: 0 to 100 (keep subtle, typically 0-35)
- midtonesHue: 0 to 360
- midtonesSat: 0 to 100 (keep subtle, typically 0-25)
- highlightsHue: 0 to 360 (e.g. 30-55 warm amber/gold)
- highlightsSat: 0 to 100 (keep subtle, typically 0-35)
- colorBalance: -100 to 100 (shifts split tone toward shadows or highlights)
- hsl.{red,orange,yellow,green,aqua,blue,purple,magenta}: each has hue (-50..50), sat (-100..100), lum (-100..100)
- clarity: -100 to 100
- vignette: -100 to 100 (negative darkens corners)
- grain: 0 to 100 (subtle film grain 0-35)`;

const HSL_BAND_SCHEMA = {
  type: 'OBJECT',
  properties: {
    hue: { type: 'NUMBER', description: 'Hue shift from -50 to 50 degrees' },
    sat: { type: 'NUMBER', description: 'Saturation shift from -100 to 100' },
    lum: { type: 'NUMBER', description: 'Luminance shift from -100 to 100' },
  },
  required: ['hue', 'sat', 'lum'],
};

const GRADE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    lookName: {
      type: 'STRING',
      description: 'Evocative 2-4 word title for this color grade (e.g. "Kyoto Amber Film").',
    },
    reasoning: {
      type: 'STRING',
      description: 'Concise 1-2 sentence explanation of the tonal and color choices.',
    },
    params: {
      type: 'OBJECT',
      properties: {
        exposure: { type: 'NUMBER' },
        contrast: { type: 'NUMBER' },
        highlights: { type: 'NUMBER' },
        shadows: { type: 'NUMBER' },
        whites: { type: 'NUMBER' },
        blacks: { type: 'NUMBER' },
        temperature: { type: 'NUMBER' },
        tint: { type: 'NUMBER' },
        vibrance: { type: 'NUMBER' },
        saturation: { type: 'NUMBER' },
        curveBlack: { type: 'NUMBER' },
        curveShadows: { type: 'NUMBER' },
        curveMidtones: { type: 'NUMBER' },
        curveHighlights: { type: 'NUMBER' },
        curveWhite: { type: 'NUMBER' },
        shadowsHue: { type: 'NUMBER' },
        shadowsSat: { type: 'NUMBER' },
        midtonesHue: { type: 'NUMBER' },
        midtonesSat: { type: 'NUMBER' },
        highlightsHue: { type: 'NUMBER' },
        highlightsSat: { type: 'NUMBER' },
        colorBalance: { type: 'NUMBER' },
        hsl: {
          type: 'OBJECT',
          properties: Object.fromEntries(HSL_BAND_KEYS.map((key) => [key, HSL_BAND_SCHEMA])),
          required: HSL_BAND_KEYS,
        },
        clarity: { type: 'NUMBER' },
        vignette: { type: 'NUMBER' },
        grain: { type: 'NUMBER' },
      },
      required: [
        'exposure',
        'contrast',
        'highlights',
        'shadows',
        'whites',
        'blacks',
        'temperature',
        'tint',
        'vibrance',
        'saturation',
        'curveBlack',
        'curveShadows',
        'curveMidtones',
        'curveHighlights',
        'curveWhite',
        'shadowsHue',
        'shadowsSat',
        'midtonesHue',
        'midtonesSat',
        'highlightsHue',
        'highlightsSat',
        'colorBalance',
        'hsl',
        'clarity',
        'vignette',
        'grain',
      ],
    },
  },
  required: ['lookName', 'reasoning', 'params'],
};

export interface GeminiGradeRequest {
  apiKey: string;
  model: string;
  targetJpegBase64: string;
  referenceJpegBase64?: string | null;
  referenceName?: string;
  prompt: string;
  photoMeta?: RawPhotoMeta | null;
}

export function parseGeminiGradeJson(rawText: string): GeminiGradeResult {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    throw new Error('Gemini returned invalid JSON. Try again or switch to a different model.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Gemini response did not contain a valid grading object.');
  }

  const obj = parsed as Record<string, unknown>;
  const lookName =
    typeof obj.lookName === 'string' && obj.lookName.trim()
      ? obj.lookName.trim().slice(0, 64)
      : 'AI Custom Look';
  const reasoning =
    typeof obj.reasoning === 'string' && obj.reasoning.trim()
      ? obj.reasoning.trim().slice(0, 420)
      : 'Balanced exposure, tonal curve, and color palette tailored to the image.';
  const rawParams =
    obj.params && typeof obj.params === 'object'
      ? (obj.params as Partial<Record<string, unknown>>)
      : (obj as Partial<Record<string, unknown>>);

  return {
    lookName,
    reasoning,
    params: clampGradeParams(rawParams),
  };
}

export async function listGeminiModels(apiKey: string): Promise<string[]> {
  const key = apiKey.trim();
  if (!key) throw new Error('Enter your Gemini API key first.');

  const res = await fetch(`${API_BASE}?key=${encodeURIComponent(key)}`);
  if (!res.ok) {
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw new Error('Invalid or unauthorized Gemini API key.');
    }
    throw new Error(`Failed to fetch models (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    models?: Array<{
      name?: string;
      supportedGenerationMethods?: string[];
    }>;
  };

  const models = (data.models ?? [])
    .filter(
      (m) =>
        m.name &&
        m.name.includes('gemini') &&
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent')
    )
    .map((m) => m.name!.replace(/^models\//, ''))
    .filter((name) => !name.includes('embedding') && !name.includes('imagen') && !name.includes('tts'));

  return Array.from(new Set(models)).sort((a, b) => b.localeCompare(a));
}

export async function requestColorGrade(req: GeminiGradeRequest): Promise<GeminiGradeResult> {
  const apiKey = req.apiKey.trim();
  if (!apiKey) {
    throw new Error('Gemini API key is missing. Open Settings to configure it.');
  }

  const model = req.model.trim() || DEFAULT_GEMINI_MODEL;
  const userPrompt = req.prompt.trim();
  const hasRef = Boolean(req.referenceJpegBase64);

  const metaLines: string[] = [];
  if (req.photoMeta) {
    metaLines.push(`Camera: ${req.photoMeta.camera}`);
    metaLines.push(`Resolution: ${req.photoMeta.width}x${req.photoMeta.height}`);
    if (req.photoMeta.iso) metaLines.push(`ISO: ${req.photoMeta.iso}`);
    if (req.photoMeta.aperture) metaLines.push(`Aperture: ${req.photoMeta.aperture}`);
    if (req.photoMeta.shutter) metaLines.push(`Shutter: ${req.photoMeta.shutter}`);
    if (req.photoMeta.focalLength) metaLines.push(`Focal Length: ${req.photoMeta.focalLength}`);
  }

  const promptParts: string[] = [
    'Target photo (image 1) requires a tailored color grade.',
    metaLines.length ? `EXIF Context: ${metaLines.join(' · ')}` : '',
    hasRef
      ? `Style reference photo (image 2${req.referenceName ? `: "${req.referenceName}"` : ''}) is attached. Match its color palette, contrast, shadow/highlight mood, and film feel while keeping the target photo well-exposed and natural.`
      : '',
    userPrompt
      ? `User creative direction: "${userPrompt}"`
      : hasRef
        ? 'No extra text prompt was provided. Derive the complete color grade faithfully from the style reference image.'
        : 'Create a refined, balanced, cinematic editorial color grade that brings out the best dynamic range and natural color of this photograph.',
  ].filter(Boolean);

  const parts: Array<Record<string, unknown>> = [
    { text: promptParts.join('\n\n') },
    {
      inlineData: {
        mimeType: 'image/jpeg',
        data: req.targetJpegBase64,
      },
    },
  ];

  if (req.referenceJpegBase64) {
    parts.push({
      inlineData: {
        mimeType: 'image/jpeg',
        data: req.referenceJpegBase64,
      },
    });
  }

  const url = `${API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_INSTRUCTION }],
        },
        contents: [
          {
            role: 'user',
            parts,
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: GRADE_RESPONSE_SCHEMA,
          temperature: 0.4,
        },
      }),
    });
  } catch (err) {
    throw new Error(
      `Network error reaching Gemini API: ${err instanceof Error ? err.message : 'Check your connection.'}`
    );
  }

  if (!res.ok) {
    let detail = '';
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      detail = errBody.error?.message ?? '';
    } catch {
      // ignore body parse failure
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      throw new Error(detail || 'Invalid Gemini API key or unauthorized request.');
    }
    if (res.status === 404) {
      throw new Error(
        `Model "${model}" was not found or is unavailable. Open Settings and click Fetch Models to pick an active model.`
      );
    }
    if (res.status === 429) {
      throw new Error('Gemini API rate limit exceeded. Please wait a moment and try again.');
    }
    throw new Error(detail || `Gemini API error (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      finishReason?: string;
    }>;
    promptFeedback?: { blockReason?: string };
  };

  const candidate = data.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text ?? '').join('').trim() ?? '';

  if (!text) {
    const reason = data.promptFeedback?.blockReason || candidate?.finishReason || 'unknown';
    throw new Error(`Gemini returned an empty response (reason: ${reason}).`);
  }

  return parseGeminiGradeJson(text);
}

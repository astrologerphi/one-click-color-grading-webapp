import { describe, expect, it } from 'vitest';
import { parseGeminiGradeJson } from '../geminiClient';
import { DEFAULT_GRADE_PARAMS } from '../../types/grading';

describe('geminiClient parseGeminiGradeJson', () => {
  it('parses valid structured JSON and clamps out-of-range parameters', () => {
    const raw = JSON.stringify({
      lookName: 'Kyoto Sunset',
      reasoning: 'Warm golden highlights with soft teal shadows.',
      params: {
        exposure: 9.5,
        contrast: -200,
        temperature: 42,
        curveBlack: 99,
        curveWhite: 120,
        shadowsHue: 400,
        shadowsSat: 150,
        hsl: {
          orange: { hue: 120, sat: 40, lum: 15 },
        },
      },
    });

    const result = parseGeminiGradeJson(raw);
    expect(result.lookName).toBe('Kyoto Sunset');
    expect(result.reasoning).toBe('Warm golden highlights with soft teal shadows.');
    expect(result.params.exposure).toBe(3);
    expect(result.params.contrast).toBe(-100);
    expect(result.params.temperature).toBe(42);
    expect(result.params.curveBlack).toBe(40);
    expect(result.params.curveWhite).toBe(215);
    expect(result.params.shadowsHue).toBe(40);
    expect(result.params.shadowsSat).toBe(100);
    expect(result.params.hsl.orange.hue).toBe(50);
    expect(result.params.hsl.orange.sat).toBe(40);
    expect(result.params.hsl.blue.hue).toBe(0);
  });

  it('handles markdown-fenced JSON responses and missing optional fields gracefully', () => {
    const raw = '```json\n{"params": {"exposure": 0.4}}\n```';
    const result = parseGeminiGradeJson(raw);
    expect(result.lookName).toBe('AI Custom Look');
    expect(result.params.exposure).toBe(0.4);
    expect(result.params.contrast).toBe(DEFAULT_GRADE_PARAMS.contrast);
  });

  it('throws on invalid JSON text', () => {
    expect(() => parseGeminiGradeJson('not json at all')).toThrow(/invalid JSON/i);
  });
});

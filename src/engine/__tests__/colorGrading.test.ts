import { describe, expect, it } from 'vitest';
import {
  applyColorGrade,
  buildToneCurveLut,
  downsampleLinearRgb,
  linearToSrgb,
  srgbToLinear,
} from '../colorGrading';
import { DEFAULT_GRADE_PARAMS, cloneGradeParams } from '../../types/grading';

function makeSolidLinear(w: number, h: number, r: number, g: number, b: number): Float32Array {
  const buf = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    buf[i * 3] = r;
    buf[i * 3 + 1] = g;
    buf[i * 3 + 2] = b;
  }
  return buf;
}

describe('colorGrading engine', () => {
  it('round-trips sRGB and linear conversion accurately', () => {
    for (const v of [0, 0.1, 0.25, 0.5, 0.75, 1]) {
      const lin = srgbToLinear(v);
      const back = linearToSrgb(lin);
      expect(back).toBeCloseTo(v, 3);
    }
  });

  it('preserves image when strength is 0 (identity)', () => {
    const src = makeSolidLinear(8, 8, 0.2, 0.35, 0.5);
    const params = cloneGradeParams(DEFAULT_GRADE_PARAMS);
    params.exposure = 1.5;
    params.temperature = 60;
    params.saturation = -100;
    const { rgba } = applyColorGrade(src, 8, 8, params, 0);
    const expectedR = Math.round(linearToSrgb(0.2) * 255);
    const expectedG = Math.round(linearToSrgb(0.35) * 255);
    const expectedB = Math.round(linearToSrgb(0.5) * 255);
    expect(rgba[0]).toBe(expectedR);
    expect(rgba[1]).toBe(expectedG);
    expect(rgba[2]).toBe(expectedB);
    expect(rgba[3]).toBe(255);
  });

  it('increases brightness with positive exposure EV', () => {
    const src = makeSolidLinear(4, 4, 0.18, 0.18, 0.18);
    const base = applyColorGrade(src, 4, 4, DEFAULT_GRADE_PARAMS, 1);
    const brightParams = cloneGradeParams(DEFAULT_GRADE_PARAMS);
    brightParams.exposure = 1.0;
    const bright = applyColorGrade(src, 4, 4, brightParams, 1);
    expect(bright.rgba[0]).toBeGreaterThan(base.rgba[0] + 25);
  });

  it('warms image with positive temperature and cools with negative temperature', () => {
    const src = makeSolidLinear(4, 4, 0.25, 0.25, 0.25);
    const warmParams = cloneGradeParams(DEFAULT_GRADE_PARAMS);
    warmParams.temperature = 70;
    const coolParams = cloneGradeParams(DEFAULT_GRADE_PARAMS);
    coolParams.temperature = -70;

    const warm = applyColorGrade(src, 4, 4, warmParams, 1);
    const cool = applyColorGrade(src, 4, 4, coolParams, 1);

    expect(warm.rgba[0]).toBeGreaterThan(warm.rgba[2]);
    expect(cool.rgba[2]).toBeGreaterThan(cool.rgba[0]);
  });

  it('desaturates to neutral grayscale when saturation is -100', () => {
    const src = makeSolidLinear(4, 4, 0.6, 0.15, 0.08);
    const bw = cloneGradeParams(DEFAULT_GRADE_PARAMS);
    bw.saturation = -100;
    const { rgba } = applyColorGrade(src, 4, 4, bw, 1);
    expect(Math.abs(rgba[0] - rgba[1])).toBeLessThanOrEqual(1);
    expect(Math.abs(rgba[1] - rgba[2])).toBeLessThanOrEqual(1);
  });

  it('lifts blacks and rolls off whites via 5-point tone curve LUT', () => {
    const params = cloneGradeParams(DEFAULT_GRADE_PARAMS);
    params.curveBlack = 25;
    params.curveWhite = 230;
    const lut = buildToneCurveLut(params);
    expect(lut[0]).toBeCloseTo(25 / 255, 2);
    expect(lut[lut.length - 1]).toBeCloseTo(230 / 255, 2);
    // Monotonicity check
    for (let i = 1; i < lut.length; i++) {
      expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1] - 1e-5);
    }
  });

  it('applies deterministic film grain (no flicker across calls)', () => {
    const src = makeSolidLinear(16, 16, 0.25, 0.25, 0.25);
    const params = cloneGradeParams(DEFAULT_GRADE_PARAMS);
    params.grain = 45;
    const a = applyColorGrade(src, 16, 16, params, 1);
    const b = applyColorGrade(src, 16, 16, params, 1);
    expect(a.rgba).toEqual(b.rgba);
  });

  it('downsamples linear RGB cleanly using area averaging', () => {
    const src = makeSolidLinear(100, 50, 0.3, 0.4, 0.5);
    const ds = downsampleLinearRgb(src, 100, 50, 20);
    expect(ds.width).toBe(20);
    expect(ds.height).toBe(10);
    expect(ds.data[0]).toBeCloseTo(0.3, 3);
    expect(ds.data[1]).toBeCloseTo(0.4, 3);
    expect(ds.data[2]).toBeCloseTo(0.5, 3);
  });

  it('computes accurate histogram totals', () => {
    const src = makeSolidLinear(10, 10, 0.2, 0.3, 0.4);
    const { histogram } = applyColorGrade(src, 10, 10, DEFAULT_GRADE_PARAMS, 1);
    const sum = histogram.luma.reduce((acc, v) => acc + v, 0);
    expect(sum).toBe(100);
  });
});

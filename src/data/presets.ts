export interface PromptPreset {
  id: string;
  label: string;
  prompt: string;
}

export const PROMPT_PRESETS: PromptPreset[] = [
  {
    id: 'portra-400',
    label: 'Kodak Portra 400',
    prompt:
      'Kodak Portra 400 analog film look: warm golden skin tones, softly lifted matte shadows, gentle highlight roll-off, muted greens shifted slightly olive, airy pastel warmth, subtle fine grain.',
  },
  {
    id: 'tokyo-blue',
    label: 'Tokyo Blue Hour',
    prompt:
      'Cinematic Tokyo blue hour street photography: deep cool cyan-blue shadows, crisp restrained highlights, glowing amber and neon warm accents, slightly shifted magenta-pink lights, moody contrast.',
  },
  {
    id: 'classic-chrome',
    label: 'Fuji Classic Chrome',
    prompt:
      'Fujifilm Classic Chrome editorial look: subdued saturation, rich neutral shadows, crisp micro-contrast, slightly cool muted blues and desaturated earth-toned greens, timeless documentary feel.',
  },
  {
    id: 'cinestill-800t',
    label: 'CineStill 800T',
    prompt:
      'CineStill 800T tungsten night film: cool teal-cyan shadows and midtones, warm amber-red highlights, lifted cinematic blacks, high dynamic latitude, subtle organic film grain.',
  },
  {
    id: 'kyoto-warm',
    label: 'Warm Kyoto Film',
    prompt:
      'Soft golden-hour Kyoto travel film: creamy highlights, warm honey-toned midtones, gentle teal balance in deep shadows, relaxed contrast, nostalgic analog warmth without crushing blacks.',
  },
  {
    id: 'leica-mono',
    label: 'Leica Monochrom',
    prompt:
      'High-contrast Leica Monochrom black and white: zero saturation, sculpted tonal curve with deep velvety blacks, luminous silver midtones, crisp local clarity, subtle classic vignette and fine grain.',
  },
  {
    id: 'editorial-clean',
    label: 'Editorial Clean',
    prompt:
      'Modern magazine editorial color grade: balanced neutral white balance, accurate natural skin tones, gentle highlight recovery, subtle shadow lift, crisp clarity, refined restrained vibrance.',
  },
];

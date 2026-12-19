import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POLISH_STYLES } from '../../src/polish/polishStyles';
import { DARK_SKIN_IDS, getSettings, saveSettings, SKIN_IDS } from '../../src/shared/settings';

function mockChromeStorage(initial: Record<string, unknown> = {}) {
  const store: Record<string, unknown> = { ...initial };
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        async get(key?: string) {
          if (!key) return { ...store };
          return key in store ? { [key]: store[key] } : {};
        },
        async set(items: Record<string, unknown>) {
          Object.assign(store, items);
        },
      },
    },
  });
}

const GENERIC_DARK = '[data-mui-skin]:not([data-mui-skin="native-plus"])';
const SKIN_VARS = [
  'bg',
  'reply',
  'field',
  'button',
  'popover',
  'banner',
  'overlay',
  'controls',
  'scrim',
  'text',
  'text-2',
] as const;

/** The custom properties a theme defines, read from its `html[data-mui-skin="<id>"] { ... }` block. */
function themeVars(id: string): Record<string, string> {
  const block = POLISH_STYLES.match(
    new RegExp(`html\\[data-mui-plus="on"\\]\\[data-mui-skin="${id}"\\] \\{([^}]*)\\}`),
  );
  if (!block) throw new Error(`no block for theme ${id}`);
  const vars: Record<string, string> = {};
  for (const m of block[1].matchAll(/--mui-skin-([a-z0-9-]+):\s*([^;]+);/g)) {
    vars[m[1]] = m[2].trim();
  }
  return vars;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('themes: settings', () => {
  beforeEach(() => {
    mockChromeStorage();
  });

  it('knows Native+, OLED Black and three more dark themes', () => {
    expect(SKIN_IDS).toEqual(['native-plus', 'oled', 'midnight', 'graphite', 'mocha']);
    expect(DARK_SKIN_IDS).toEqual(['oled', 'midnight', 'graphite', 'mocha']);
  });

  it.each(SKIN_IDS)('saves and reads back the %s theme', async (id) => {
    await saveSettings({ skin: id });
    expect((await getSettings()).skin).toBe(id);
  });

  it('falls back to Native+ for a theme it does not know', async () => {
    mockChromeStorage({ mui_plus_settings: { skin: 'neon' } });
    expect((await getSettings()).skin).toBe('native-plus');
  });
});

describe('themes: styles', () => {
  it.each(DARK_SKIN_IDS)('%s defines every skin colour', (id) => {
    const vars = themeVars(id);
    for (const name of SKIN_VARS) {
      expect(vars[name], `--mui-skin-${name} of ${id}`).toBeTruthy();
    }
  });

  it('keeps the exact OLED Black colours it had before themes existed', () => {
    expect(themeVars('oled')).toEqual({
      bg: '#000000',
      reply: '#101013',
      field: '#141417',
      button: '#16161a',
      popover: '#0d0d10',
      banner: '#08080a',
      overlay: 'rgba(6, 6, 8, 0.96)',
      controls: 'rgba(8, 8, 10, 0.96)',
      scrim: 'rgba(0, 0, 0, 0.96)',
      text: '#f5f5f7',
      'text-2': '#9ca3af',
    });
  });

  it('gives every dark theme its own background', () => {
    const backgrounds = DARK_SKIN_IDS.map((id) => themeVars(id).bg);
    expect(new Set(backgrounds).size).toBe(DARK_SKIN_IDS.length);
  });

  it.each(DARK_SKIN_IDS)('%s text is readable on its background (WCAG AA, 4.5:1)', (id) => {
    const { bg, field, text, 'text-2': text2 } = themeVars(id);
    expect(contrast(text, bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(text2, bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(text, field)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(text2, field)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps theme colours out of the rules every dark theme shares', () => {
    const banned =
      /#000000|#141417|#08080a|#101013|#16161a|#0d0d10|rgba\(\s*6,\s*6,\s*8|rgba\(\s*8,\s*8,\s*10|rgba\(\s*0,\s*0,\s*0,\s*0\.96\)/;
    const shared = POLISH_STYLES.split('}').filter((chunk) => {
      const [selector = ''] = chunk.split('{');
      return selector.includes(GENERIC_DARK);
    });
    expect(shared.length).toBeGreaterThan(10);
    for (const chunk of shared) {
      expect(chunk, chunk.trim().slice(0, 120)).not.toMatch(banned);
    }
  });

  it('applies the theme colours through the Facebook variables', () => {
    expect(POLISH_STYLES).toContain('--surface-background: var(--mui-skin-bg) !important;');
    expect(POLISH_STYLES).toContain('--primary-text: var(--mui-skin-text) !important;');
  });

  it('no longer has rules that only OLED Black can use', () => {
    expect(POLISH_STYLES).not.toMatch(/\[data-mui-skin="oled"\]:not\(/);
    expect(POLISH_STYLES).not.toContain('[data-mui-skin="oled"] #mui-');
    expect(POLISH_STYLES).not.toContain(':not([data-mui-skin="oled"])');
  });

  it('keeps the light-mode overlays on Native+ only', () => {
    const lightNative =
      'html[data-mui-plus="on"][data-mui-theme="light"][data-mui-skin="native-plus"]';
    expect(POLISH_STYLES).toContain(`${lightNative} #mui-rail-tooltip {`);
    expect(POLISH_STYLES).toContain(`${lightNative} #mui-like-confirm-pill {`);
    expect(POLISH_STYLES).toContain(`${lightNative} #mui-privacy-toast {`);
  });

  it('paints floating overlays with the theme colours', () => {
    const dark = `html[data-mui-plus="on"]${GENERIC_DARK}`;
    expect(POLISH_STYLES).toContain(
      `${dark} #mui-rail-tooltip {\n  background: var(--mui-skin-overlay);`,
    );
    expect(POLISH_STYLES).toContain(
      `${dark} #mui-lightbox-modal {\n  background: var(--mui-skin-scrim);`,
    );
    expect(POLISH_STYLES).toContain(
      `${dark} #mui-media-controls {\n  background: var(--mui-skin-controls);`,
    );
  });
});

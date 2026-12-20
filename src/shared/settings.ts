export type HoverIntensity = 'subtle' | 'medium' | 'snappy';
/** Native+ follows Facebook's own colours; every other skin forces its own dark palette. */
export const SKIN_IDS = ['native-plus', 'oled', 'midnight', 'graphite', 'mocha'] as const;
export type SkinId = (typeof SKIN_IDS)[number];
export type DarkSkinId = Exclude<SkinId, 'native-plus'>;
export const DARK_SKIN_IDS: readonly DarkSkinId[] = SKIN_IDS.filter(
  (id): id is DarkSkinId => id !== 'native-plus',
);
export type TopBarMode = 'visible' | 'auto-hide' | 'hidden';
export type PrivacyMode = 'off' | 'auto' | 'on';

export const PRIVACY_IDLE_SECONDS_DEFAULT = 120;
export const PRIVACY_IDLE_SECONDS_MAX = 3600;

/** Whole seconds between 0 (switched off) and the maximum; anything that is not a number gives the default. */
export function normalizeIdleSeconds(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return PRIVACY_IDLE_SECONDS_DEFAULT;
  return Math.min(PRIVACY_IDLE_SECONDS_MAX, Math.max(0, Math.round(raw)));
}
export type ReadingWidthMode = 'full' | 'comfortable' | 'compact';

export interface PolishSettings {
  enabled: boolean;
  skin: SkinId;
  topBarMode: TopBarMode;
  privacyMode: PrivacyMode;
  privacyBlurOnFocusLoss: boolean;
  privacyIdleSeconds: number;
  readingWidth: ReadingWidthMode;
  chatRowHover: boolean;
  hoverIntensity: HoverIntensity;
  chatRowPress: boolean;
  sidebarAnimation: boolean;
  leftSidebarCollapsed: boolean;
  instantType: boolean;
  enterForNewline: boolean;
  likeConfirm: boolean;
  mediaLightbox: boolean;
  rightSidebarPreferredOpen: boolean | null;
  rightClickMenus: boolean;
  nativePolish: boolean;
  threadShortcuts: boolean;
}

export const DEFAULT_SETTINGS: PolishSettings = {
  enabled: true,
  skin: 'native-plus',
  topBarMode: 'visible',
  privacyMode: 'off',
  privacyBlurOnFocusLoss: true,
  privacyIdleSeconds: PRIVACY_IDLE_SECONDS_DEFAULT,
  readingWidth: 'full',
  chatRowHover: true,
  hoverIntensity: 'medium',
  chatRowPress: true,
  sidebarAnimation: true,
  leftSidebarCollapsed: false,
  instantType: true,
  enterForNewline: false,
  likeConfirm: true,
  mediaLightbox: true,
  rightSidebarPreferredOpen: null,
  rightClickMenus: true,
  nativePolish: true,
  threadShortcuts: true,
};

export interface SidebarBackground {
  dataUrl: string;
  dimOpacity: number;
  blurPx?: number;
}

export type RightSidebarBackground = SidebarBackground;

export const STORAGE_KEYS = {
  SETTINGS: 'mui_plus_settings',
  RIGHT_SIDEBAR_BG: 'mui_plus_rs_bg',
  LEFT_SIDEBAR_BG: 'mui_plus_ls_bg',
} as const;

function getStorage(): chrome.storage.LocalStorageArea | null {
  try {
    if (typeof chrome === 'undefined') return null;
    // In real Chrome, an invalidated extension runtime loses `chrome.runtime.id`
    if (chrome.runtime !== undefined && !chrome.runtime.id) return null;
    if (chrome.storage?.local) {
      return chrome.storage.local;
    }
  } catch {
    return null;
  }
  return null;
}

function mergeSettings(raw: unknown): PolishSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const obj = raw as Partial<PolishSettings>;
  return {
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : DEFAULT_SETTINGS.enabled,
    skin: SKIN_IDS.find((id) => id === obj.skin) ?? DEFAULT_SETTINGS.skin,
    topBarMode:
      obj.topBarMode === 'visible' || obj.topBarMode === 'auto-hide' || obj.topBarMode === 'hidden'
        ? obj.topBarMode
        : DEFAULT_SETTINGS.topBarMode,
    privacyMode:
      obj.privacyMode === 'off' || obj.privacyMode === 'auto' || obj.privacyMode === 'on'
        ? obj.privacyMode
        : DEFAULT_SETTINGS.privacyMode,
    privacyBlurOnFocusLoss:
      typeof obj.privacyBlurOnFocusLoss === 'boolean'
        ? obj.privacyBlurOnFocusLoss
        : DEFAULT_SETTINGS.privacyBlurOnFocusLoss,
    privacyIdleSeconds: normalizeIdleSeconds(obj.privacyIdleSeconds),
    readingWidth:
      obj.readingWidth === 'full' ||
      obj.readingWidth === 'comfortable' ||
      obj.readingWidth === 'compact'
        ? obj.readingWidth
        : DEFAULT_SETTINGS.readingWidth,
    chatRowHover:
      typeof obj.chatRowHover === 'boolean' ? obj.chatRowHover : DEFAULT_SETTINGS.chatRowHover,
    hoverIntensity:
      obj.hoverIntensity === 'subtle' ||
      obj.hoverIntensity === 'medium' ||
      obj.hoverIntensity === 'snappy'
        ? obj.hoverIntensity
        : DEFAULT_SETTINGS.hoverIntensity,
    chatRowPress:
      typeof obj.chatRowPress === 'boolean' ? obj.chatRowPress : DEFAULT_SETTINGS.chatRowPress,
    sidebarAnimation:
      typeof obj.sidebarAnimation === 'boolean'
        ? obj.sidebarAnimation
        : DEFAULT_SETTINGS.sidebarAnimation,
    leftSidebarCollapsed:
      typeof obj.leftSidebarCollapsed === 'boolean'
        ? obj.leftSidebarCollapsed
        : DEFAULT_SETTINGS.leftSidebarCollapsed,
    instantType:
      typeof obj.instantType === 'boolean' ? obj.instantType : DEFAULT_SETTINGS.instantType,
    enterForNewline:
      typeof obj.enterForNewline === 'boolean'
        ? obj.enterForNewline
        : DEFAULT_SETTINGS.enterForNewline,
    likeConfirm:
      typeof obj.likeConfirm === 'boolean' ? obj.likeConfirm : DEFAULT_SETTINGS.likeConfirm,
    mediaLightbox:
      typeof obj.mediaLightbox === 'boolean' ? obj.mediaLightbox : DEFAULT_SETTINGS.mediaLightbox,
    rightSidebarPreferredOpen:
      typeof obj.rightSidebarPreferredOpen === 'boolean'
        ? obj.rightSidebarPreferredOpen
        : obj.rightSidebarPreferredOpen === null
          ? null
          : DEFAULT_SETTINGS.rightSidebarPreferredOpen,
    rightClickMenus:
      typeof obj.rightClickMenus === 'boolean'
        ? obj.rightClickMenus
        : DEFAULT_SETTINGS.rightClickMenus,
    nativePolish:
      typeof obj.nativePolish === 'boolean' ? obj.nativePolish : DEFAULT_SETTINGS.nativePolish,
    threadShortcuts:
      typeof obj.threadShortcuts === 'boolean'
        ? obj.threadShortcuts
        : DEFAULT_SETTINGS.threadShortcuts,
  };
}

export async function getSettings(): Promise<PolishSettings> {
  const storage = getStorage();
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const result = await storage.get(STORAGE_KEYS.SETTINGS);
    return mergeSettings(result[STORAGE_KEYS.SETTINGS]);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

async function applySettingsPatch(patch: Partial<PolishSettings>): Promise<PolishSettings> {
  const storage = getStorage();
  if (storage) {
    try {
      const result = await storage.get(STORAGE_KEYS.SETTINGS);
      const next = mergeSettings({ ...mergeSettings(result[STORAGE_KEYS.SETTINGS]), ...patch });
      await storage.set({ [STORAGE_KEYS.SETTINGS]: next });
      return next;
    } catch {
      // The context may be invalidated after an extension reload. After a failed read nothing is
      // written: saving the patch on top of defaults would wipe every other setting.
    }
  }
  return mergeSettings({ ...DEFAULT_SETTINGS, ...patch });
}

let saveQueue: Promise<unknown> = Promise.resolve();

/** Saves run one at a time: each one reads, merges and writes, so overlapping saves would drop changes. */
export function saveSettings(patch: Partial<PolishSettings>): Promise<PolishSettings> {
  const run = saveQueue.then(() => applySettingsPatch(patch));
  saveQueue = run;
  return run;
}

export function subscribeSettings(cb: (next: PolishSettings) => void): () => void {
  try {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
      return () => {};
    }
    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ): void => {
      if (areaName !== 'local') return;
      if (STORAGE_KEYS.SETTINGS in changes) {
        cb(mergeSettings(changes[STORAGE_KEYS.SETTINGS].newValue));
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      try {
        chrome.storage.onChanged.removeListener(listener);
      } catch {
        // Ignore invalidated context on teardown
      }
    };
  } catch {
    return () => {};
  }
}

/**
 * The wallpaper is placed inside `url("...")` in a stylesheet, so only a plain base64 raster image
 * is accepted: no quotes, parentheses, spaces, backslashes or line breaks that could end the string.
 */
const WALLPAPER_DATA_URL_RX =
  /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/_-]+={0,2}$/;

function normalizeSidebarBg(raw: unknown): SidebarBackground | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<SidebarBackground>;
  if (typeof obj.dataUrl !== 'string' || !WALLPAPER_DATA_URL_RX.test(obj.dataUrl)) {
    return null;
  }
  const rawDim =
    typeof obj.dimOpacity === 'number' && Number.isFinite(obj.dimOpacity) ? obj.dimOpacity : 0.4;
  const dimOpacity = Math.min(0.85, Math.max(0, Math.round(rawDim * 100) / 100));
  const rawBlur = typeof obj.blurPx === 'number' && Number.isFinite(obj.blurPx) ? obj.blurPx : 0;
  const blurPx = Math.min(16, Math.max(0, Math.round(rawBlur)));
  return blurPx > 0
    ? { dataUrl: obj.dataUrl, dimOpacity, blurPx }
    : { dataUrl: obj.dataUrl, dimOpacity };
}

async function getSidebarBgByKey(key: string): Promise<SidebarBackground | null> {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const result = await storage.get(key);
    return normalizeSidebarBg(result[key]);
  } catch {
    return null;
  }
}

async function saveSidebarBgByKey(key: string, bg: SidebarBackground): Promise<void> {
  const normalized = normalizeSidebarBg(bg);
  if (!normalized) return;
  const storage = getStorage();
  if (storage) {
    try {
      await storage.set({ [key]: normalized });
    } catch {
      // Ignore invalidated extension context after reload
    }
  }
}

async function clearSidebarBgByKey(key: string): Promise<void> {
  const storage = getStorage();
  if (storage) {
    try {
      await storage.remove(key);
    } catch {
      // Ignore invalidated extension context after reload
    }
  }
}

function subscribeSidebarBgByKey(
  key: string,
  cb: (bg: SidebarBackground | null) => void,
): () => void {
  try {
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
      return () => {};
    }
    const listener = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ): void => {
      if (areaName !== 'local') return;
      if (key in changes) {
        cb(normalizeSidebarBg(changes[key].newValue));
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      try {
        chrome.storage.onChanged.removeListener(listener);
      } catch {
        // Ignore invalidated context on teardown
      }
    };
  } catch {
    return () => {};
  }
}

export function getRightSidebarBg(): Promise<SidebarBackground | null> {
  return getSidebarBgByKey(STORAGE_KEYS.RIGHT_SIDEBAR_BG);
}

export function saveRightSidebarBg(bg: SidebarBackground): Promise<void> {
  return saveSidebarBgByKey(STORAGE_KEYS.RIGHT_SIDEBAR_BG, bg);
}

export function clearRightSidebarBg(): Promise<void> {
  return clearSidebarBgByKey(STORAGE_KEYS.RIGHT_SIDEBAR_BG);
}

export function subscribeRightSidebarBg(cb: (bg: SidebarBackground | null) => void): () => void {
  return subscribeSidebarBgByKey(STORAGE_KEYS.RIGHT_SIDEBAR_BG, cb);
}

export function getLeftSidebarBg(): Promise<SidebarBackground | null> {
  return getSidebarBgByKey(STORAGE_KEYS.LEFT_SIDEBAR_BG);
}

export function saveLeftSidebarBg(bg: SidebarBackground): Promise<void> {
  return saveSidebarBgByKey(STORAGE_KEYS.LEFT_SIDEBAR_BG, bg);
}

export function clearLeftSidebarBg(): Promise<void> {
  return clearSidebarBgByKey(STORAGE_KEYS.LEFT_SIDEBAR_BG);
}

export function subscribeLeftSidebarBg(cb: (bg: SidebarBackground | null) => void): () => void {
  return subscribeSidebarBgByKey(STORAGE_KEYS.LEFT_SIDEBAR_BG, cb);
}

export type HoverIntensity = 'subtle' | 'medium' | 'snappy';
export type SkinId = 'native-plus' | 'oled';
export type TopBarMode = 'visible' | 'auto-hide' | 'hidden';
export type PrivacyMode = 'off' | 'on';
export type ReadingWidthMode = 'full' | 'comfortable' | 'compact';

export interface PolishSettings {
  enabled: boolean;
  skin: SkinId;
  topBarMode: TopBarMode;
  privacyMode: PrivacyMode;
  readingWidth: ReadingWidthMode;
  chatFontSize: number;
  chatRowHover: boolean;
  hoverIntensity: HoverIntensity;
  chatRowPress: boolean;
  sidebarAnimation: boolean;
  leftSidebarCollapsed: boolean;
  railTooltips: boolean;
  instantType: boolean;
  enterForNewline: boolean;
  likeConfirm: boolean;
  mediaLightbox: boolean;
  rightSidebarPreferredOpen: boolean | null;
  rightClickMenus: boolean;
  nativePolish: boolean;
}

export const DEFAULT_SETTINGS: PolishSettings = {
  enabled: true,
  skin: 'native-plus',
  topBarMode: 'visible',
  privacyMode: 'off',
  readingWidth: 'full',
  chatFontSize: 100,
  chatRowHover: true,
  hoverIntensity: 'medium',
  chatRowPress: true,
  sidebarAnimation: true,
  leftSidebarCollapsed: false,
  railTooltips: true,
  instantType: true,
  enterForNewline: false,
  likeConfirm: true,
  mediaLightbox: true,
  rightSidebarPreferredOpen: null,
  rightClickMenus: true,
  nativePolish: true,
};

export interface LiveStatus {
  updatedAt: number;
  chatRowsCount: number;
  infoButtonFound: boolean;
  rightSidebarOpen: boolean;
  isDark: boolean;
  activeConversationName: string;
}

export interface SidebarBackground {
  dataUrl: string;
  dimOpacity: number;
  blurPx?: number;
}

export type RightSidebarBackground = SidebarBackground;

export const STORAGE_KEYS = {
  SETTINGS: 'mui_plus_settings',
  STATUS: 'mui_plus_status',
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
    skin:
      obj.skin === 'native-plus' || obj.skin === 'oled' ? obj.skin : DEFAULT_SETTINGS.skin,
    topBarMode:
      obj.topBarMode === 'visible' ||
      obj.topBarMode === 'auto-hide' ||
      obj.topBarMode === 'hidden'
        ? obj.topBarMode
        : DEFAULT_SETTINGS.topBarMode,
    privacyMode:
      obj.privacyMode === 'off' || obj.privacyMode === 'on'
        ? obj.privacyMode
        : DEFAULT_SETTINGS.privacyMode,
    readingWidth:
      obj.readingWidth === 'full' ||
      obj.readingWidth === 'comfortable' ||
      obj.readingWidth === 'compact'
        ? obj.readingWidth
        : DEFAULT_SETTINGS.readingWidth,
    chatFontSize:
      typeof obj.chatFontSize === 'number' && Number.isFinite(obj.chatFontSize)
        ? Math.min(125, Math.max(90, Math.round(obj.chatFontSize / 5) * 5))
        : DEFAULT_SETTINGS.chatFontSize,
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
    railTooltips:
      typeof obj.railTooltips === 'boolean' ? obj.railTooltips : DEFAULT_SETTINGS.railTooltips,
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

export async function saveSettings(patch: Partial<PolishSettings>): Promise<PolishSettings> {
  const current = await getSettings();
  const next = mergeSettings({ ...current, ...patch });
  const storage = getStorage();
  if (storage) {
    try {
      await storage.set({ [STORAGE_KEYS.SETTINGS]: next });
    } catch {
      // Extension context may be invalidated after an extension reload
    }
  }
  return next;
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

export async function saveLiveStatus(status: LiveStatus): Promise<void> {
  const storage = getStorage();
  if (storage) {
    try {
      await storage.set({ [STORAGE_KEYS.STATUS]: status });
    } catch {
      // Ignore invalidated extension context after reload
    }
  }
}

export async function getLiveStatus(): Promise<LiveStatus | null> {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const result = await storage.get(STORAGE_KEYS.STATUS);
    const raw = result[STORAGE_KEYS.STATUS];
    if (!raw || typeof raw !== 'object') return null;
    return raw as LiveStatus;
  } catch {
    return null;
  }
}

function normalizeSidebarBg(raw: unknown): SidebarBackground | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<SidebarBackground>;
  if (typeof obj.dataUrl !== 'string' || !obj.dataUrl.startsWith('data:image/')) {
    return null;
  }
  const rawDim =
    typeof obj.dimOpacity === 'number' && Number.isFinite(obj.dimOpacity) ? obj.dimOpacity : 0.4;
  const dimOpacity = Math.min(0.85, Math.max(0, Math.round(rawDim * 100) / 100));
  const rawBlur =
    typeof obj.blurPx === 'number' && Number.isFinite(obj.blurPx) ? obj.blurPx : 0;
  const blurPx = Math.min(16, Math.max(0, Math.round(rawBlur)));
  return blurPx > 0 ? { dataUrl: obj.dataUrl, dimOpacity, blurPx } : { dataUrl: obj.dataUrl, dimOpacity };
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

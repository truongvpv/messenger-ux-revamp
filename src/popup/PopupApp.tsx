import { useEffect, useRef, useState } from 'preact/hooks';
import type { FunctionComponent } from 'preact';
import {
  clearLeftSidebarBg,
  clearRightSidebarBg,
  DEFAULT_SETTINGS,
  getLeftSidebarBg,
  getLiveStatus,
  getRightSidebarBg,
  getSettings,
  saveLeftSidebarBg,
  saveRightSidebarBg,
  saveSettings,
  subscribeLeftSidebarBg,
  subscribeRightSidebarBg,
  subscribeSettings,
  type HoverIntensity,
  type LiveStatus,
  type PolishSettings,
  type PrivacyMode,
  type ReadingWidthMode,
  type SidebarBackground,
  type SkinId,
  type TopBarMode,
} from '../shared/settings';
import { MSG_OPEN_MESSAGES_TAB } from '../shared/messages';
import { ImageCropModal } from './ImageCropModal';

type SidebarSide = 'left' | 'right';

interface PendingCrop {
  side: SidebarSide;
  src: string;
}

interface HoverTooltipState {
  text: string;
  top: number;
  left: number;
  width: number;
  placement: 'above' | 'below';
}

const HOVER_DESC_DELAY_MS = 500;
const POPUP_WIDTH = 590;

interface MiniToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  onHoverStart: (el: HTMLElement, description: string) => void;
  onHoverEnd: () => void;
}

const MiniToggleRow: FunctionComponent<MiniToggleRowProps> = ({
  label,
  description,
  checked,
  disabled,
  onChange,
  onHoverStart,
  onHoverEnd,
}) => (
  <label
    class={`toggle-row ${disabled ? 'is-disabled' : ''}`}
    onMouseEnter={(e) => onHoverStart(e.currentTarget as HTMLElement, description)}
    onMouseLeave={onHoverEnd}
    onPointerDown={onHoverEnd}
  >
    <span class="row-label">{label}</span>
    <span class="mini-switch">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)}
      />
      <span class="mini-slider" />
    </span>
  </label>
);

export interface PopupAppProps {
  mode?: 'popup' | 'modal';
  showOpenMessages?: boolean;
  onClose?: () => void;
}

export const PopupApp: FunctionComponent<PopupAppProps> = ({
  mode = 'popup',
  showOpenMessages = true,
  onClose,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const leftFileInputRef = useRef<HTMLInputElement | null>(null);
  const rightFileInputRef = useRef<HTMLInputElement | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [settings, setSettings] = useState<PolishSettings>({ ...DEFAULT_SETTINGS });
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [leftBg, setLeftBg] = useState<SidebarBackground | null>(null);
  const [rightBg, setRightBg] = useState<SidebarBackground | null>(null);
  const [pendingCrop, setPendingCrop] = useState<PendingCrop | null>(null);
  const [hoverTip, setHoverTip] = useState<HoverTooltipState | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      getSettings(),
      getLiveStatus(),
      getLeftSidebarBg(),
      getRightSidebarBg(),
    ]).then(([s, st, lBg, rBg]) => {
      if (!active) return;
      setSettings(s);
      setStatus(st);
      setLeftBg(lBg);
      setRightBg(rBg);
      setLoaded(true);
    });

    const unsubSettings = subscribeSettings((next) => {
      if (active) setSettings(next);
    });
    const unsubLeftBg = subscribeLeftSidebarBg((next) => {
      if (active) setLeftBg(next);
    });
    const unsubRightBg = subscribeRightSidebarBg((next) => {
      if (active) setRightBg(next);
    });

    return () => {
      active = false;
      unsubSettings();
      unsubLeftBg();
      unsubRightBg();
      if (hoverTimerRef.current !== null) {
        clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!pendingCrop) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        setPendingCrop(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [pendingCrop]);

  const clearHoverTip = (): void => {
    if (hoverTimerRef.current !== null) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoverTip(null);
  };

  const startHoverTip = (el: HTMLElement, text: string): void => {
    if (hoverTimerRef.current !== null) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    hoverTimerRef.current = setTimeout(() => {
      hoverTimerRef.current = null;
      const rect = el.getBoundingClientRect();
      const rootRect = rootRef.current?.getBoundingClientRect();
      const hasRootLayout = Boolean(rootRect && rootRect.width > 0 && rootRect.height > 0);
      const containerW = hasRootLayout ? rootRect!.width : window.innerWidth || POPUP_WIDTH;
      const containerH = hasRootLayout ? rootRect!.height : window.innerHeight || 520;
      const relLeft = hasRootLayout && rect.width > 0 ? rect.left - rootRect!.left : rect.left;
      const relTop = hasRootLayout && rect.width > 0 ? rect.top - rootRect!.top : rect.top;
      const relBottom = hasRootLayout && rect.width > 0 ? rect.bottom - rootRect!.top : rect.bottom;
      const tipW = Math.min(264, Math.max(210, Math.round(rect.width || 240)));
      const rawLeft = rect.width > 0 ? Math.round(relLeft) : 14;
      const clampedLeft = Math.min(Math.max(12, rawLeft), Math.max(12, containerW - tipW - 12));
      const preferAbove = relTop > 96 && relBottom + 72 > containerH;
      setHoverTip({
        text,
        left: clampedLeft,
        width: tipW,
        top: preferAbove ? Math.max(8, Math.round(relTop - 6)) : Math.round(relBottom + 6),
        placement: preferAbove ? 'above' : 'below',
      });
    }, HOVER_DESC_DELAY_MS);
  };

  const update = (patch: Partial<PolishSettings>): void => {
    setSettings((prev) => ({ ...prev, ...patch }));
    void saveSettings(patch).then((next) => setSettings(next));
  };

  const handleFileChange = (side: SidebarSide) => (e: Event): void => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        clearHoverTip();
        setPendingCrop({ side, src: reader.result });
      }
    };
    reader.readAsDataURL(file);
    input.value = '';
  };

  const handleApplyCrop = (bg: SidebarBackground): void => {
    if (!pendingCrop) return;
    const side = pendingCrop.side;
    setPendingCrop(null);
    if (side === 'left') {
      setLeftBg(bg);
      void saveLeftSidebarBg(bg);
    } else {
      setRightBg(bg);
      void saveRightSidebarBg(bg);
    }
  };

  const handleRemoveBg = (side: SidebarSide): void => {
    if (side === 'left') {
      setLeftBg(null);
      void clearLeftSidebarBg();
    } else {
      setRightBg(null);
      void clearRightSidebarBg();
    }
  };

  const handleQuickBgAdjust = (
    side: SidebarSide,
    patch: Partial<Pick<SidebarBackground, 'dimOpacity' | 'blurPx'>>,
  ): void => {
    if (side === 'left' && leftBg) {
      const next = { ...leftBg, ...patch };
      setLeftBg(next);
      void saveLeftSidebarBg(next);
    } else if (side === 'right' && rightBg) {
      const next = { ...rightBg, ...patch };
      setRightBg(next);
      void saveRightSidebarBg(next);
    }
  };

  const openMessenger = (): void => {
    if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
      void chrome.tabs.create({ url: 'https://www.facebook.com/messages/' });
      return;
    }
    if (mode === 'modal') {
      onClose?.();
      if (window.location.hostname.endsWith('facebook.com')) {
        window.location.assign('https://www.facebook.com/messages/');
        return;
      }
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        void chrome.runtime.sendMessage({ type: MSG_OPEN_MESSAGES_TAB });
      }
    }
  };

  if (pendingCrop) {
    const isLeft = pendingCrop.side === 'left';
    return (
      <ImageCropModal
        title={isLeft ? 'Crop Left Background' : 'Crop Right Background'}
        imageSrc={pendingCrop.src}
        initialDim={(isLeft ? leftBg?.dimOpacity : rightBg?.dimOpacity) ?? 0.4}
        initialBlur={(isLeft ? leftBg?.blurPx : rightBg?.blurPx) ?? 0}
        onCancel={() => setPendingCrop(null)}
        onApply={handleApplyCrop}
      />
    );
  }

  const controlsDisabled = !loaded || !settings.enabled;

  return (
    <div
      ref={rootRef}
      class={`popup-root ${mode === 'modal' ? 'is-modal' : ''}`}
      onMouseLeave={clearHoverTip}
    >
      <header class="popup-header">
        <div class="header-meta">
          <div class="title-line">
            <h1 class="popup-title">Messenger UX Revamp</h1>
            {status && <span class="live-dot" title="Connected to Messenger" />}
          </div>
        </div>
        <div class="header-actions">
          {showOpenMessages && (
            <button type="button" class="ghost-btn" onClick={openMessenger}>
              Open Messages
            </button>
          )}
          <label class="switch" title="Enable or disable Messenger UX Revamp">
            <input
              type="checkbox"
              aria-label="Enable Messenger UX Revamp"
              checked={settings.enabled}
              disabled={!loaded}
              onChange={(e) => update({ enabled: (e.currentTarget as HTMLInputElement).checked })}
            />
            <span class="slider" />
          </label>
          {onClose && (
            <button
              type="button"
              class="modal-close-btn"
              aria-label="Close settings"
              title="Close (Esc)"
              onClick={onClose}
            >
              <svg
                viewBox="0 0 24 24"
                width="15"
                height="15"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M18 6L6 18" />
                <path d="M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </header>

      <div class="category-grid">
        <div class="category-col">
          <section class="panel" aria-labelledby="cat-appearance">
            <h2 id="cat-appearance" class="category-title">
              Appearance
            </h2>

            <div
              class="inline-row"
              onMouseEnter={(e) =>
                startHoverTip(
                  e.currentTarget as HTMLElement,
                  'Switch between Facebook native surface colors and pure #000000 OLED Black.',
                )
              }
              onMouseLeave={clearHoverTip}
              onPointerDown={clearHoverTip}
            >
              <span class="row-label">Theme</span>
              <div class="segmented" role="group" aria-label="Theme">
                {(
                  [
                    { id: 'native-plus', label: 'Native+' },
                    { id: 'oled', label: 'OLED Black' },
                  ] as Array<{ id: SkinId; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    class={`seg-btn ${settings.skin === opt.id ? 'active' : ''}`}
                    disabled={controlsDisabled}
                    onClick={() => update({ skin: opt.id })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              class="inline-row"
              onMouseEnter={(e) =>
                startHoverTip(
                  e.currentTarget as HTMLElement,
                  'Keep, auto-hide (hover top edge to slide down as overlay), or hide Facebook top bar.',
                )
              }
              onMouseLeave={clearHoverTip}
              onPointerDown={clearHoverTip}
            >
              <span class="row-label">Top bar</span>
              <div class="segmented" role="group" aria-label="Facebook top bar">
                {(
                  [
                    { id: 'visible', label: 'Show' },
                    { id: 'auto-hide', label: 'Auto' },
                    { id: 'hidden', label: 'Hide' },
                  ] as Array<{ id: TopBarMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    class={`seg-btn ${settings.topBarMode === opt.id ? 'active' : ''}`}
                    disabled={controlsDisabled}
                    onClick={() => update({ topBarMode: opt.id })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div class="sub-divider" />

            <div
              class="sub-heading"
              onMouseEnter={(e) =>
                startHoverTip(
                  e.currentTarget as HTMLElement,
                  'Upload fixed custom wallpapers for the left and right sidebars with live dim and blur.',
                )
              }
              onMouseLeave={clearHoverTip}
            >
              Sidebar wallpapers
            </div>

            <input
              ref={leftFileInputRef}
              type="file"
              accept="image/*"
              aria-label="Upload left sidebar background"
              class="sr-only-input"
              onChange={handleFileChange('left')}
            />
            <input
              ref={rightFileInputRef}
              type="file"
              accept="image/*"
              aria-label="Upload right sidebar background"
              class="sr-only-input"
              onChange={handleFileChange('right')}
            />

            <div class="bg-grid">
              {(
                [
                  { side: 'left' as const, label: 'Left', bg: leftBg, inputRef: leftFileInputRef },
                  {
                    side: 'right' as const,
                    label: 'Right',
                    bg: rightBg,
                    inputRef: rightFileInputRef,
                  },
                ]
              ).map(({ side, label, bg, inputRef }) => (
                <div key={side} class="bg-slot">
                  <div
                    class={`bg-thumb ${bg ? 'has-image' : ''}`}
                    style={
                      bg
                        ? {
                            backgroundImage: `linear-gradient(rgba(0,0,0,${bg.dimOpacity}), rgba(0,0,0,${bg.dimOpacity})), url("${bg.dataUrl}")`,
                          }
                        : undefined
                    }
                  >
                    {!bg && <span class="bg-empty">+</span>}
                  </div>
                  <div class="bg-slot-info">
                    <span class="bg-slot-name">{label}</span>
                    <div class="bg-slot-actions">
                      <button
                        type="button"
                        class="tiny-btn"
                        disabled={controlsDisabled}
                        onClick={() => inputRef.current?.click()}
                      >
                        {bg ? 'Edit' : 'Upload'}
                      </button>
                      {bg && (
                        <button
                          type="button"
                          class="tiny-btn icon"
                          aria-label={`Remove ${label.toLowerCase()} background`}
                          title="Remove"
                          disabled={controlsDisabled}
                          onClick={() => handleRemoveBg(side)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {(leftBg || rightBg) && (
              <div class="dim-stack">
                {leftBg && (
                  <div class="bg-slider-pair">
                    <label class="range-row compact">
                      <div class="range-header">
                        <span class="row-hint">Left dim</span>
                        <span class="row-value">{Math.round(leftBg.dimOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Left background darken"
                        min="0"
                        max="0.75"
                        step="0.05"
                        value={leftBg.dimOpacity}
                        disabled={controlsDisabled}
                        onInput={(e) =>
                          handleQuickBgAdjust('left', {
                            dimOpacity: Number((e.currentTarget as HTMLInputElement).value),
                          })
                        }
                      />
                    </label>
                    <label class="range-row compact">
                      <div class="range-header">
                        <span class="row-hint">Left blur</span>
                        <span class="row-value">{leftBg.blurPx ?? 0}px</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Left background blur"
                        min="0"
                        max="16"
                        step="1"
                        value={leftBg.blurPx ?? 0}
                        disabled={controlsDisabled}
                        onInput={(e) =>
                          handleQuickBgAdjust('left', {
                            blurPx: Number((e.currentTarget as HTMLInputElement).value),
                          })
                        }
                      />
                    </label>
                  </div>
                )}
                {rightBg && (
                  <div class="bg-slider-pair">
                    <label class="range-row compact">
                      <div class="range-header">
                        <span class="row-hint">Right dim</span>
                        <span class="row-value">{Math.round(rightBg.dimOpacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Right background darken"
                        min="0"
                        max="0.75"
                        step="0.05"
                        value={rightBg.dimOpacity}
                        disabled={controlsDisabled}
                        onInput={(e) =>
                          handleQuickBgAdjust('right', {
                            dimOpacity: Number((e.currentTarget as HTMLInputElement).value),
                          })
                        }
                      />
                    </label>
                    <label class="range-row compact">
                      <div class="range-header">
                        <span class="row-hint">Right blur</span>
                        <span class="row-value">{rightBg.blurPx ?? 0}px</span>
                      </div>
                      <input
                        type="range"
                        aria-label="Right background blur"
                        min="0"
                        max="16"
                        step="1"
                        value={rightBg.blurPx ?? 0}
                        disabled={controlsDisabled}
                        onInput={(e) =>
                          handleQuickBgAdjust('right', {
                            blurPx: Number((e.currentTarget as HTMLInputElement).value),
                          })
                        }
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </section>

          <section class="panel" aria-labelledby="cat-reading">
            <h2 id="cat-reading" class="category-title">
              Reading & Privacy
            </h2>

            <div
              class="inline-row"
              onMouseEnter={(e) =>
                startHoverTip(
                  e.currentTarget as HTMLElement,
                  'Blur chat rows, messages, and profiles until hovered. Press Option+B / Alt+B anytime.',
                )
              }
              onMouseLeave={clearHoverTip}
              onPointerDown={clearHoverTip}
            >
              <span class="row-label with-kbd">
                Privacy <kbd class="kbd-hint">⌥B</kbd>
              </span>
              <div class="segmented" role="group" aria-label="Privacy shield">
                {(
                  [
                    { id: 'off', label: 'Off' },
                    { id: 'on', label: 'On' },
                  ] as Array<{ id: PrivacyMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    class={`seg-btn ${settings.privacyMode === opt.id ? 'active' : ''}`}
                    disabled={controlsDisabled}
                    onClick={() => update({ privacyMode: opt.id })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              class="inline-row"
              onMouseEnter={(e) =>
                startHoverTip(
                  e.currentTarget as HTMLElement,
                  'Center the message stream at a comfortable max width on wide monitors.',
                )
              }
              onMouseLeave={clearHoverTip}
              onPointerDown={clearHoverTip}
            >
              <span class="row-label">Reading width</span>
              <div class="segmented" role="group" aria-label="Reading width">
                {(
                  [
                    { id: 'full', label: 'Full' },
                    { id: 'comfortable', label: '720px' },
                    { id: 'compact', label: '580px' },
                  ] as Array<{ id: ReadingWidthMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    class={`seg-btn ${settings.readingWidth === opt.id ? 'active' : ''}`}
                    disabled={controlsDisabled}
                    onClick={() => update({ readingWidth: opt.id })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>

        <div class="category-col">
          <section class="panel list-panel" aria-labelledby="cat-sidebars">
            <h2 id="cat-sidebars" class="category-title list-title">
              Sidebars & Motion
            </h2>

            <MiniToggleRow
              label="Compact left rail"
              description="Collapse the left chat list into a 92px avatar rail (or click 'Đoạn chat' / 'Chats')."
              checked={settings.leftSidebarCollapsed}
              disabled={controlsDisabled}
              onChange={(leftSidebarCollapsed) => update({ leftSidebarCollapsed })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Rail hover tooltips"
              description="Show chat name, online status, and latest message preview when hovering avatars in compact rail."
              checked={settings.railTooltips}
              disabled={controlsDisabled}
              onChange={(railTooltips) => update({ railTooltips })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Right sidebar slide"
              description="Animate opening and closing the right info panel when clicking the 'i' button."
              checked={settings.sidebarAnimation}
              disabled={controlsDisabled}
              onChange={(sidebarAnimation) => update({ sidebarAnimation })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Hover motion"
              description="Lift and scale conversation rows and right-sidebar tabs when hovering."
              checked={settings.chatRowHover}
              disabled={controlsDisabled}
              onChange={(chatRowHover) => update({ chatRowHover })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            {settings.chatRowHover && (
              <div
                class="inline-row sub-row"
                onMouseEnter={(e) =>
                  startHoverTip(
                    e.currentTarget as HTMLElement,
                    'Adjust how pronounced the hover lift and press feedback feel.',
                  )
                }
                onMouseLeave={clearHoverTip}
                onPointerDown={clearHoverTip}
              >
                <span class="row-hint">Intensity</span>
                <div class="segmented" role="group" aria-label="Hover intensity">
                  {(['subtle', 'medium', 'snappy'] as HoverIntensity[]).map((level) => (
                    <button
                      key={level}
                      type="button"
                      class={`seg-btn ${settings.hoverIntensity === level ? 'active' : ''}`}
                      disabled={controlsDisabled}
                      onClick={() => update({ hoverIntensity: level })}
                    >
                      {level[0].toUpperCase() + level.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <MiniToggleRow
              label="Tactile press"
              description="Add subtle spring press feedback when clicking chat rows and sidebar buttons."
              checked={settings.chatRowPress}
              disabled={controlsDisabled}
              onChange={(chatRowPress) => update({ chatRowPress })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Visual polish"
              description="Refine thin scrollbars, font smoothing, and subtle interactive micro-polish."
              checked={settings.nativePolish}
              disabled={controlsDisabled}
              onChange={(nativePolish) => update({ nativePolish })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />
          </section>

          <section class="panel list-panel" aria-labelledby="cat-chat">
            <h2 id="cat-chat" class="category-title list-title">
              Chat & Media
            </h2>

            <MiniToggleRow
              label="Instant type"
              description="Start typing anywhere in a conversation to jump straight into the message box."
              checked={settings.instantType}
              disabled={controlsDisabled}
              onChange={(instantType) => update({ instantType })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Enter for newline"
              description="Press Enter to insert a new line, and Cmd+Enter or Ctrl+Enter to send."
              checked={settings.enterForNewline}
              disabled={controlsDisabled}
              onChange={(enterForNewline) => update({ enterForNewline })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Confirm quick like"
              description="Tap twice within 1.6s to send quick like, or press and hold to grow and send a big like."
              checked={settings.likeConfirm}
              disabled={controlsDisabled}
              onChange={(likeConfirm) => update({ likeConfirm })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Right-click menus"
              description="Right-click chats for '...' menu or messages for reactions (Shift+Right-Click for browser menu)."
              checked={settings.rightClickMenus}
              disabled={controlsDisabled}
              onChange={(rightClickMenus) => update({ rightClickMenus })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Media lightbox"
              description="Fast fullscreen viewer for inbox photos and right-edge zoom & rotate controls on group media pages."
              checked={settings.mediaLightbox}
              disabled={controlsDisabled}
              onChange={(mediaLightbox) => update({ mediaLightbox })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />
          </section>
        </div>
      </div>

      {hoverTip && (
        <div
          class={`popup-hover-tip ${hoverTip.placement === 'above' ? 'is-above' : 'is-below'}`}
          role="tooltip"
          style={{
            top: `${hoverTip.top}px`,
            left: `${hoverTip.left}px`,
            width: `${hoverTip.width}px`,
          }}
        >
          {hoverTip.text}
        </div>
      )}
    </div>
  );
};

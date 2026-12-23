// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { useEffect, useRef, useState } from 'preact/hooks';
import type { FunctionComponent } from 'preact';
import {
  clearLeftSidebarBg,
  clearRightSidebarBg,
  DEFAULT_SETTINGS,
  getDefaultSettings,
  getLeftSidebarBg,
  getRightSidebarBg,
  getSettings,
  normalizeIdleSeconds,
  prefersReducedMotion,
  saveLeftSidebarBg,
  saveRightSidebarBg,
  saveSettings,
  SKIN_IDS,
  subscribeLeftSidebarBg,
  subscribeRightSidebarBg,
  subscribeSettings,
  type HoverIntensity,
  type PolishSettings,
  type PrivacyMode,
  type ReadingWidthMode,
  type SidebarBackground,
  type SkinId,
  type TopBarMode,
} from '../shared/settings';
import { MSG_OPEN_MESSAGES_TAB } from '../shared/messages';
import { BrandLogo } from './BrandLogo';
import { ConfirmMotionModal } from './ConfirmMotionModal';
import { ImageCropModal } from './ImageCropModal';
import { isMessengerCom } from '../messenger/site';

type SidebarSide = 'left' | 'right';

interface PendingCrop {
  side: SidebarSide;
  src: string;
}

/** Switches that add movement and need a confirmation for people whose system reduces motion. */
type MotionKey = 'chatRowHover' | 'chatRowPress' | 'moreAnimation';

interface PendingMotion {
  key: MotionKey;
  label: string;
}

interface HoverTooltipState {
  text: string;
  top: number;
  left: number;
  width: number;
  placement: 'above' | 'below';
}

const SKIN_LABELS: Record<SkinId, string> = {
  'native-plus': 'Native+',
  oled: 'OLED Black',
  midnight: 'Midnight',
  graphite: 'Graphite',
  mocha: 'Mocha',
};

const HOVER_DESC_DELAY_MS = 500;
const POPUP_WIDTH = 590;

interface MiniToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  noDivider?: boolean;
  onChange: (checked: boolean) => void;
  onHoverStart: (el: HTMLElement, description: string) => void;
  onHoverEnd: () => void;
}

const MiniToggleRow: FunctionComponent<MiniToggleRowProps> = ({
  label,
  description,
  checked,
  disabled,
  noDivider = false,
  onChange,
  onHoverStart,
  onHoverEnd,
}) => (
  <label
    class={`toggle-row ${disabled ? 'is-disabled' : ''} ${noDivider ? 'no-divider' : ''}`}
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

  const [settings, setSettings] = useState<PolishSettings>(getDefaultSettings);
  const [pendingMotion, setPendingMotion] = useState<PendingMotion | null>(null);
  const [leftBg, setLeftBg] = useState<SidebarBackground | null>(null);
  const [rightBg, setRightBg] = useState<SidebarBackground | null>(null);
  const [pendingCrop, setPendingCrop] = useState<PendingCrop | null>(null);
  const [hoverTip, setHoverTip] = useState<HoverTooltipState | null>(null);
  const [loaded, setLoaded] = useState(false);
  // The idle box keeps what is being typed until the user is done; only then is it saved.
  const [idleDraft, setIdleDraft] = useState(String(DEFAULT_SETTINGS.privacyIdleSeconds));

  useEffect(() => {
    setIdleDraft(String(settings.privacyIdleSeconds));
  }, [settings.privacyIdleSeconds]);

  useEffect(() => {
    let active = true;
    void Promise.all([getSettings(), getLeftSidebarBg(), getRightSidebarBg()]).then(
      ([s, lBg, rBg]) => {
        if (!active) return;
        setSettings(s);
        setLeftBg(lBg);
        setRightBg(rBg);
        setLoaded(true);
      },
    );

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
    void saveSettings(patch);
  };

  /** Turning motion ON with the system set to reduce motion waits for the user's confirmation. */
  const changeMotion = (key: MotionKey, label: string, next: boolean): void => {
    if (next && prefersReducedMotion()) {
      clearHoverTip();
      setPendingMotion({ key, label });
      return;
    }
    const patch: Partial<PolishSettings> = {};
    patch[key] = next;
    update(patch);
  };

  const confirmMotion = (): void => {
    if (!pendingMotion) return;
    const patch: Partial<PolishSettings> = {};
    patch[pendingMotion.key] = true;
    setPendingMotion(null);
    update(patch);
  };

  const commitIdleSeconds = (raw: string): void => {
    const next = normalizeIdleSeconds(Number.parseFloat(raw));
    setIdleDraft(String(next));
    update({ privacyIdleSeconds: next });
  };

  const handleFileChange =
    (side: SidebarSide) =>
    (e: Event): void => {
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
      if (isMessengerCom()) {
        window.location.assign('https://www.messenger.com/');
        return;
      }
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
            <BrandLogo />
            <h1 class="popup-title">Messenger UX Revamp</h1>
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
                  'Switch between Facebook native colors, pure OLED Black, or a custom dark theme.',
                )
              }
              onMouseLeave={clearHoverTip}
              onPointerDown={clearHoverTip}
            >
              <span class="row-label">Theme</span>
              <div class="theme-picker">
                <span class="theme-name">{SKIN_LABELS[settings.skin]}</span>
                <div class="swatches" role="group" aria-label="Theme">
                  {SKIN_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      class={`swatch ${settings.skin === id ? 'active' : ''}`}
                      data-skin={id}
                      aria-label={SKIN_LABELS[id]}
                      title={SKIN_LABELS[id]}
                      aria-pressed={settings.skin === id}
                      disabled={controlsDisabled}
                      onClick={() => update({ skin: id })}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* messenger.com has no Facebook bar above it */}
            {!isMessengerCom() && (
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
            )}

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
              {[
                { side: 'left' as const, label: 'Left', bg: leftBg, inputRef: leftFileInputRef },
                {
                  side: 'right' as const,
                  label: 'Right',
                  bg: rightBg,
                  inputRef: rightFileInputRef,
                },
              ].map(({ side, label, bg, inputRef }) => (
                <div key={side} class="bg-col">
                  <div class="bg-slot">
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
                  {bg && (
                    <div class="bg-col-sliders">
                      <label class="range-row compact">
                        <div class="range-header">
                          <span class="row-hint">Dim</span>
                          <span class="row-value">{Math.round(bg.dimOpacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          aria-label={`${label} background darken`}
                          min="0"
                          max="0.75"
                          step="0.05"
                          value={bg.dimOpacity}
                          disabled={controlsDisabled}
                          onInput={(e) =>
                            handleQuickBgAdjust(side, {
                              dimOpacity: Number((e.currentTarget as HTMLInputElement).value),
                            })
                          }
                        />
                      </label>
                      <label class="range-row compact">
                        <div class="range-header">
                          <span class="row-hint">Blur</span>
                          <span class="row-value">{bg.blurPx ?? 0}px</span>
                        </div>
                        <input
                          type="range"
                          aria-label={`${label} background blur`}
                          min="0"
                          max="16"
                          step="1"
                          value={bg.blurPx ?? 0}
                          disabled={controlsDisabled}
                          onInput={(e) =>
                            handleQuickBgAdjust(side, {
                              blurPx: Number((e.currentTarget as HTMLInputElement).value),
                            })
                          }
                        />
                      </label>
                    </div>
                  )}
                </div>
              ))}
            </div>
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
                  'Blur chat rows, messages, and profiles until hovered. Auto blurs only when you step away. Press Option+B / Alt+B anytime.',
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
                    { id: 'auto', label: 'Auto' },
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

            {settings.privacyMode === 'auto' && (
              <>
                <label
                  class={`inline-row sub-row ${controlsDisabled ? 'is-disabled' : ''}`}
                  onMouseEnter={(e) =>
                    startHoverTip(
                      e.currentTarget as HTMLElement,
                      'Blur the chat as soon as this window loses focus.',
                    )
                  }
                  onMouseLeave={clearHoverTip}
                  onPointerDown={clearHoverTip}
                >
                  <span class="row-hint">Window blur</span>
                  <span class="mini-switch">
                    <input
                      type="checkbox"
                      aria-label="Blur when window loses focus"
                      checked={settings.privacyBlurOnFocusLoss}
                      disabled={controlsDisabled}
                      onChange={(e) =>
                        update({
                          privacyBlurOnFocusLoss: (e.currentTarget as HTMLInputElement).checked,
                        })
                      }
                    />
                    <span class="mini-slider" />
                  </span>
                </label>

                <div
                  class="inline-row sub-row"
                  onMouseEnter={(e) =>
                    startHoverTip(
                      e.currentTarget as HTMLElement,
                      'Blur the chat after this many seconds without mouse or keyboard activity. Set 0 to turn off.',
                    )
                  }
                  onMouseLeave={clearHoverTip}
                  onPointerDown={clearHoverTip}
                >
                  <span class="row-hint">Idle after</span>
                  <span class="number-field">
                    <input
                      type="number"
                      inputMode="numeric"
                      aria-label="Idle seconds"
                      min={0}
                      max={3600}
                      step={1}
                      value={idleDraft}
                      disabled={controlsDisabled}
                      onInput={(e) => setIdleDraft((e.currentTarget as HTMLInputElement).value)}
                      onChange={(e) =>
                        commitIdleSeconds((e.currentTarget as HTMLInputElement).value)
                      }
                    />
                    <span class="number-unit">sec</span>
                  </span>
                </div>
              </>
            )}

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
              label="More animation"
              description="Slide, fade and pop animations for the sidebars, menus, like button and image viewer. Hover motion and Tactile press have their own switches."
              checked={settings.moreAnimation}
              disabled={controlsDisabled}
              onChange={(next) => changeMotion('moreAnimation', 'More animation', next)}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Right sidebar slide"
              description="Animate opening and closing the right info panel when clicking the 'i' button. Needs More animation."
              checked={settings.sidebarAnimation}
              disabled={controlsDisabled || !settings.moreAnimation}
              onChange={(sidebarAnimation) => update({ sidebarAnimation })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Hover motion"
              description="Lift and scale conversation rows and right-sidebar tabs when hovering."
              checked={settings.chatRowHover}
              disabled={controlsDisabled}
              noDivider={settings.chatRowHover}
              onChange={(next) => changeMotion('chatRowHover', 'Hover motion', next)}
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
              onChange={(next) => changeMotion('chatRowPress', 'Tactile press', next)}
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
              label="Type everywhere"
              description="Never lose focus on the chat bar. Clicking, switching chats, or typing anywhere jumps straight to the message box."
              checked={settings.instantType}
              disabled={controlsDisabled}
              onChange={(instantType) => update({ instantType })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Chat shortcuts"
              description="Alt+↑ or Alt+↓ opens the chat above or below. Alt+1 to Alt+9 opens that chat in the list. On Mac, use Option."
              checked={settings.threadShortcuts}
              disabled={controlsDisabled}
              onChange={(threadShortcuts) => update({ threadShortcuts })}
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
              label="Custom stickers"
              description="Adds a tab to Messenger's sticker picker with your own stickers. Add a picture with +, tap a sticker to send it."
              checked={settings.customStickers}
              disabled={controlsDisabled}
              onChange={(customStickers) => update({ customStickers })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />

            <MiniToggleRow
              label="Real stickers in encrypted chats"
              description="Send your stickers as real stickers in end-to-end encrypted chats. Other chats get a picture."
              checked={settings.realStickers}
              disabled={controlsDisabled || !settings.customStickers}
              onChange={(realStickers) => update({ realStickers })}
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
              description="Adds zoom, pan and rotate controls to Messenger's own photo viewer, in every chat. Messenger keeps the full photo carousel."
              checked={settings.mediaLightbox}
              disabled={controlsDisabled}
              onChange={(mediaLightbox) => update({ mediaLightbox })}
              onHoverStart={startHoverTip}
              onHoverEnd={clearHoverTip}
            />
          </section>
        </div>
      </div>

      {pendingMotion && (
        <ConfirmMotionModal
          label={pendingMotion.label}
          onConfirm={confirmMotion}
          onCancel={() => setPendingMotion(null)}
        />
      )}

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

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
  type HoverIntensity,
  type LiveStatus,
  type PolishSettings,
  type PrivacyMode,
  type SidebarBackground,
  type SkinId,
  type TopBarMode,
} from '../shared/settings';
import { ImageCropModal } from './ImageCropModal';

type SidebarSide = 'left' | 'right';

interface PendingCrop {
  side: SidebarSide;
  src: string;
}

interface MiniToggleRowProps {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

const MiniToggleRow: FunctionComponent<MiniToggleRowProps> = ({
  label,
  checked,
  disabled,
  onChange,
}) => (
  <label class={`toggle-row ${disabled ? 'is-disabled' : ''}`}>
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

export const PopupApp: FunctionComponent = () => {
  const leftFileInputRef = useRef<HTMLInputElement | null>(null);
  const rightFileInputRef = useRef<HTMLInputElement | null>(null);

  const [settings, setSettings] = useState<PolishSettings>({ ...DEFAULT_SETTINGS });
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [leftBg, setLeftBg] = useState<SidebarBackground | null>(null);
  const [rightBg, setRightBg] = useState<SidebarBackground | null>(null);
  const [pendingCrop, setPendingCrop] = useState<PendingCrop | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void Promise.all([
      getSettings(),
      getLiveStatus(),
      getLeftSidebarBg(),
      getRightSidebarBg(),
    ]).then(([s, st, lBg, rBg]) => {
      setSettings(s);
      setStatus(st);
      setLeftBg(lBg);
      setRightBg(rBg);
      setLoaded(true);
    });
  }, []);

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
    <div class="popup-root">
      <header class="popup-header">
        <div class="header-meta">
          <div class="title-line">
            <h1 class="popup-title">Messenger UX Revamp</h1>
            {status && <span class="live-dot" title="Connected to Messenger" />}
          </div>
          <div class="popup-subtitle">
            {status
              ? `${status.chatRowsCount} chats${status.activeConversationName ? ` · ${status.activeConversationName}` : ''}`
              : 'facebook.com/messages'}
          </div>
        </div>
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
      </header>

      <section class="panel">
        <div class="inline-row">
          <span class="section-label">Theme</span>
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

        <div class="inline-row">
          <span class="section-label">Top bar</span>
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

        <div class="inline-row">
          <span class="section-label">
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
      </section>

      <section class="panel">
        <div class="section-label">Sidebar Backgrounds</div>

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
              { side: 'right' as const, label: 'Right', bg: rightBg, inputRef: rightFileInputRef },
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

      <section class="panel list-panel">
        <MiniToggleRow
          label="Hover motion"
          checked={settings.chatRowHover}
          disabled={controlsDisabled}
          onChange={(chatRowHover) => update({ chatRowHover })}
        />

        {settings.chatRowHover && (
          <div class="inline-row sub-row">
            <span class="row-hint">Intensity</span>
            <div class="segmented">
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
          checked={settings.chatRowPress}
          disabled={controlsDisabled}
          onChange={(chatRowPress) => update({ chatRowPress })}
        />

        <MiniToggleRow
          label="Compact left rail"
          checked={settings.leftSidebarCollapsed}
          disabled={controlsDisabled}
          onChange={(leftSidebarCollapsed) => update({ leftSidebarCollapsed })}
        />

        <MiniToggleRow
          label="Rail hover tooltips"
          checked={settings.railTooltips}
          disabled={controlsDisabled}
          onChange={(railTooltips) => update({ railTooltips })}
        />

        <MiniToggleRow
          label="Right sidebar slide"
          checked={settings.sidebarAnimation}
          disabled={controlsDisabled}
          onChange={(sidebarAnimation) => update({ sidebarAnimation })}
        />

        <MiniToggleRow
          label="Instant type"
          checked={settings.instantType}
          disabled={controlsDisabled}
          onChange={(instantType) => update({ instantType })}
        />

        <MiniToggleRow
          label="Confirm quick like"
          checked={settings.likeConfirm}
          disabled={controlsDisabled}
          onChange={(likeConfirm) => update({ likeConfirm })}
        />

        <MiniToggleRow
          label="Right-click menus"
          checked={settings.rightClickMenus}
          disabled={controlsDisabled}
          onChange={(rightClickMenus) => update({ rightClickMenus })}
        />

        <MiniToggleRow
          label="Visual polish"
          checked={settings.nativePolish}
          disabled={controlsDisabled}
          onChange={(nativePolish) => update({ nativePolish })}
        />
      </section>

      <button type="button" class="footer-btn" onClick={openMessenger}>
        <span>Open Facebook Messages</span>
        <span class="arrow">↗</span>
      </button>
    </div>
  );
};

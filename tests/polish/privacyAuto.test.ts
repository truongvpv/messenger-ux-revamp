// SPDX-FileCopyrightText: 2026 Judas Desloria
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createPrivacyShieldController,
  PRIVACY_TOAST_ID,
  type PrivacyShieldController,
} from '../../src/polish/privacyShieldController';
import type { PrivacyMode } from '../../src/shared/settings';

interface Config {
  mode: PrivacyMode;
  blurOnFocusLoss: boolean;
  idleSeconds: number;
}

const shield = (): string | null => document.documentElement.getAttribute('data-mui-privacy');
const pressAltB = (): void => {
  document.dispatchEvent(
    new KeyboardEvent('keydown', { key: '∫', code: 'KeyB', altKey: true, bubbles: true }),
  );
};
const moveMouse = (): void => {
  document.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
};
const setDocumentHidden = (hidden: boolean): void => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('polish/privacyShieldController: auto mode', () => {
  let ctrl: PrivacyShieldController | null = null;

  function setup(partial: Partial<Config> = {}) {
    const config: Config = { mode: 'auto', blurOnFocusLoss: true, idleSeconds: 0, ...partial };
    const onModeChange = vi.fn((next: PrivacyMode) => {
      config.mode = next;
    });
    ctrl = createPrivacyShieldController(document, {
      isEnabled: () => true,
      getMode: () => config.mode,
      getBlurOnFocusLoss: () => config.blurOnFocusLoss,
      getIdleSeconds: () => config.idleSeconds,
      onModeChange,
    });
    ctrl.start();
    return { config, onModeChange };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML =
      '<div role="main"><div role="grid"><div role="row">hi</div></div></div>';
    document.documentElement.removeAttribute('data-mui-privacy');
    // A normal, focused window unless a test says otherwise
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  });

  afterEach(() => {
    ctrl?.destroy();
    ctrl = null;
    setDocumentHidden(false);
    vi.useRealTimers();
    document.getElementById(PRIVACY_TOAST_ID)?.remove();
    document.documentElement.removeAttribute('data-mui-privacy');
  });

  describe('hover reveal', () => {
    const sealed = (): boolean => document.documentElement.hasAttribute('data-mui-privacy-auto');

    it('is off while Auto blurs by itself', () => {
      setup({ idleSeconds: 5 });
      vi.advanceTimersByTime(5_000);
      expect(sealed()).toBe(true);
      moveMouse();
      expect(sealed()).toBe(false);

      window.dispatchEvent(new Event('blur'));
      moveMouse();
      expect(sealed()).toBe(true);
    });

    it('stays on for a shield switched on by hand, in Auto or On', () => {
      const { config } = setup();
      pressAltB();
      expect(shield()).toBe('on');
      expect(sealed()).toBe(false);

      pressAltB();
      config.mode = 'on';
      ctrl!.sync();
      expect(shield()).toBe('on');
      expect(sealed()).toBe(false);
    });

    it('is not left behind when the shield is taken down', () => {
      setup();
      window.dispatchEvent(new Event('blur'));
      ctrl!.destroy();
      expect(sealed()).toBe(false);
    });
  });

  describe('window focus', () => {
    it('blurs when the window loses focus and clears when it comes back', () => {
      setup();
      expect(shield()).toBeNull();

      window.dispatchEvent(new Event('blur'));
      expect(shield()).toBe('on');

      window.dispatchEvent(new Event('focus'));
      expect(shield()).toBeNull();
    });

    it('does nothing on focus loss when that option is switched off', () => {
      setup({ blurOnFocusLoss: false });
      window.dispatchEvent(new Event('blur'));
      expect(shield()).toBeNull();
    });

    it('blurs when the tab is hidden and clears when it is shown again', () => {
      setup();
      setDocumentHidden(true);
      expect(shield()).toBe('on');
      setDocumentHidden(false);
      expect(shield()).toBeNull();
    });

    it('ignores mouse movement while the window is unfocused', () => {
      setup();
      window.dispatchEvent(new Event('blur'));
      moveMouse();
      expect(shield()).toBe('on');
    });

    it('does nothing in Off mode and stays on in On mode', () => {
      const { config } = setup({ mode: 'off' });
      window.dispatchEvent(new Event('blur'));
      expect(shield()).toBeNull();
      window.dispatchEvent(new Event('focus'));

      config.mode = 'on';
      ctrl!.sync();
      expect(shield()).toBe('on');
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      expect(shield()).toBe('on');
    });

    it('does not show a toast for automatic blurs', () => {
      setup();
      window.dispatchEvent(new Event('blur'));
      expect(document.getElementById(PRIVACY_TOAST_ID)?.getAttribute('data-visible')).not.toBe(
        'true',
      );
    });
  });

  describe('focus moving into an embedded frame', () => {
    const focusFrame = (): HTMLIFrameElement => {
      const frame = document.createElement('iframe');
      document.body.appendChild(frame);
      frame.focus();
      return frame;
    };

    it('does not blur when focus only moves into an iframe of the page', () => {
      setup();
      const frame = focusFrame();
      expect(document.activeElement).toBe(frame);

      // The window still has focus: the browser fires blur because the frame took it over
      window.dispatchEvent(new Event('blur'));
      expect(shield()).toBeNull();
    });

    it('still blurs when the window really loses focus while an iframe is active', () => {
      setup();
      focusFrame();
      vi.mocked(document.hasFocus).mockReturnValue(false);

      window.dispatchEvent(new Event('blur'));
      expect(shield()).toBe('on');
    });
  });

  describe('starting without focus', () => {
    it('blurs at once when Messenger opens in a window that does not have focus', () => {
      vi.spyOn(document, 'hasFocus').mockReturnValue(false);
      setup();
      expect(shield()).toBe('on');

      window.dispatchEvent(new Event('focus'));
      expect(shield()).toBeNull();
    });

    it('blurs at once when Messenger opens in a hidden tab', () => {
      setDocumentHidden(true);
      document.documentElement.removeAttribute('data-mui-privacy');
      setup();
      expect(shield()).toBe('on');
    });

    it('does not blur at start when the window has focus', () => {
      setup();
      expect(shield()).toBeNull();
    });

    it('does not blur at start when blurring on focus loss is switched off', () => {
      vi.spyOn(document, 'hasFocus').mockReturnValue(false);
      setup({ blurOnFocusLoss: false });
      expect(shield()).toBeNull();
    });

    it('blurs when the user switches to Auto while the window has no focus', () => {
      vi.spyOn(document, 'hasFocus').mockReturnValue(false);
      const { config } = setup({ mode: 'off' });
      expect(shield()).toBeNull();

      config.mode = 'auto';
      ctrl!.sync();
      expect(shield()).toBe('on');
    });
  });

  describe('idle timer', () => {
    it('blurs after the idle time and clears on the next activity', () => {
      setup({ idleSeconds: 30 });
      vi.advanceTimersByTime(29_000);
      expect(shield()).toBeNull();
      vi.advanceTimersByTime(1_000);
      expect(shield()).toBe('on');

      moveMouse();
      expect(shield()).toBeNull();
    });

    it('starts counting again after activity ends an idle blur', () => {
      setup({ idleSeconds: 30 });
      vi.advanceTimersByTime(30_000);
      moveMouse();

      vi.advanceTimersByTime(29_000);
      expect(shield()).toBeNull();
      vi.advanceTimersByTime(1_000);
      expect(shield()).toBe('on');
    });

    it('postpones the blur while the user keeps interacting', () => {
      setup({ idleSeconds: 30 });
      vi.advanceTimersByTime(20_000);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));

      vi.advanceTimersByTime(29_000);
      expect(shield()).toBeNull();
      vi.advanceTimersByTime(1_000);
      expect(shield()).toBe('on');
    });

    it('is switched off by 0 seconds', () => {
      setup({ idleSeconds: 0 });
      vi.advanceTimersByTime(3_600_000);
      expect(shield()).toBeNull();
    });

    it('uses a new idle time after the setting changes', () => {
      const { config } = setup({ idleSeconds: 30 });
      config.idleSeconds = 10;
      ctrl!.sync();
      vi.advanceTimersByTime(10_000);
      expect(shield()).toBe('on');
    });

    it('keeps a focus-loss blur when the idle time passes, and clearing focus ends it', () => {
      setup({ idleSeconds: 30 });
      window.dispatchEvent(new Event('blur'));
      vi.advanceTimersByTime(60_000);
      expect(shield()).toBe('on');
      window.dispatchEvent(new Event('focus'));
      expect(shield()).toBeNull();
    });
  });

  describe('Alt+B in auto mode', () => {
    it('toggles a temporary blur without changing the saved mode', () => {
      const { config, onModeChange } = setup();

      pressAltB();
      expect(shield()).toBe('on');
      expect(document.getElementById(PRIVACY_TOAST_ID)?.textContent).toBe('Privacy Shield: ON');

      pressAltB();
      expect(shield()).toBeNull();
      expect(document.getElementById(PRIVACY_TOAST_ID)?.textContent).toBe('Privacy Shield: OFF');

      expect(onModeChange).not.toHaveBeenCalled();
      expect(config.mode).toBe('auto');
    });

    it('keeps a manual blur through focus changes and activity', () => {
      setup({ idleSeconds: 30 });
      pressAltB();
      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));
      moveMouse();
      vi.advanceTimersByTime(60_000);
      expect(shield()).toBe('on');
    });

    it('still switches between Off and On outside auto mode', () => {
      const { config, onModeChange } = setup({ mode: 'off' });
      pressAltB();
      expect(onModeChange).toHaveBeenCalledWith('on');
      expect(config.mode).toBe('on');
      expect(shield()).toBe('on');
    });
  });

  describe('leaving auto mode and cleanup', () => {
    it('drops the automatic blur and its timer when the mode changes to Off', () => {
      const { config } = setup({ idleSeconds: 30 });
      window.dispatchEvent(new Event('blur'));
      expect(shield()).toBe('on');

      config.mode = 'off';
      ctrl!.sync();
      expect(shield()).toBeNull();

      vi.advanceTimersByTime(120_000);
      expect(shield()).toBeNull();

      // Back to auto: nothing is left over from before
      config.mode = 'auto';
      ctrl!.sync();
      expect(shield()).toBeNull();
    });

    it('stops reacting after destroy', () => {
      setup({ idleSeconds: 30 });
      ctrl!.destroy();
      window.dispatchEvent(new Event('blur'));
      vi.advanceTimersByTime(60_000);
      expect(shield()).toBeNull();
    });
  });
});

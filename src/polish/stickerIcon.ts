let maskCounter = 0;

/**
 * The "add sticker" icon, redrawn as vector from the picture the user supplied: a rounded square with a
 * face, a bite taken out of the lower right corner and a circled plus in that gap. It paints with
 * `currentColor`, so the tab picks up the colour the surrounding CSS gives it.
 */
export function stickerLibraryIconSvg(size = 28): string {
  maskCounter += 1;
  const id = `mui-st-mask-${maskCounter}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" ` +
    `aria-hidden="true" focusable="false">` +
    `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">` +
    `<rect width="24" height="24" fill="#fff"/>` +
    `<circle cx="18.2" cy="18.2" r="6.7" fill="#000"/>` +
    `<ellipse cx="8.4" cy="9.3" rx="1.15" ry="1.55" fill="#000"/>` +
    `<ellipse cx="14.1" cy="9.3" rx="1.15" ry="1.55" fill="#000"/>` +
    `<path d="M7.4 13.6c1.5 2.2 4.4 2.8 6.4 1.2" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round"/>` +
    `</mask></defs>` +
    `<rect x="2.2" y="2.2" width="17.6" height="17.6" rx="4.8" fill="currentColor" mask="url(#${id})"/>` +
    `<circle cx="18.2" cy="18.2" r="4.7" fill="none" stroke="currentColor" stroke-width="1.5"/>` +
    `<path d="M18.2 16.1v4.2M16.1 18.2h4.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>` +
    `</svg>`
  );
}

/** A plain plus, used for the first tile of the sticker grid. */
export function plusIconSvg(size = 32): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" ` +
    `aria-hidden="true" focusable="false">` +
    `<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>` +
    `</svg>`
  );
}

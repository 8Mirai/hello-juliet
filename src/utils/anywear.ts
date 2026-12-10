/**
 * Helpers for the real Anywear (Decart) live-camera try-on.
 *
 * The in-page widget (loaded from index.html) opens Anywear in an iframe. If Anywear refuses
 * to be framed on a given host ("anywear.decart.ai refused to connect"), this popup launcher
 * opens the same live-camera studio in its own window, where framing rules do not apply and
 * the camera works normally.
 */

/** The Anywear web app that runs the live camera try-on. */
export const ANYWEAR_APP_URL = 'https://anywear.decart.ai/';

/**
 * OPTIONAL: if Anywear documents a URL query parameter that pre-loads a garment image,
 * put its name here (for example 'garment'). Left as null on purpose, because I could not
 * confirm a public parameter name; guessing one would silently do nothing.
 * When null, the garment is opened for you to drag in (Anywear's normal flow) and its
 * absolute URL is copied to the clipboard.
 */
export const ANYWEAR_GARMENT_PARAM: string | null = null;

export interface AnywearLaunchResult {
  /** false when the browser blocked the popup */
  opened: boolean;
  /** absolute garment image URL that was passed / copied, if any */
  garmentUrl: string | null;
  /** true when the URL was copied to the clipboard */
  copied: boolean;
}

/** Turns /assets/foo.png into https://mirrora-rust.vercel.app/assets/foo.png. */
export function toAbsoluteUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  if (url.startsWith('data:') || url.startsWith('blob:')) return null; // not reachable from another site
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return null;
  }
}

/**
 * Opens the real Anywear live-camera studio in a popup window.
 * IMPORTANT: call this directly inside a click handler (before any `await`),
 * otherwise browsers treat it as an unwanted popup and block it.
 */
export function launchAnywearPopup(garmentImageUrl?: string | null): AnywearLaunchResult {
  const garmentUrl = toAbsoluteUrl(garmentImageUrl);

  let target = ANYWEAR_APP_URL;
  if (garmentUrl && ANYWEAR_GARMENT_PARAM) {
    const u = new URL(ANYWEAR_APP_URL);
    u.searchParams.set(ANYWEAR_GARMENT_PARAM, garmentUrl);
    target = u.href;
  }

  const width = Math.min(520, window.screen.availWidth - 40);
  const height = Math.min(860, window.screen.availHeight - 60);
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));

  const popup = window.open(
    target,
    'mirrora-anywear',
    `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`
  );

  if (popup) {
    try {
      popup.opener = null; // the popup does not need access to this page
    } catch {
      /* ignore */
    }
    popup.focus();
  }

  // Best effort, fire-and-forget: copy the garment URL so it can be pasted/dragged into Anywear.
  let copied = false;
  if (garmentUrl && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(garmentUrl).then(
      () => undefined,
      () => undefined
    );
    copied = true;
  }

  return { opened: !!popup, garmentUrl, copied };
}

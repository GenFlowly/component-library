/** The Mac app (Unbiase Code) adds this to the window's user agent. */
export const DESKTOP_APP_MARKER = 'GenflowlyDesktop/';

/** Whether the page runs inside the Mac app, the only place coding agent steps run. */
export function isDesktopApp(userAgent?: string): boolean {
  const agent =
    userAgent ?? (typeof navigator === 'undefined' ? '' : navigator.userAgent);
  return agent.includes(DESKTOP_APP_MARKER);
}

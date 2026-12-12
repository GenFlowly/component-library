import { isDesktopApp } from './desktopApp';

describe('isDesktopApp', () => {
  it("reads the Mac app's marker in the user agent", () => {
    expect(
      isDesktopApp('Mozilla/5.0 Chrome/156.0 GenflowlyDesktop/0.1.0 runner/abc')
    ).toBe(true);
    expect(isDesktopApp('Mozilla/5.0 Chrome/156.0 Safari/537.36')).toBe(false);
  });

  it("uses the browser's user agent by default", () => {
    const original = navigator.userAgent;
    Object.defineProperty(window.navigator, 'userAgent', {
      value: `${original} GenflowlyDesktop/0.1.0`,
      configurable: true,
    });
    expect(isDesktopApp()).toBe(true);
    Object.defineProperty(window.navigator, 'userAgent', {
      value: original,
      configurable: true,
    });
    expect(isDesktopApp()).toBe(false);
  });
});

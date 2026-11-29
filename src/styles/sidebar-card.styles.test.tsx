import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

// Compile the two mixins the way a card's stylesheet includes them and read
// back the custom property each one declares. (The sass CLI, not its JS API:
// dart-sass's API breaks under jest's jsdom environment.)
function sidebarSurface(mixin: string): string {
  const root = path.join(__dirname, '..', '..');
  const css = execFileSync(
    process.execPath,
    [
      path.join(root, 'node_modules', 'sass', 'sass.js'),
      '--stdin',
      '--no-source-map',
      '--silence-deprecation=import',
      `--load-path=${root}`,
    ],
    {
      input: `@import 'src/styles/sidebar-card.scss'; .card { @include ${mixin}; }`,
      encoding: 'utf8',
    }
  );
  const rule = css.slice(css.indexOf('.card {'));
  const match = rule.match(/--sidebar-surface:\s*([\s\S]*?);/);
  if (!match) throw new Error(`no --sidebar-surface in\n${rule}`);
  return match[1].replace(/\s+/g, ' ');
}

describe('--sidebar-surface (the opaque colour sticky headers paint)', () => {
  // UA-43: the material token is translucent (alpha 0.78 light, 0.72 dark).
  // `rgb(from <token> r g b)` keeps that alpha, so the color-mix result was
  // translucent too and rows scrolling under a sticky group header showed
  // through it. The mix must start from the token's colour with the alpha
  // forced to 1.
  test.each([
    ['sidebar-card-props', '78%'],
    ['sidebar-card-props-dark', '72%'],
  ])(
    '%s mixes the material colour at full alpha over the background',
    (mixin, weight) => {
      const surface = sidebarSurface(mixin);
      expect(surface).toBe(
        `color-mix( in srgb, rgb(from var(--color-surface-translucent) r g b / 1) ${weight}, var(--color-background) )`
      );
    }
  );

  test('both themes keep the token file in sync with the hand-typed weights', () => {
    const themes = fs.readFileSync(path.join(__dirname, 'themes.scss'), 'utf8');
    // The weights above are the token's alpha: if the token changes, so must they.
    expect(themes).toMatch(
      /--color-surface-translucent: rgba\(243, 243, 246, 0\.78\);/
    );
    expect(themes).toMatch(
      /--color-surface-translucent: rgba\(38, 38, 42, 0\.72\);/
    );
  });
});

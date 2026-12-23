import path from 'path';
import { execFileSync } from 'child_process';

// The compiled stylesheet, through the sass CLI (dart-sass's JS API breaks
// under jest's jsdom environment).
function compiled(): string {
  const root = path.join(__dirname, '..', '..', '..', '..');
  return execFileSync(
    process.execPath,
    [
      path.join(root, 'node_modules', 'sass', 'sass.js'),
      '--no-source-map',
      '--silence-deprecation=import',
      `--load-path=${root}`,
      path.join(__dirname, 'VersionCommitBar.module.scss'),
    ],
    { encoding: 'utf8' }
  );
}

/** The declarations of every top-level `selector { … }` block, joined. */
function block(css: string, selector: string): string {
  const found: string[] = [];
  let from = css.indexOf(`\n${selector} {`);
  while (from >= 0) {
    found.push(css.slice(from, css.indexOf('}', from)));
    from = css.indexOf(`\n${selector} {`, from + 1);
  }
  if (found.length === 0) throw new Error(`no ${selector} in\n${css}`);
  return found.join('\n');
}

describe('VersionCommitBar in a host bar', () => {
  const css = compiled();

  test('keeps its one line: it never shrinks, so the host’s title gives way first', () => {
    const bar = block(css, '.bar');
    expect(bar).toContain('flex: none;');
    expect(bar).not.toContain('min-width: 0;');
    // Alone on a line narrower than itself, it still stays inside its host.
    expect(bar).toContain('max-width: 100%;');
  });

  test('History, the menu and Commit never wrap among themselves', () => {
    const actions = block(css, '.actions');
    expect(actions).toContain('flex: none;');
    expect(actions).not.toContain('flex-wrap: wrap;');
  });

  test('under 640 px History still folds into the menu', () => {
    const narrow = css.slice(css.indexOf('@container (max-width: 639.98px)'));
    const rule = narrow.slice(0, narrow.indexOf('\n}'));
    expect(rule).toMatch(/\.actions \.wideOnly \{\s*display: none;/);
    expect(rule).toMatch(/\.actions \.more \{\s*display: flex;/);
  });
});

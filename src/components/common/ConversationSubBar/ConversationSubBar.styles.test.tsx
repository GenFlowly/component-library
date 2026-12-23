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
      path.join(__dirname, 'ConversationSubBar.module.scss'),
    ],
    { encoding: 'utf8' }
  );
}

/** The declarations of every `selector { … }` block in `css`, joined. */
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

describe('ConversationSubBar title', () => {
  const css = compiled();

  test('with turns it is capped to leave room for the crumb and the stepper', () => {
    const title = block(css, '.title');
    expect(title).toContain('flex: none;');
    expect(title).toContain('max-width: calc(100% - 20rem);');
    expect(title).toContain('text-overflow: ellipsis;');
  });

  test('with no turns it takes the room the actions leave, cut only when that runs out', () => {
    const title = block(css, '.noTurns .title');
    expect(title).toContain('flex: 0 1 auto;');
    expect(title).toContain('min-width: 0;');
    expect(title).toContain('max-width: none;');
  });

  test('the actions stay at the right end', () => {
    expect(block(css, '.spacer')).toContain('flex: 1 1 auto;');
  });
});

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
      path.join(__dirname, 'PartBox.module.scss'),
    ],
    { encoding: 'utf8' }
  );
}

/** The declarations of every `selector { … }` block in `css`, joined. */
function block(css: string, selector: string): string {
  const found: string[] = [];
  let from = css.indexOf(`${selector} {`);
  while (from >= 0) {
    found.push(css.slice(from, css.indexOf('}', from)));
    from = css.indexOf(`${selector} {`, from + 1);
  }
  if (found.length === 0) throw new Error(`no ${selector} in\n${css}`);
  return found.join('\n');
}

const rem = (value: string) => Number(value.replace('rem', '')) * 16;

describe('PartBox header layout', () => {
  const css = compiled();
  const query = css.match(
    /@container part-box \(max-width: ([\d.]+rem)\) \{([\s\S]*?)\n\}/
  );

  test('the container rule compiles to a real width', () => {
    expect(query).not.toBeNull();
  });

  test('the picker row keeps a minimum width while the radios share its line', () => {
    const picker = block(css.slice(0, css.indexOf('@container')), '.picker');
    const min = picker.match(/min-width: ([\d.]+rem);/);
    expect(min).not.toBeNull();
    expect(rem(min![1])).toBeGreaterThanOrEqual(22 * 16);
    expect(picker).toMatch(/flex: 1 1 [\d.]+rem;/);
  });

  // Beside the pinned number field the row would squeeze the name to
  // "Concise markdown a… · by ma…"
  test('a box as wide as the sheet (~750px) puts the radios on their own line', () => {
    const [, width, body] = query!;
    expect(rem(width)).toBeGreaterThan(750);
    expect(block(body, '.radios')).toContain('order: 2;');
    expect(block(body, '.radios')).toContain('flex-basis: 100%;');
    expect(block(body, '.menu')).toContain('order: 1;');
  });

  test('on its own line the picker takes the row beside ⋯ and can shrink on a phone', () => {
    const picker = block(query![2], '.picker');
    expect(picker).toContain('flex: 1 1 0;');
    expect(picker).toContain('min-width: 0;');
    expect(picker).toContain('max-width: none;');
  });

  test('narrow, the owner wraps under the name instead of both being cut', () => {
    const body = query![2];
    const value = block(body, '.value');
    expect(value).toContain('flex-wrap: wrap;');
    expect(value).toContain('overflow: hidden;');
    const picker = block(body, '.picker');
    expect(picker).toContain('height: auto;');
    expect(picker).toContain('min-height: 42px;');
  });

  test('narrow, the "·" fills the gap before the owner and is clipped at a line start', () => {
    const body = query![2];
    const gap = block(body, '.value').match(/column-gap: (\d+px);/)?.[1];
    expect(gap).toBeDefined();
    expect(block(body, '.name + .owner')).toContain(`margin-left: -${gap};`);
    const dot = block(body, '.name + .owner::before');
    expect(dot).toContain(`width: ${gap};`);
    expect(dot).toContain('content: "·";');
  });

  test('wide, name and owner keep one line', () => {
    const wide = css.slice(0, css.indexOf('@container'));
    const value = block(wide, '.value');
    expect(value).not.toContain('flex-wrap');
    expect(block(wide, '.owner')).toContain('white-space: nowrap;');
    expect(block(wide, '.name + .owner::before')).toContain('content: "· ";');
  });

  test('the header wraps', () => {
    expect(block(css, '.header')).toContain('flex-wrap: wrap;');
  });
});

import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

// The published package is the webpack bundle, not this source: ts-loader
// compiles it to ES5 while its dependencies keep native classes, which the
// source-level tests (Babel, native classes) can't see. The pipeline builds
// before `npm test`; a local run without a fresh build skips these.
const BUNDLE = path.resolve(__dirname, '..', require('../package.json').main);

function newestSourceTime(dir: string): number {
  let newest = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const time = entry.isDirectory()
      ? newestSourceTime(full)
      : /\.test\.|\.stories\./.test(entry.name)
        ? 0
        : fs.statSync(full).mtimeMs;
    if (time > newest) newest = time;
  }
  return newest;
}

function bundleState(): 'fresh' | 'missing' | 'stale' {
  if (!fs.existsSync(BUNDLE)) return 'missing';
  return fs.statSync(BUNDLE).mtimeMs >= newestSourceTime(__dirname)
    ? 'fresh'
    : 'stale';
}

const state = bundleState();
if (state !== 'fresh' && process.env.CI) {
  throw new Error(
    `The built bundle is ${state}: run the build before the tests`
  );
}
const describeBundle = state === 'fresh' ? describe : describe.skip;

describeBundle('the built bundle', () => {
  beforeAll(() => {
    // jsdom has no layout; CodeMirror measures through these
    const rect = {
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    };
    Range.prototype.getClientRects = (() =>
      Object.assign([rect], {
        item: () => rect,
      })) as unknown as () => DOMRectList;
    Range.prototype.getBoundingClientRect = () => rect as DOMRect;
  });

  test('BlockEditor draws a part box through renderPart, and inserts another', async () => {
    const library = jest.requireActual(BUNDLE);
    const { BlockEditor } = library;
    const handle = React.createRef<any>();
    const onChange = jest.fn();
    render(
      <BlockEditor
        ref={handle}
        value={[
          { type: 'text', text: 'Your thought process -' },
          { type: 'part', partId: 'PRT-citations', version: null },
          { type: 'text', text: 'The end.' },
        ]}
        onChange={onChange}
        renderPart={(block: { partId: string }) => (
          <div data-testid="part-box">{block.partId}</div>
        )}
      />
    );
    expect(await screen.findByTestId('part-box')).toHaveTextContent(
      'PRT-citations'
    );
    await waitFor(() =>
      expect(document.querySelector('.cm-blockHeading')).toHaveTextContent(
        'Your thought process -'
      )
    );

    act(() => {
      handle.current.insertPartAt('end', {
        type: 'part',
        partId: 'PRT-format',
        version: 2,
      });
    });
    expect(onChange).toHaveBeenLastCalledWith([
      { type: 'text', text: 'Your thought process -' },
      { type: 'part', partId: 'PRT-citations', version: null },
      { type: 'text', text: 'The end.' },
      { type: 'part', partId: 'PRT-format', version: 2 },
    ]);
  });
});

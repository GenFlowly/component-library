import React from 'react';
import { render } from '@testing-library/react';
import '@testing-library/jest-dom';
import TextContainerCore, { REHYPE_PLUGINS } from './TextContainerCore';

// A reply, or the draft an Approval shows, comes from the model, which may
// have read untrusted text. react-markdown shows HTML in it as text and drops
// javascript: links only while nothing turns raw HTML on or replaces its URL
// filter, so these props are what keep it that way.
const mockMarkdownProps: any[] = [];
jest.mock('react-markdown', () => (props: any) => {
  mockMarkdownProps.push(props);
  return <div data-testid="markdown-content">{props.children}</div>;
});
jest.mock('remark-gfm', () => () => {});
jest.mock('remark-math', () => () => {});
jest.mock('rehype-highlight', () => () => {});
jest.mock('rehype-katex', () => () => {});

describe('TextContainerCore with untrusted text', () => {
  beforeEach(() => {
    mockMarkdownProps.length = 0;
  });

  test('raw HTML stays off and links keep the default URL filter', () => {
    render(
      <TextContainerCore
        content="<script>window.__ran = 1</script>"
        data-testid="card"
      />
    );
    const props = mockMarkdownProps[mockMarkdownProps.length - 1];
    const pluginNames = (props.rehypePlugins ?? []).map(
      (p: any) => (Array.isArray(p) ? p[0] : p)?.name
    );
    expect(pluginNames).not.toContain('rehypeRaw');
    expect(props.rehypePlugins ?? []).toHaveLength(REHYPE_PLUGINS.length);
    expect(props.urlTransform).toBeUndefined();
    expect(props.skipHtml).not.toBe(false);
    expect(props.allowElement).toBeUndefined();
    expect(props.allowedElements).toBeUndefined();
  });
});

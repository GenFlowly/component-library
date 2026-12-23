import React from 'react';
import { render } from '@testing-library/react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import TextEditorCore, { type TextEditorHandle } from './TextEditorCore';

// jest.setup.js stubs CodeMirror out; these tests read real extensions
jest.unmock('@codemirror/view');
jest.unmock('@codemirror/state');

const mockEditorProps: any[] = [];
jest.mock('@uiw/react-markdown-editor', () => {
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: ReactActual.forwardRef((props: any, _ref: any) => {
      mockEditorProps.push(props);
      return <div data-testid="markdown-editor" />;
    }),
  };
});

const lastEditorProps = () => mockEditorProps[mockEditorProps.length - 1];

const mockCodeMirrorProps: any[] = [];
jest.mock('@uiw/react-codemirror', () => {
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: ReactActual.forwardRef((props: any, _ref: any) => {
      mockCodeMirrorProps.push(props);
      return <div data-testid="codemirror" />;
    }),
  };
});
const lastCodeMirrorProps = () =>
  mockCodeMirrorProps[mockCodeMirrorProps.length - 1];

// The bottom scroll margins the editor's extensions ask CodeMirror to keep
const bottomScrollMargins = (extensions: any) =>
  EditorState.create({ extensions })
    .facet(EditorView.scrollMargins)
    .map(source => source({} as EditorView)?.bottom);

describe('TextEditorCore', () => {
  beforeEach(() => {
    mockEditorProps.length = 0;
    mockCodeMirrorProps.length = 0;
  });

  test('the composer keeps its host controls in view below the caret', () => {
    render(
      <TextEditorCore
        id="e"
        value=""
        onChange={jest.fn()}
        variant="composer"
        height="auto"
      />
    );

    expect(bottomScrollMargins(lastEditorProps().extensions)).toEqual([64]);
    expect(lastEditorProps().height).toBe('auto');
  });

  test('other editors keep no extra room', () => {
    render(<TextEditorCore id="e" value="" onChange={jest.fn()} />);

    expect(bottomScrollMargins(lastEditorProps().extensions)).toEqual([]);
  });

  test('the existing variants stay on the markdown editor with its full setup', () => {
    render(<TextEditorCore id="e" value="" onChange={jest.fn()} />);
    const props = lastEditorProps();
    expect(props.reExtensions).toBeUndefined();
    expect(props.basicSetup).toBeUndefined();
    expect(props.theme).toBeUndefined();
    expect(mockCodeMirrorProps).toHaveLength(0);
  });

  test('the document variant is plain prose: no markdown language, toolbar, gutters or code habits', () => {
    const onChange = jest.fn();
    const { container, rerender } = render(
      <TextEditorCore id="e" value="" onChange={onChange} variant="document" />
    );
    // CodeMirror without the markdown editor: no markdown language (its code
    // styling), no toolbar, no preview
    expect(mockEditorProps).toHaveLength(0);
    const props = lastCodeMirrorProps();
    expect(props.basicSetup).toMatchObject({
      lineNumbers: false,
      foldGutter: false,
      highlightActiveLine: false,
      closeBrackets: false,
      autocompletion: false,
    });
    expect(props.theme).toBe('none');
    expect(container.firstChild).toHaveClass('document');

    // Stable props across a re-render: CodeMirror never reconfigures
    rerender(
      <TextEditorCore id="e" value="" onChange={onChange} variant="document" />
    );
    const again = lastCodeMirrorProps();
    expect(again.extensions).toBe(props.extensions);
    expect(again.onChange).toBe(props.onChange);
    expect(again.basicSetup).toBe(props.basicSetup);
  });

  test('extra extensions come after the variant’s own', () => {
    const extra = [EditorView.scrollMargins.of(() => ({ bottom: 7 }))];
    render(
      <TextEditorCore
        id="e"
        value=""
        onChange={jest.fn()}
        variant="composer"
        height="auto"
        extensions={extra}
      />
    );
    expect(bottomScrollMargins(lastEditorProps().extensions)).toEqual([64, 7]);
  });

  test('the handle exposes the view (null before it mounts)', () => {
    const ref = React.createRef<TextEditorHandle>();
    render(<TextEditorCore ref={ref} id="e" value="" onChange={jest.fn()} />);
    expect(ref.current!.view()).toBeNull();
  });
});

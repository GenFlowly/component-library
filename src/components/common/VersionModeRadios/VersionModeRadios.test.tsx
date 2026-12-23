import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import VersionModeRadios from './VersionModeRadios';
import { savedVersionText } from './savedVersionText';

function Host({
  initial = null,
  latestVersion,
  onChange,
  disabled,
}: {
  initial?: number | null;
  latestVersion?: number | null;
  onChange?: (version: number | null) => void;
  disabled?: boolean;
}) {
  const [version, setVersion] = React.useState<number | null>(initial);
  return (
    <VersionModeRadios
      version={version}
      latestVersion={latestVersion}
      onChange={next => {
        onChange?.(next);
        setVersion(next);
      }}
      name="ref-version"
      disabled={disabled}
      data-testid="radios"
    />
  );
}

describe('VersionModeRadios', () => {
  test('while following, Follow latest version is checked and there is no number field', () => {
    render(<Host />);
    expect(screen.getByLabelText('Follow latest version')).toBeChecked();
    expect(screen.getByLabelText('Pin to version')).not.toBeChecked();
    expect(
      screen.queryByTestId('radios-version-input')
    ).not.toBeInTheDocument();
  });

  test('pinning starts at the latest version and shows the number field', () => {
    const onChange = jest.fn();
    render(<Host latestVersion={4} onChange={onChange} />);
    fireEvent.click(screen.getByTestId('radios-pin-version'));
    expect(onChange).toHaveBeenLastCalledWith(4);
    expect(screen.getByTestId('radios-version-input')).toHaveValue(4);
    expect(screen.getByTestId('radios-pin-version')).toBeChecked();
  });

  test('pinning without a known latest starts at 1', () => {
    const onChange = jest.fn();
    render(<Host latestVersion={null} onChange={onChange} />);
    fireEvent.click(screen.getByTestId('radios-pin-version'));
    expect(onChange).toHaveBeenLastCalledWith(1);
  });

  test('the number field never goes below 1, and following clears the pin', () => {
    const onChange = jest.fn();
    render(<Host initial={3} onChange={onChange} />);
    const field = screen.getByTestId('radios-version-input');
    fireEvent.change(field, { target: { value: '2' } });
    expect(onChange).toHaveBeenLastCalledWith(2);
    fireEvent.change(field, { target: { value: '0' } });
    expect(onChange).toHaveBeenLastCalledWith(1);
    fireEvent.change(field, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(1);

    fireEvent.click(screen.getByTestId('radios-follow-latest'));
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(
      screen.queryByTestId('radios-version-input')
    ).not.toBeInTheDocument();
  });

  test('a known highest version caps the number field', () => {
    const onChange = jest.fn();
    render(
      <VersionModeRadios
        version={2}
        maxVersion={4}
        onChange={onChange}
        name="n"
        data-testid="radios"
      />
    );
    const field = screen.getByTestId('radios-version-input');
    expect(field).toHaveAttribute('max', '4');
    fireEvent.change(field, { target: { value: '9' } });
    expect(onChange).toHaveBeenLastCalledWith(4);
    fireEvent.change(field, { target: { value: '3' } });
    expect(onChange).toHaveBeenLastCalledWith(3);
  });

  test('no cap without one: the step settings’ field has no max', () => {
    render(<Host initial={2} />);
    expect(screen.getByTestId('radios-version-input')).not.toHaveAttribute(
      'max'
    );
  });

  test('both radios share the group name', () => {
    render(<Host />);
    expect(screen.getByTestId('radios-follow-latest')).toHaveAttribute(
      'name',
      'ref-version'
    );
    expect(screen.getByTestId('radios-pin-version')).toHaveAttribute(
      'name',
      'ref-version'
    );
  });

  test('disabled turns off the radios and the number field', () => {
    render(<Host initial={2} disabled />);
    expect(screen.getByTestId('radios-follow-latest')).toBeDisabled();
    expect(screen.getByTestId('radios-pin-version')).toBeDisabled();
    expect(screen.getByTestId('radios-version-input')).toBeDisabled();
  });

  test('labels come from the host, and the number field can be named', () => {
    render(
      <VersionModeRadios
        version={5}
        onChange={() => {}}
        name="n"
        labels={{
          followLatest: 'Immer neueste',
          pinToVersion: 'Version festlegen',
          versionField: 'Version',
        }}
        data-testid="radios"
      />
    );
    expect(screen.getByLabelText('Immer neueste')).not.toBeChecked();
    expect(screen.getByLabelText('Version festlegen')).toBeChecked();
    expect(screen.getByRole('spinbutton', { name: 'Version' })).toHaveValue(5);
  });

  test('row puts the choices side by side', () => {
    const { container } = render(
      <VersionModeRadios
        version={null}
        onChange={() => {}}
        name="n"
        direction="row"
      />
    );
    expect(container.firstChild).toHaveClass('versionMode', 'row');
  });
});

describe('savedVersionText', () => {
  const saved = {
    text: 'Latest text.',
    preview: 'Latest…',
    versionTexts: { 2: 'Second text.' },
  };

  test('following or pinning the latest gives the latest text', () => {
    expect(savedVersionText(saved, 3, null)).toBe('Latest text.');
    expect(savedVersionText(saved, 3, 3)).toBe('Latest text.');
  });

  test('a pinned older version gives that version’s text, or nothing', () => {
    expect(savedVersionText(saved, 3, 2)).toBe('Second text.');
    expect(savedVersionText(saved, 3, 1)).toBeUndefined();
  });

  test('the preview stands in for an unknown full text', () => {
    expect(savedVersionText({ preview: 'Start…' }, 3, null)).toBe('Start…');
    expect(savedVersionText(undefined, 3, null)).toBeUndefined();
  });
});

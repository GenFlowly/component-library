import React from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { Toast } from './Toast';
import '@testing-library/jest-dom';

describe('Toast Component', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  const mockOnRemove = jest.fn();
  const defaultToast = {
    id: 'toast-1',
    message: 'Test Message',
    duration: 2000,
  };

  test('renders with message', () => {
    render(
      <Toast
        toast={defaultToast}
        onRemove={mockOnRemove}
        data-testid="test-toast"
      />
    );

    const toast = screen.getByTestId('test-toast');
    expect(toast).toBeInTheDocument();
    expect(toast).toHaveTextContent('Test Message');
    expect(toast).toHaveAttribute('role', 'status');
  });

  test('calls onRemove after duration + animation time', () => {
    render(
      <Toast
        toast={defaultToast}
        onRemove={mockOnRemove}
        data-testid="test-toast"
      />
    );

    // Fast-forward past the duration (2000ms)
    act(() => {
      jest.advanceTimersByTime(2000);
    });

    // Should be exiting but not removed yet (animation takes 300ms)
    // Note: we can't easily check 'exiting' state without coupling to class name,
    // but mockOnRemove should NOT have been called yet.
    expect(mockOnRemove).not.toHaveBeenCalled();

    // Fast-forward past animation (300ms)
    act(() => {
      jest.advanceTimersByTime(300);
    });

    expect(mockOnRemove).toHaveBeenCalledTimes(1);
    expect(mockOnRemove).toHaveBeenCalledWith('toast-1');
  });

  test('uses default duration if not provided', () => {
    const noDurationToast = { id: 'toast-2', message: 'Default Duration' };
    render(
      <Toast
        toast={noDurationToast}
        onRemove={mockOnRemove}
        data-testid="test-toast"
      />
    );

    // Default duration is usually 3000ms
    act(() => {
      jest.advanceTimersByTime(3000);
    });

    expect(mockOnRemove).not.toHaveBeenCalled();

    // + 300ms animation
    act(() => {
      jest.advanceTimersByTime(300);
    });

    expect(mockOnRemove).toHaveBeenCalledTimes(1);
  });

  test('the old shape renders the bare message, with no buttons', () => {
    render(
      <Toast
        toast={defaultToast}
        onRemove={mockOnRemove}
        data-testid="test-toast"
      />
    );

    const toast = screen.getByTestId('test-toast');
    expect(toast.firstChild).toEqual(document.createTextNode('Test Message'));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  describe('with actions', () => {
    const onUpdate = jest.fn();
    const onLater = jest.fn();
    const actionToast = {
      id: 'toast-3',
      message: 'Version 2 is available.',
      sticky: true,
      actions: [
        { label: 'Update', onClick: onUpdate, primary: true },
        { label: 'Not now', onClick: onLater },
      ],
    };

    test('renders each action as a named button, and a named close button', () => {
      render(<Toast toast={actionToast} onRemove={mockOnRemove} />);

      expect(screen.getByRole('status')).toHaveTextContent(
        'Version 2 is available.'
      );
      expect(screen.getByRole('button', { name: 'Update' })).toHaveAttribute(
        'type',
        'button'
      );
      expect(
        screen.getByRole('button', { name: 'Not now' })
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    });

    test('an action runs its onClick, then removes the toast', () => {
      const calls: string[] = [];
      onUpdate.mockImplementation(() => calls.push('onClick'));
      const onRemove = jest.fn(() => calls.push('onRemove'));
      render(<Toast toast={actionToast} onRemove={onRemove} />);

      fireEvent.click(screen.getByRole('button', { name: 'Update' }));

      expect(calls).toEqual(['onClick', 'onRemove']);
      expect(onRemove).toHaveBeenCalledWith('toast-3');
      expect(onLater).not.toHaveBeenCalled();
    });

    test('a sticky toast never removes itself', () => {
      render(<Toast toast={actionToast} onRemove={mockOnRemove} />);

      act(() => {
        jest.advanceTimersByTime(60 * 60 * 1000);
      });

      expect(mockOnRemove).not.toHaveBeenCalled();
      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    test('a sticky toast ignores a duration', () => {
      render(
        <Toast
          toast={{ ...actionToast, duration: 1000 }}
          onRemove={mockOnRemove}
        />
      );

      act(() => {
        jest.advanceTimersByTime(10000);
      });

      expect(mockOnRemove).not.toHaveBeenCalled();
    });

    test('the close button removes the toast without running an action', () => {
      render(<Toast toast={actionToast} onRemove={mockOnRemove} />);

      fireEvent.click(screen.getByRole('button', { name: 'Close' }));

      expect(mockOnRemove).toHaveBeenCalledWith('toast-3');
      expect(onUpdate).not.toHaveBeenCalled();
      expect(onLater).not.toHaveBeenCalled();
    });

    test('a sticky toast without actions has only the close button', () => {
      render(
        <Toast
          toast={{ id: 'toast-4', message: 'Downloading…', sticky: true }}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getAllByRole('button')).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    });

    test('a toast with actions but not sticky still times out, with no close button', () => {
      render(
        <Toast
          toast={{ ...actionToast, sticky: false, duration: 1000 }}
          onRemove={mockOnRemove}
        />
      );

      expect(
        screen.queryByRole('button', { name: 'Close' })
      ).not.toBeInTheDocument();
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      act(() => {
        jest.advanceTimersByTime(300);
      });
      expect(mockOnRemove).toHaveBeenCalledWith('toast-3');
    });
  });

  describe('with progress', () => {
    test('shows a bar at the fraction, as a percentage for assistive tech', () => {
      render(
        <Toast
          toast={{
            id: 'p',
            message: 'Downloading… 43%',
            sticky: true,
            progress: 0.43,
          }}
          onRemove={mockOnRemove}
        />
      );

      const bar = screen.getByRole('progressbar');
      expect(bar).toHaveAttribute('aria-valuenow', '43');
      expect(bar.firstChild).toHaveStyle({ width: '43%' });
      expect(screen.getByRole('status')).toHaveTextContent('Downloading… 43%');
    });

    test('clamps a fraction outside 0 to 1', () => {
      render(
        <Toast
          toast={{ id: 'p', message: 'Done', progress: 1.5 }}
          onRemove={mockOnRemove}
        />
      );

      expect(screen.getByRole('progressbar')).toHaveAttribute(
        'aria-valuenow',
        '100'
      );
    });

    test('null is a bar with no value: the whole is not known yet', () => {
      render(
        <Toast
          toast={{ id: 'p', message: 'Downloading…', progress: null }}
          onRemove={mockOnRemove}
        />
      );

      const bar = screen.getByRole('progressbar');
      expect(bar).not.toHaveAttribute('aria-valuenow');
      expect(bar.firstChild).not.toHaveAttribute('style');
    });

    test('no progress means no bar', () => {
      render(<Toast toast={defaultToast} onRemove={mockOnRemove} />);

      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    });
  });

  test('cleans up timers on unmount', () => {
    const { unmount } = render(
      <Toast
        toast={defaultToast}
        onRemove={mockOnRemove}
        data-testid="test-toast"
      />
    );

    unmount();

    // Advance time - should not crash or call onRemove
    act(() => {
      jest.advanceTimersByTime(5000);
    });

    expect(mockOnRemove).not.toHaveBeenCalled();
  });
});

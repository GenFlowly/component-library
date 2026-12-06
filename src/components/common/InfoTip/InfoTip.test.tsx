import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import InfoTip from './InfoTip';

describe('InfoTip', () => {
  test('shows its explanation on hover, not before', () => {
    render(<InfoTip text="How much the wording may vary." data-testid="tip" />);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(screen.getByTestId('tip-icon')).toHaveAttribute(
      'aria-label',
      'How much the wording may vary.'
    );
    fireEvent.mouseEnter(screen.getByTestId('tip'));
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      'How much the wording may vary.'
    );
    fireEvent.mouseLeave(screen.getByTestId('tip'));
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  test('a click keeps it open and does not reach the label around it', () => {
    const onChange = jest.fn();
    render(
      <label>
        Creativity
        <InfoTip text="How much the wording may vary." data-testid="tip" />
        <input type="checkbox" onChange={onChange} />
      </label>
    );
    fireEvent.click(screen.getByTestId('tip-icon'));
    fireEvent.mouseLeave(screen.getByTestId('tip'));
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('inside a button it is not a button of its own', () => {
    const onClick = jest.fn();
    render(
      <button type="button" onClick={onClick}>
        LLM step
        <InfoTip text="One model call." inButton data-testid="tip" />
      </button>
    );
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button')).toHaveAccessibleName(
      'LLM step One model call.'
    );
    fireEvent.mouseEnter(screen.getByTestId('tip'));
    expect(screen.getByRole('tooltip')).toHaveTextContent('One model call.');
    fireEvent.click(screen.getByTestId('tip-icon'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

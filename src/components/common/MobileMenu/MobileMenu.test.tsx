import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import MobileMenu from './MobileMenu';

describe('MobileMenu', () => {
  test('shows its content under an accessible name, with no visible title and no close button', () => {
    render(
      <MobileMenu title="History" onOpenAppMenu={jest.fn()}>
        <div data-testid="context-stub">Conversations</div>
      </MobileMenu>
    );

    expect(screen.getByRole('dialog', { name: 'History' })).toBeInTheDocument();
    expect(screen.queryByText('History')).not.toBeInTheDocument();
    expect(screen.getByTestId('context-stub')).toBeInTheDocument();
    expect(screen.queryByTestId('mobile-menu-close')).not.toBeInTheDocument();
  });

  test('hamburger asks for the app menu and stays on the context view', () => {
    const onOpenAppMenu = jest.fn();
    render(
      <MobileMenu title="History" onOpenAppMenu={onOpenAppMenu}>
        <div data-testid="context-stub">Conversations</div>
      </MobileMenu>
    );

    fireEvent.click(screen.getByTestId('mobile-menu-app-toggle'));

    expect(onOpenAppMenu).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('context-stub')).toBeInTheDocument();
  });

  test('Escape fires onClose', () => {
    const onClose = jest.fn();
    render(
      <MobileMenu title="History" onOpenAppMenu={jest.fn()} onClose={onClose}>
        <div>Conversations</div>
      </MobileMenu>
    );

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('shows the action as a floating + named after it', () => {
    const onClick = jest.fn();
    render(
      <MobileMenu
        title="History"
        action={{ label: 'New chat', onClick, 'data-testid': 'menu-action' }}
        onOpenAppMenu={jest.fn()}
      >
        <div>Conversations</div>
      </MobileMenu>
    );

    const fab = screen.getByRole('button', { name: 'New chat' });
    expect(fab).toBe(screen.getByTestId('menu-action'));
    expect(fab).not.toHaveTextContent('New chat');
    fireEvent.click(fab);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('shows no floating + without an action', () => {
    render(
      <MobileMenu title="Settings" onOpenAppMenu={jest.fn()}>
        <div>Sections</div>
      </MobileMenu>
    );

    expect(screen.queryByTestId('mobile-menu-action')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});

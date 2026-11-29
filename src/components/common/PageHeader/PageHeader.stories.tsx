import React from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import PageHeader, { pageHeaderStyles } from './PageHeader';
import PillButton from '../PillButton/PillButton';
import { ICONS } from '../../../constants/icons';

const meta: Meta<typeof PageHeader> = {
  title: 'Components/PageHeader',
  component: PageHeader,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof PageHeader>;

export const Default: Story = {
  args: {
    title: 'Conversations',
  },
};

// Headers in the app pass their buttons with pageHeaderStyles.actionButton,
// the opaque pill that reads on the slate band; the stories do the same so
// the band and the pills are checked together
export const WithActions: Story = {
  args: {
    title: 'Team settings',
  },
  render: args => (
    <PageHeader
      {...args}
      actions={
        <>
          <PillButton
            label="Invite member"
            icon={ICONS.USER_CIRCLE}
            variant="primary"
            className={pageHeaderStyles.actionButton}
          />
          <PillButton
            label="Export"
            icon={ICONS.COPY}
            variant="secondary"
            className={pageHeaderStyles.actionButton}
          />
        </>
      }
    />
  ),
};

export const LongTitle: Story = {
  args: {
    title:
      'A very long page title that should truncate gracefully when it runs out of horizontal space in the header',
  },
  render: args => (
    <PageHeader
      {...args}
      actions={
        <PillButton
          label="Edit"
          variant="secondary"
          className={pageHeaderStyles.actionButton}
        />
      }
    />
  ),
};

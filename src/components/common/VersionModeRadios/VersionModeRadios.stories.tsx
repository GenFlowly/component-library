import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import VersionModeRadios from './VersionModeRadios';

function Hosted({
  initial = null,
  direction,
  disabled,
}: {
  initial?: number | null;
  direction?: 'column' | 'row';
  disabled?: boolean;
}) {
  const [version, setVersion] = useState<number | null>(initial);
  return (
    <div style={{ padding: 24 }}>
      <VersionModeRadios
        version={version}
        latestVersion={4}
        maxVersion={4}
        onChange={setVersion}
        name={`story-${direction ?? 'column'}-${initial ?? 'latest'}`}
        direction={direction}
        disabled={disabled}
      />
    </div>
  );
}

const meta: Meta<typeof VersionModeRadios> = {
  title: 'Components/VersionModeRadios',
  component: VersionModeRadios,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Follow latest version / Pin to version with the pinned number field: the agent editor’s step settings use it for a step’s instruction, and PartBox for a part in an instruction. `column` is the step settings’ layout; `row` sits in a header and wraps when there is no room. Pinning starts at `latestVersion`; `maxVersion` caps the field.',
      },
    },
  },
};

export default meta;

type Story = StoryObj<typeof VersionModeRadios>;

export const Following: Story = { render: () => <Hosted /> };

export const Pinned: Story = { render: () => <Hosted initial={3} /> };

export const Row: Story = {
  render: () => <Hosted initial={3} direction="row" />,
};

export const Disabled: Story = {
  render: () => <Hosted initial={2} disabled />,
};

export const PinnedDark: Story = {
  ...Pinned,
  globals: { theme: 'dark' },
};

export const RowDark: Story = {
  ...Row,
  globals: { theme: 'dark' },
};

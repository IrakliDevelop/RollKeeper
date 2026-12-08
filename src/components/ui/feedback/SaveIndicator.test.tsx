import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SaveIndicator } from './SaveIndicator';

describe('SaveIndicator', () => {
  afterEach(cleanup);

  it('puts textClassName on the status text only', () => {
    render(
      <SaveIndicator status="saved" textClassName="sr-only sm:not-sr-only" />
    );
    expect(screen.getByText('All changes saved')).toHaveClass('sr-only');
    cleanup();
    render(
      <SaveIndicator
        status="saved"
        lastSaved={new Date()}
        textClassName="sr-only sm:not-sr-only"
      />
    );
    expect(screen.getByText('• just now')).toHaveClass('sr-only');
    cleanup();
    render(<SaveIndicator status="saved" />);
    expect(screen.getByText('All changes saved')).not.toHaveClass('sr-only');
  });
});

it('uses neutral status styling and names a failed device save', () => {
  const { container } = render(<SaveIndicator status="error" />);
  expect(screen.getByText("Couldn't save on this device")).toBeVisible();
  expect(container.innerHTML).not.toMatch(/(?:red|green|yellow)-[0-9]/);
});

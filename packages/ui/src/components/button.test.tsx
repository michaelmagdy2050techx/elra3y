import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './button';

describe('Button', () => {
  it('has the 44px minimum touch target class', () => {
    render(<Button>احجز</Button>);
    expect(screen.getByRole('button', { name: 'احجز' }).className).toContain('min-h-touch');
  });
});

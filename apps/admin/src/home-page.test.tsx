import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import './i18n';
import { HomePage } from './home-page';

describe('HomePage', () => {
  it('renders the Arabic app name', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { name: 'لوحة تحكم معمل الراعي الصالح' })).toBeTruthy();
  });
});

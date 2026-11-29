import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { TextField } from './field';
import { OtpInput } from './otp-input';
import { Segmented } from './segmented';

describe('TextField', () => {
  it('links the label and announces errors', () => {
    render(<TextField label="الاسم" error="اكتب الاسم بالكامل" />);
    const input = screen.getByLabelText('الاسم');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('اكتب الاسم بالكامل');
  });
});

describe('OtpInput', () => {
  it('keeps digits only, max 6', () => {
    function Harness() {
      const [v, setV] = useState('');
      return <OtpInput value={v} onChange={setV} />;
    }
    render(<Harness />);
    const input = screen.getByLabelText('كود التحقق') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '12a34567' } });
    expect(input.value).toBe('123456');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
  });
});

describe('Segmented', () => {
  it('exposes options as radios', () => {
    render(
      <Segmented
        label="المكان"
        value="BRANCH"
        onChange={() => undefined}
        options={[
          { value: 'BRANCH', label: 'في الفرع' },
          { value: 'HOME', label: 'من البيت' },
        ]}
      />,
    );
    expect(screen.getByRole('radio', { name: 'في الفرع' }).getAttribute('aria-checked')).toBe(
      'true',
    );
  });
});

import { describe, expect, it } from 'vitest';
import { renderTemplate } from './default-templates.js';

describe('renderTemplate', () => {
  it('replaces variables and blanks unknown ones', () => {
    expect(
      renderTemplate('أهلاً {{name}} {{ code }} {{missing}}.', { name: 'سارة', code: '1' }),
    ).toBe('أهلاً سارة 1 .');
  });
});

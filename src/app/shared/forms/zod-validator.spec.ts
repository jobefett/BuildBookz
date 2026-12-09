import { FormControl } from '@angular/forms';

import { usernameSchema } from '../../core/validation/schemas';
import { errorOf, zodValidator } from './zod-validator';

describe('zodValidator', () => {
  it('turns a schema failure into a { zod: message } error', () => {
    const control = new FormControl('A!', {
      validators: zodValidator(usernameSchema),
      nonNullable: true,
    });
    expect(control.errors?.['zod']).toContain('3–30');
    control.setValue('ana.cita');
    expect(control.errors).toBeNull();
  });

  it('shows a message only after the field was touched', () => {
    const control = new FormControl('A!', {
      validators: zodValidator(usernameSchema),
      nonNullable: true,
    });
    expect(errorOf(control)).toBe('');
    control.markAsTouched();
    expect(errorOf(control)).toContain('3–30');
  });
});

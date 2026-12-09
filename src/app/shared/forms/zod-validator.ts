import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import type { ZodType } from 'zod';

/**
 * Reactive Forms validator backed by a Zod schema. The error is `{ zod: message }`,
 * so templates show the schema's (translated) message.
 */
export function zodValidator(schema: ZodType): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const result = schema.safeParse(control.value);
    return result.success ? null : { zod: result.error.issues[0]?.message ?? '' };
  };
}

/** Message for a control that was touched and is invalid; otherwise an empty string. */
export function errorOf(control: AbstractControl): string {
  if (!control.invalid || !(control.touched || control.dirty)) return '';
  const zod = control.errors?.['zod'];
  return typeof zod === 'string' ? zod : '';
}

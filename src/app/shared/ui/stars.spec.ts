import { TestBed } from '@angular/core/testing';

import { Stars } from './stars';

function render(value: number | null) {
  const fixture = TestBed.createComponent(Stars);
  fixture.componentRef.setInput('value', value);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Stars', () => {
  it('fills whole stars and part of the last one', () => {
    const el = render(3.5);
    const fills = [...el.querySelectorAll<HTMLElement>('.absolute')].map((s) => s.style.width);
    expect(fills).toEqual(['100%', '100%', '100%', '50%', '0%']);
  });

  it('is one image with the rating as its name', () => {
    const el = render(4.25);
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toMatch(/4[.,]3/);
    expect(render(null).getAttribute('aria-label')).toBe('Bez ocene');
  });
});

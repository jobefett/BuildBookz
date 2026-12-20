import { TestBed } from '@angular/core/testing';

import { Copies, copiesPerSpine } from './copies';

describe('copiesPerSpine', () => {
  it('draws one spine per copy until the longest row would not fit', () => {
    expect([0, 1, 24].map(copiesPerSpine)).toEqual([1, 1, 1]);
    expect([25, 48, 49, 240].map(copiesPerSpine)).toEqual([2, 2, 3, 10]);
  });
});

describe('Copies', () => {
  const book = { id: 'a', cover_c1: '#102030', cover_c2: '#f0c040' };

  async function spines(count: number, unit: number): Promise<string> {
    const fixture = TestBed.createComponent(Copies);
    fixture.componentRef.setInput('book', book);
    fixture.componentRef.setInput('count', count);
    fixture.componentRef.setInput('unit', unit);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.style.getPropertyValue('--c1')).toBe('#102030');
    return host.style.getPropertyValue('--n');
  }

  it('is as long as the number, and never empty', async () => {
    expect(await spines(4, 1)).toBe('4');
    expect(await spines(50, 10)).toBe('5');
    expect(await spines(3, 10)).toBe('1');
  });
});

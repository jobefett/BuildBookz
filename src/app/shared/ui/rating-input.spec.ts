import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { RatingInput } from './rating-input';

@Component({
  imports: [RatingInput],
  template: `<bb-rating-input label="Tvoja ocena" [(value)]="rating" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly rating = signal<number | null>(null);
}

@Component({
  imports: [RatingInput, ReactiveFormsModule],
  template: `<bb-rating-input label="Ocena" [formControl]="control" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class FormHost {
  readonly control = new FormControl<number | null>(3);
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const stars = () => [...el.querySelectorAll<HTMLButtonElement>('[role=radio]')];
  return { fixture, el, stars };
}

describe('RatingInput', () => {
  it('is a labelled radio group of five stars; only the first is tabbable before a choice', async () => {
    const { el, stars } = await render();
    expect(el.querySelector('[role=radiogroup]')?.getAttribute('aria-label')).toBe('Tvoja ocena');
    expect(stars().map((s) => s.getAttribute('aria-label'))).toEqual([
      '1 od 5',
      '2 od 5',
      '3 od 5',
      '4 od 5',
      '5 od 5',
    ]);
    expect(stars().map((s) => s.tabIndex)).toEqual([0, -1, -1, -1, -1]);
    expect(stars().some((s) => s.getAttribute('aria-checked') === 'true')).toBe(false);
  });

  it('chooses a rating with a click and fills the stars up to it', async () => {
    const { fixture, stars } = await render();
    stars()[3].click();
    await fixture.whenStable();
    expect(fixture.componentInstance.rating()).toBe(4);
    expect(stars()[3].getAttribute('aria-checked')).toBe('true');
    expect(stars()[3].tabIndex).toBe(0);
    expect(stars().map((s) => s.classList.contains('text-accent'))).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
  });

  it('moves and chooses with the arrow keys, Home and End', async () => {
    const { fixture, stars } = await render();
    const press = async (key: string, from: number) => {
      stars()[from - 1].dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await fixture.whenStable();
      return fixture.componentInstance.rating();
    };
    expect(await press('ArrowRight', 1)).toBe(2);
    expect(document.activeElement).toBe(stars()[1]);
    expect(await press('ArrowLeft', 2)).toBe(1);
    expect(await press('ArrowLeft', 1)).toBe(1);
    expect(await press('End', 1)).toBe(5);
    expect(await press('ArrowUp', 5)).toBe(5);
    expect(await press('Home', 5)).toBe(1);
  });

  it('works as a Reactive Forms control', async () => {
    const fixture = TestBed.createComponent(FormHost);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const stars = [...el.querySelectorAll<HTMLButtonElement>('[role=radio]')];
    expect(stars[2].getAttribute('aria-checked')).toBe('true');

    stars[4].click();
    expect(fixture.componentInstance.control.value).toBe(5);
    expect(fixture.componentInstance.control.dirty).toBe(true);

    fixture.componentInstance.control.disable();
    await fixture.whenStable();
    expect(stars.every((s) => s.disabled)).toBe(true);
  });
});

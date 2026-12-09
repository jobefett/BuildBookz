import { TestBed } from '@angular/core/testing';

import { Supabase } from '../../core/supabase/supabase';
import { Avatar, type AvatarPerson } from './avatar';

const base = 'http://127.0.0.1:54321';

function render(person: AvatarPerson) {
  TestBed.configureTestingModule({
    imports: [Avatar],
    providers: [{ provide: Supabase, useValue: { config: { url: base, publishableKey: 'x' } } }],
  });
  const fixture = TestBed.createComponent(Avatar);
  fixture.componentRef.setInput('person', person);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const ana: AvatarPerson = {
  id: 'a1',
  display_name: 'Ana Petrović',
  username: 'ana',
  avatar_url: null,
};

describe('Avatar', () => {
  it('shows initials when there is no picture', () => {
    const el = render(ana);
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent?.trim()).toBe('AP');
  });

  it('shows pictures from our own avatar storage', () => {
    const url = `${base}/storage/v1/object/public/avatars/a1/1.webp`;
    expect(
      render({ ...ana, avatar_url: url })
        .querySelector('img')
        ?.getAttribute('src'),
    ).toBe(url);
  });

  it('ignores pictures from anywhere else', () => {
    const el = render({ ...ana, avatar_url: 'https://tracker.example/pixel.png' });
    expect(el.querySelector('img')).toBeNull();
  });
});

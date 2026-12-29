import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { HumanCheck, siteKey } from './human-check';

@Component({ imports: [HumanCheck], template: `<bb-human-check />` })
class Host {
  readonly check = viewChild.required(HumanCheck);
}

type Options = Record<string, (value?: string) => unknown>;

describe('siteKey', () => {
  it('is our own only on our address', () => {
    const own = siteKey('buildbookz.com');
    expect(siteKey('www.buildbookz.com')).toBe(own);
    const test = siteKey('localhost');
    expect(test).not.toBe(own);
    expect(siteKey('buildbookz-git-account.vercel.app')).toBe(test);
    expect(siteKey('buildbookz.com.example.org')).toBe(test);
  });
});

describe('HumanCheck', () => {
  let options: Options;
  const turnstile = {
    render: vi.fn((_box: HTMLElement, given: Options) => {
      options = given;
      return 'widget';
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  };

  // The script is asked for once per page, so the tests share its answer.
  beforeAll(() => {
    vi.stubGlobal('turnstile', turnstile);
    const append = document.head.append.bind(document.head);
    vi.spyOn(document.head, 'append').mockImplementation((...nodes) => {
      const script = nodes[0];
      if (script instanceof HTMLScriptElement && script.src.includes('turnstile')) {
        queueMicrotask(() => script.onload?.(new Event('load')));
      } else append(...nodes);
    });
  });
  afterAll(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.useRealTimers());

  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    await vi.waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    const said = () => (fixture.nativeElement as HTMLElement).textContent.trim();
    return { fixture, said, check: fixture.componentInstance.check() };
  }

  /** What the form got, or 'waits'. */
  function follow(token: Promise<string | undefined>) {
    let now: string | undefined = 'waits';
    void token.then((got) => (now = got));
    return () => now;
  }

  it('gives each token once and then asks for a new one', async () => {
    const { check } = await render();
    options['callback']('first');
    expect(await check.token()).toBe('first');
    expect(turnstile.reset).toHaveBeenCalledWith('widget');

    const next = check.token();
    options['callback']('second');
    expect(await next).toBe('second');
  });

  it('waits while the check works, and says so', async () => {
    const { check, said } = await render();
    vi.useFakeTimers();
    const got = follow(check.token());
    await vi.advanceTimersByTimeAsync(500);
    expect(said()).toBe('');
    await vi.advanceTimersByTimeAsync(14_500);
    expect(got()).toBe('waits');
    expect(said()).toContain('Proveravamo da nisi robot.');

    options['callback']('slow');
    await vi.advanceTimersByTimeAsync(100);
    expect(got()).toBe('slow');
    expect(said()).toBe('');
  });

  it('lets the check try again after an error', async () => {
    const { check } = await render();
    vi.useFakeTimers();
    const got = follow(check.token());
    expect(options['error-callback']('300010')).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    options['error-callback']('600010');
    await vi.advanceTimersByTimeAsync(2000);
    expect(got()).toBe('waits');
    options['callback']('third');
    await vi.advanceTimersByTimeAsync(0);
    expect(got()).toBe('third');
  });

  it('goes on without a token in the end, and leaves the check running', async () => {
    const { check } = await render();
    vi.useFakeTimers();
    const first = follow(check.token());
    for (let tries = 0; tries < 14; tries++) {
      await vi.advanceTimersByTimeAsync(2000);
      options['error-callback']('300010');
    }
    expect(first()).toBe('waits');
    await vi.advanceTimersByTimeAsync(2000);
    expect(first()).toBeUndefined();
    expect(turnstile.reset).not.toHaveBeenCalled();

    options['callback']('late');
    const second = follow(check.token());
    await vi.advanceTimersByTimeAsync(0);
    expect(second()).toBe('late');
  });

  it('has no limit for a click it asks for', async () => {
    const { check, said } = await render();
    vi.useFakeTimers();
    const got = follow(check.token());
    await vi.advanceTimersByTimeAsync(20_000);
    options['before-interactive-callback']();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(got()).toBe('waits');
    expect(said()).toContain('Potvrdi iznad da nisi robot');

    options['after-interactive-callback']();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(got()).toBe('waits');
    options['callback']('clicked');
    await vi.advanceTimersByTimeAsync(0);
    expect(got()).toBe('clicked');
  });

  it('says that it wants a click when it asked before the form was sent', async () => {
    const { check, said } = await render();
    vi.useFakeTimers();
    options['before-interactive-callback']();
    await vi.advanceTimersByTimeAsync(100);
    expect(said()).toBe('');
    void check.token();
    await vi.advanceTimersByTimeAsync(100);
    expect(said()).toContain('Potvrdi iznad da nisi robot');
  });

  it.each(['110200', '400020', '200100'])('does not wait after the error %s', async (code) => {
    const { check } = await render();
    const token = check.token();
    options['error-callback'](code);
    expect(await token).toBeUndefined();
    expect(await check.token()).toBeUndefined();
  });

  it('does not wait in a browser the check does not know', async () => {
    const { check } = await render();
    options['unsupported-callback']();
    expect(await check.token()).toBeUndefined();
  });

  it('does not hand out an expired token', async () => {
    const { check } = await render();
    options['callback']('old');
    options['expired-callback']();
    const token = check.token();
    setTimeout(() => options['callback']('fresh'));
    expect(await token).toBe('fresh');
  });

  it('goes away with its form', async () => {
    const { fixture, check } = await render();
    const token = check.token();
    fixture.destroy();
    expect(turnstile.remove).toHaveBeenCalledWith('widget');
    expect(await token).toBeUndefined();
    expect(await check.token()).toBeUndefined();
  });
});

import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { HumanCheck, siteKey } from './human-check';

@Component({ imports: [HumanCheck], template: `<bb-human-check />` })
class Host {
  readonly check = viewChild.required(HumanCheck);
}

type Options = Record<string, (value?: string) => void>;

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

  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    await vi.waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    return { fixture, check: fixture.componentInstance.check() };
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

  it('goes on without a token when the check fails', async () => {
    const { check } = await render();
    const token = check.token();
    await Promise.resolve();
    setTimeout(() => options['error-callback']());
    expect(await token).toBeUndefined();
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
    const { fixture } = await render();
    fixture.destroy();
    expect(turnstile.remove).toHaveBeenCalledWith('widget');
  });
});

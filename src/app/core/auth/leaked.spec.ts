import { isLeaked, knows } from './leaked';

// SHA-1 of "password"
const START = '5BAA6';
const REST = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';

describe('isLeaked', () => {
  afterEach(() => vi.unstubAllGlobals());

  function answer(body: string, init?: ResponseInit) {
    const fetched = vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, init)));
    vi.stubGlobal('fetch', fetched);
    return fetched;
  }

  it('sends only the start of the hash', async () => {
    const fetched = answer(`${REST}:52256179\r\n0018A45C4D1DEF81644B54AB7F969B88D65:0`);
    expect(await isLeaked('password')).toBe(true);
    const [url, init] = fetched.mock.calls[0];
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${START}`);
    expect(JSON.stringify(init)).not.toContain(REST);
    expect(init?.headers).toEqual({ 'Add-Padding': 'true' });
  });

  it('knows a password that is not on the list', async () => {
    answer('0018A45C4D1DEF81644B54AB7F969B88D65:3');
    expect(await isLeaked('password')).toBe(false);
  });

  it('lets the password through when the service does not answer', async () => {
    answer('busy', { status: 503 });
    expect(await isLeaked('password')).toBe(false);
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
    expect(await isLeaked('password')).toBe(false);
  });
});

describe('knows', () => {
  it('leaves out the padding, which has the count 0', () => {
    expect(knows(`${REST}:0`, REST)).toBe(false);
    expect(knows(`${REST}:1`, REST)).toBe(true);
    expect(knows('', REST)).toBe(false);
  });
});

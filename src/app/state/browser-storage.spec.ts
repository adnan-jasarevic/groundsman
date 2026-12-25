import {
  allItems,
  allStored,
  forgetRefused,
  getItem,
  removeItem,
  setItem,
  storageAvailable,
} from './browser-storage';

describe('browser storage', () => {
  const put = Storage.prototype.setItem;
  /** Refuses every write but those of the keys given. */
  const refuse = (name: string, ...allowed: string[]) =>
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (!allowed.includes(key)) throw new DOMException('no', name);
      put.call(this, key, value);
    });
  const fromAnotherTab = (key: string, value: string) => put.call(localStorage, key, value);

  beforeEach(() => {
    localStorage.clear();
    forgetRefused();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    forgetRefused();
  });

  it('reads, writes and removes what the browser stores', () => {
    expect(setItem('a', '1')).toBe(true);
    expect(localStorage.getItem('a')).toBe('1');
    expect(getItem('a')).toBe('1');
    removeItem('a');
    expect(localStorage.getItem('a')).toBeNull();
    expect(allStored()).toBe(true);
  });

  it('keeps what is refused, and stores it with the next write that goes through', () => {
    setItem('a', 'old');
    const full = refuse('QuotaExceededError', 'b');
    expect(setItem('a', 'new')).toBe(false);
    expect(setItem('b', '1')).toBe(true);
    expect(getItem('a')).toBe('new');
    expect(Object.fromEntries(allItems())).toEqual({ a: 'new', b: '1' });
    expect(allStored()).toBe(false);

    full.mockRestore();
    setItem('b', '2');
    expect(localStorage.getItem('a')).toBe('new');
    expect(allStored()).toBe(true);
  });

  it('stores what was refused when something is removed', () => {
    setItem('big', 'x');
    const full = refuse('QuotaExceededError');
    setItem('a', 'new');
    full.mockRestore();
    removeItem('big');
    expect(localStorage.getItem('a')).toBe('new');
    expect(allStored()).toBe(true);
  });

  it('gives way to what another tab stored or removed since', () => {
    for (const newer of ['newer', null]) {
      setItem('a', 'old');
      const full = refuse('QuotaExceededError');
      setItem('a', 'refused');
      full.mockRestore();
      if (newer) fromAnotherTab('a', newer);
      else localStorage.removeItem('a');

      setItem('b', '1');
      expect(localStorage.getItem('a')).toBe(newer);
      expect(allStored()).toBe(false);
      expect(getItem('a')).toBe(newer);
      expect(allStored()).toBe(true);
    }
  });

  it('forgets what was refused once the key is removed', () => {
    const full = refuse('QuotaExceededError');
    setItem('a', '1');
    removeItem('a');
    full.mockRestore();
    setItem('b', '1');
    expect(getItem('a')).toBeNull();
  });

  it('tells a full browser from a blocked one', () => {
    expect(storageAvailable()).toBe(true);
    refuse('SecurityError');
    expect(storageAvailable()).toBe(false);
    refuse('QuotaExceededError');
    // Older private windows say full when they store nothing at all.
    expect(storageAvailable()).toBe(false);
    fromAnotherTab('a', '1');
    expect(storageAvailable()).toBe(true);
  });

  it('works from memory when even reading is blocked', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const)
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('no', 'SecurityError');
      });
    expect(setItem('a', '1')).toBe(false);
    expect(getItem('a')).toBe('1');
    expect(allItems()).toEqual([['a', '1']]);
    removeItem('a');
    expect(getItem('a')).toBeNull();
  });
});

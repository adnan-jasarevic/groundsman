import { computed } from '@angular/core';
import {
  allItems,
  allStored,
  closePad,
  forgetRefused,
  getItem,
  openPad,
  padOpen,
  removeItem,
  rewritePad,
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
    closePad();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    forgetRefused();
    closePad();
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

  it('keeps every read and write on the pad while it is open', () => {
    localStorage.setItem('mine', 'kept');
    openPad({ sample: 'x' });

    expect(padOpen()).toBe(true);
    expect(getItem('mine')).toBeNull();
    setItem('mine', 'changed');
    setItem('new', '1');
    removeItem('sample');
    expect(Object.fromEntries(allItems())).toEqual({ mine: 'changed', new: '1' });
    expect({ ...localStorage }).toEqual({ mine: 'kept' });

    closePad();
    expect(getItem('mine')).toBe('kept');
    expect(getItem('new')).toBeNull();
  });

  it('is read again when the pad comes, is rewritten and goes', () => {
    localStorage.setItem('view', 'list');
    const view = computed(() => getItem('view'));
    expect(view()).toBe('list');
    openPad({ view: 'pitch' });
    expect(view()).toBe('pitch');
    rewritePad('view', 'other');
    expect(view()).toBe('other');
    closePad();
    expect(view()).toBe('list');
  });

  it('only rewrites a pad that is open', () => {
    rewritePad('view', 'pitch');
    expect(padOpen()).toBe(false);
    expect(localStorage.length).toBe(0);
  });

  it('leaves what was refused alone while the pad is open', () => {
    const full = refuse('QuotaExceededError');
    setItem('a', 'new');
    full.mockRestore();
    openPad({ a: 'sample' });
    setItem('b', '1');
    removeItem('a');
    expect(localStorage.length).toBe(0);
    closePad();
    expect(getItem('a')).toBe('new');
    expect(allStored()).toBe(false);
  });
});

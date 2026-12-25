import { computed } from '@angular/core';
import {
  allItems,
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

  it('reads and writes the browser when no pad is open', () => {
    expect(setItem('a', '1')).toBe(true);
    expect(localStorage.getItem('a')).toBe('1');
    expect(getItem('a')).toBe('1');
    removeItem('a');
    expect(localStorage.getItem('a')).toBeNull();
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

  it('keeps what the browser refuses until it takes it', () => {
    const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(storageAvailable()).toBe(false);
    expect(setItem('a', 'new')).toBe(false);
    openPad({ a: 'sample' });
    closePad();
    expect(getItem('a')).toBe('new');

    refuse.mockRestore();
    expect(setItem('a', 'newer')).toBe(true);
    expect(getItem('a')).toBe('newer');
    expect(localStorage.getItem('a')).toBe('newer');
  });
});

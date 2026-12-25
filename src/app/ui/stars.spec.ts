import { TestBed } from '@angular/core/testing';
import { Stars } from './stars';

describe('Stars', () => {
  async function draw(value: number, max?: number) {
    const fixture = TestBed.createComponent(Stars);
    fixture.componentRef.setInput('label', 'Potential');
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('max', max);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const clip = (part: string) => el.querySelector<HTMLElement>(`.${part}`)?.style.clipPath;
    return {
      clip,
      seen: el.querySelector('.fig, .unknown')!.textContent,
      said: el.querySelector('.sr-only')!.textContent,
      stars: el.querySelector('.stars'),
    };
  }

  it('fills half stars and gives the figure', async () => {
    const { clip, seen, said, stars } = await draw(3.5);
    expect(clip('on')).toBe('inset(0px 30% 0px 0%)');
    expect(clip('edge')).toBeUndefined();
    expect(seen).toBe('3.5');
    expect(said).toBe('Potential 3.5');
    expect(stars!.getAttribute('aria-hidden')).toBe('true');
  });

  it('outlines the uncertain part of a range', async () => {
    const { clip, seen, said } = await draw(3.5, 4);
    expect(clip('on')).toBe('inset(0px 30% 0px 0%)');
    expect(clip('edge')).toBe('inset(0px 20% 0px 70%)');
    expect(seen).toBe('3.5–4.0');
    expect(said).toBe('Potential 3.5 to 4.0');
  });

  it('says a rating the export didn’t have is unknown, without any stars', async () => {
    const { seen, said, stars } = await draw(0);
    expect(seen).toBe('Unknown');
    expect(said).toBe('Potential unknown');
    expect(stars).toBeNull();
  });
});

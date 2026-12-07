import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScrollArea } from './scroll-area';

let pathname = '/workspaces/w/applications';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

afterEach(cleanup);

function setup() {
  const view = render(
    <ScrollArea as="main" className="x">
      content
    </ScrollArea>,
  );
  const el = screen.getByRole('main');
  return { el, rerender: () => view.rerender(<ScrollArea as="main" className="x">content</ScrollArea>) };
}

describe('ScrollArea', () => {
  it('scrolls back to the top when the pathname changes', () => {
    pathname = '/workspaces/w/applications';
    const { el, rerender } = setup();
    el.scrollTop = 500;
    pathname = '/workspaces/w/calendar';
    rerender();
    expect(el.scrollTop).toBe(0);
  });

  it('keeps the position when the pathname stays the same (e.g. only ?app= changes)', () => {
    pathname = '/workspaces/w/applications';
    const { el, rerender } = setup();
    el.scrollTop = 500;
    rerender();
    expect(el.scrollTop).toBe(500);
  });

  it('renders the requested element with the class name', () => {
    const { el } = setup();
    expect(el.tagName).toBe('MAIN');
    expect(el.className).toBe('x');
  });
});

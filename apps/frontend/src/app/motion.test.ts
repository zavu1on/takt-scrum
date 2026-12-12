import css from './styles.css?raw';

describe('motion tokens', () => {
  it('defines the micro, panel and easing tokens from the design', () => {
    expect(css).toMatch(/--duration-micro:\s*140ms/);
    expect(css).toMatch(/--duration-panel:\s*200ms/);
    expect(css).toMatch(/--ease-soft:\s*cubic-bezier\(0\.2,\s*0\.8,\s*0\.2,\s*1\)/);
  });

  it('turns animations, transitions and view transitions off for reduced motion', () => {
    const start = css.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(start).toBeGreaterThan(-1);
    const rule = css.slice(start);

    expect(rule).toMatch(/animation-duration:\s*0\.01ms/);
    expect(rule).toMatch(/transition-duration:\s*0\.01ms/);
    expect(rule).toMatch(/animation-iteration-count:\s*1/);
    expect(rule).toMatch(/::view-transition-group\(\*\)/);
    expect(rule).toMatch(/scroll-behavior:\s*auto/);
  });
});

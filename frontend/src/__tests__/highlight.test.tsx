import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HighlightedSnippet, parseHighlightSegments } from '../utils/highlight';

describe('HighlightedSnippet XSS-safe renderer', () => {
  it('parses <mark> segments and decodes entities without injecting raw HTML', () => {
    const raw = 'Proportionality &amp; <mark>Article 21</mark> &lt;script&gt;alert(1)&lt;/script&gt;';
    const segments = parseHighlightSegments(raw);

    expect(segments).toEqual([
      { text: 'Proportionality & ', highlighted: false },
      { text: 'Article 21', highlighted: true },
      { text: ' <script>alert(1)</script>', highlighted: false }
    ]);

    const { container } = render(<HighlightedSnippet snippet={raw} />);
    expect(container.querySelector('mark')?.textContent).toBe('Article 21');
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
  });
});

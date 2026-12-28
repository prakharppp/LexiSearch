import React from 'react';

export interface HighlightSegment {
  text: string;
  highlighted: boolean;
}

const ENTITY_MAP: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'"
};

function decodeBasicEntities(input: string): string {
  return input.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITY_MAP[m] ?? m);
}

/**
 * Safely splits backend `<mark>...</mark>` highlight strings into React text nodes,
 * ensuring zero `dangerouslySetInnerHTML` and complete XSS immunity.
 */
export function parseHighlightSegments(snippet: string): HighlightSegment[] {
  const segments: HighlightSegment[] = [];
  const pattern = /<mark>([\s\S]*?)<\/mark>/gi;
  let lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(snippet)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: decodeBasicEntities(snippet.slice(lastIndex, match.index)),
        highlighted: false
      });
    }
    segments.push({
      text: decodeBasicEntities(match[1]),
      highlighted: true
    });
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < snippet.length) {
    segments.push({
      text: decodeBasicEntities(snippet.slice(lastIndex)),
      highlighted: false
    });
  }

  return segments;
}

export function HighlightedSnippet({ snippet }: { snippet: string }): React.ReactElement {
  const parts = parseHighlightSegments(snippet);
  return (
    <span>
      {parts.map((part, idx) =>
        part.highlighted ? (
          <mark
            key={idx}
            className="rounded bg-amber-200/80 px-1 py-0.5 font-medium text-ink-900 dark:bg-amber-500/30 dark:text-amber-200"
          >
            {part.text}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part.text}</React.Fragment>
        )
      )}
    </span>
  );
}

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

describe('LexiSearch Frontend App', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated users to the Sign In / Register page', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'ready',
          database: { status: 'connected' },
          engines: {
            searchBackend: 'local',
            vectorBackend: 'local',
            pdfProcessorMode: 'local',
            geminiConfigured: false,
            geminiModel: 'gemini-helium',
            embeddingModel: 'gemini-embedding-001',
            embeddingDimensions: 768
          },
          disclaimer: 'Educational use only.'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Sign in to workspace/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    expect(screen.getByText(/Create researcher account/i)).toBeInTheDocument();
  });
});

import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env.js';

describe('Environment configuration validation', () => {
  it('uses safe defaults in test mode and detects missing Gemini API key', () => {
    const config = loadEnv({
      NODE_ENV: 'test',
      GEMINI_API_KEY: 'your-gemini-api-key-here'
    });

    expect(config.nodeEnv).toBe('test');
    expect(config.isGeminiConfigured).toBe(false);
    expect(config.geminiApiKey).toBeUndefined();
    expect(config.jwtSecretEphemeral).toBe(true);
    expect(config.jwtSecret.length).toBeGreaterThanOrEqual(32);
    expect(config.searchBackend).toBe('local');
    expect(config.vectorBackend).toBe('local');
  });

  it('rejects missing or placeholder JWT_SECRET in production', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'replace-with-a-strong-32-plus-character-random-secret'
      })
    ).toThrow(/JWT_SECRET/);
  });

  it('accepts valid production secrets and marks Gemini as configured', () => {
    const config = loadEnv({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-very-strong-production-secret-key-with-over-32-chars',
      GEMINI_API_KEY: 'AIzaTestNonPlaceholderValueExample123'
    });

    expect(config.jwtSecretEphemeral).toBe(false);
    expect(config.isGeminiConfigured).toBe(true);
  });
});

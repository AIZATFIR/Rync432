import { describe, expect, it } from 'vitest';
import { shouldShowLibraryStartPrompt } from '../frontend/src/lib/homeEmptyState.ts';

describe('Home library start prompt', () => {
  it('stays out of the way when provider discovery is loading or has real results', () => {
    expect(shouldShowLibraryStartPrompt(false, 'loading')).toBe(false);
    expect(shouldShowLibraryStartPrompt(false, 'ready')).toBe(false);
  });

  it('shows local listening actions only when both personal library and discovery are empty or unavailable', () => {
    expect(shouldShowLibraryStartPrompt(false, 'empty')).toBe(true);
    expect(shouldShowLibraryStartPrompt(false, 'error')).toBe(true);
    expect(shouldShowLibraryStartPrompt(true, 'error')).toBe(false);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../public/js/auth/FirebaseAuth.js', () => ({
  firebaseAuth: { onAuthStateChanged() {} }
}));

import { App } from '../public/js/app.js';

describe('player state subscription', () => {
  afterEach(() => vi.restoreAllMocks());

  it('notifies listeners when state changes and stops after unsubscribe', () => {
    const app = new App();
    const listener = vi.fn();
    const unsubscribe = app.subscribe(listener);

    app.notifyStateChange();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('player');

    app.notifyStateChange('library');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith('library');

    unsubscribe();
    app.notifyStateChange();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

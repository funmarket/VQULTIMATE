const ACCOUNT_NEEDED = 'vq:account-needed';

/** Everyone may look around. Call this when a visitor starts something that needs an account. */
export function askForAccount(): void {
  window.dispatchEvent(new Event(ACCOUNT_NEEDED));
}

export function onAccountNeeded(listener: () => void): () => void {
  window.addEventListener(ACCOUNT_NEEDED, listener);
  return () => window.removeEventListener(ACCOUNT_NEEDED, listener);
}

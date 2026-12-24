/** Features that stay off until their database change is applied. Set the variable to 'on' for the build. */
export const FRESHNESS = import.meta.env.VITE_FEATURE_FRESHNESS === 'on';
export const KARMA = import.meta.env.VITE_FEATURE_KARMA === 'on';
/** Off while the app is only being tested. Before launch: set VITE_FEATURE_AGE_GATE=on and restore safety.guard_write (docs/release/go-live.md). */
export const AGE_GATE = import.meta.env.VITE_FEATURE_AGE_GATE === 'on';

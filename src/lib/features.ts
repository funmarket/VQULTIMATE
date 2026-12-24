/** Features that stay off until their database change is applied. Set the variable to 'on' for the build. */
export const FRESHNESS = import.meta.env.VITE_FEATURE_FRESHNESS === 'on';
export const KARMA = import.meta.env.VITE_FEATURE_KARMA === 'on';

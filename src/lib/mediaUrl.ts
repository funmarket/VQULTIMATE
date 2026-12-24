/** A stored link another person can actually load. Temporary "blob:" links from old builds are left out. */
export const storedUrl = (value: unknown): string => (typeof value === 'string' && /^https?:\/\//i.test(value.trim()) ? value.trim() : '');

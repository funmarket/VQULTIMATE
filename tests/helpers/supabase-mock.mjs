const listeners = new Map();

export const mockState = {
  me: 'usr_me',
  other: 'usr_other',
  ids: {
    usr_me: ['usr_me'],
    usr_other: ['usr_other'],
    old_me: ['old_me', 'usr_me', '11111111-1111-1111-1111-111111111111']
  },
  follows: [],
  messages: [],
  followError: null,
  sendError: null,
  echoError: null,
  mutualOverride: null
};

export function resetMockState() {
  mockState.me = 'usr_me';
  mockState.other = 'usr_other';
  mockState.ids = {
    usr_me: ['usr_me'],
    usr_other: ['usr_other'],
    old_me: ['old_me', 'usr_me', '11111111-1111-1111-1111-111111111111']
  };
  mockState.follows = [];
  mockState.messages = [];
  mockState.followError = null;
  mockState.sendError = null;
  mockState.echoError = null;
  mockState.mutualOverride = null;
}

function forms(id) {
  return mockState.ids[id] || [id];
}

function followsBetween(fromIds, toIds) {
  return mockState.follows.some(row => fromIds.includes(row.follower_id) && toIds.includes(row.following_id));
}

function query(table) {
  const filters = [];
  const api = {
    select() { return api; },
    insert(rows) {
      api._insert = rows;
      if (table === 'follows') {
        if (mockState.echoError) return Promise.resolve({ data: null, error: { message: mockState.echoError } });
        mockState.follows.push(rows[0]);
        return Promise.resolve({ data: rows, error: null });
      }
      return api;
    },
    delete() { return api; },
    eq(column, value) { filters.push(row => row[column] === value); return api; },
    in(column, values) { filters.push(row => values.includes(row[column])); return api; },
    or() { return api; },
    order() { return api; },
    limit() { return api; },
    maybeSingle: async () => {
      const rows = tableRows(table).filter(row => filters.every(fn => fn(row)));
      return { data: rows[0] || null, error: mockState.followError && table === 'follows' ? { message: mockState.followError } : null };
    },
    single: async () => {
      if (table === 'direct_messages' && api._insert) {
        if (mockState.sendError) return { data: null, error: mockState.sendError };
        const row = { ...api._insert[0] };
        mockState.messages.push(row);
        return { data: row, error: null };
      }
      return { data: null, error: null };
    },
    then(resolve, reject) {
      return Promise.resolve(api._execute()).then(resolve, reject);
    },
    async _execute() {
      if (table === 'follows' && api._insert) {
        if (mockState.echoError) return { data: null, error: { message: mockState.echoError } };
        mockState.follows.push(api._insert[0]);
        return { data: api._insert, error: null };
      }
      if (mockState.followError && table === 'follows') {
        return { data: null, error: { message: mockState.followError } };
      }
      const rows = tableRows(table).filter(row => filters.every(fn => fn(row)));
      return { data: rows, error: null };
    }
  };
  return api;
}

function tableRows(table) {
  if (table === 'follows') return mockState.follows;
  if (table === 'direct_messages') return mockState.messages;
  if (table === 'profiles') return [];
  return [];
}

export const supabase = {
  from: query,
  rpc: async (name, args = {}) => {
    if (name === 'vq_ids_of') {
      if (mockState.followError) return { data: null, error: { message: mockState.followError } };
      return { data: forms(args.p_id), error: null };
    }
    if (name === 'vq_is_mutual_echo') {
      if (mockState.followError) return { data: null, error: { message: mockState.followError } };
      if (mockState.mutualOverride != null) return { data: mockState.mutualOverride, error: null };
      const mine = forms(mockState.me);
      const theirs = forms(args.p_other);
      return { data: followsBetween(mine, theirs) && followsBetween(theirs, mine), error: null };
    }
    return { data: null, error: { message: `unexpected rpc ${name}` } };
  },
  channel() { return { on() { return this; }, subscribe() { return this; } }; },
  auth: { getSession: async () => ({ data: { session: null } }) }
};

export function setFollows(pairs) {
  mockState.follows = pairs.map(([follower_id, following_id]) => ({ id: `${follower_id}:${following_id}`, follower_id, following_id }));
}

export const mockState = {
  me: 'usr_me',
  other: 'usr_other',
  pairState: 'open',
  requests: [],
  messages: [],
  follows: [],
  followError: null,
  sendError: null,
  answerError: null,
  stateError: null
};

export function resetMockState() {
  mockState.me = 'usr_me';
  mockState.other = 'usr_other';
  mockState.pairState = 'open';
  mockState.requests = [];
  mockState.messages = [];
  mockState.follows = [];
  mockState.followError = null;
  mockState.sendError = null;
  mockState.answerError = null;
  mockState.stateError = null;
}

function query(table) {
  const filters = [];
  const api = {
    select() { return api; },
    insert(rows) {
      api._insert = rows;
      if (table === 'direct_messages') {
        if (mockState.sendError) return api;
        return api;
      }
      return api;
    },
    delete() { return api; },
    eq(column, value) { filters.push(row => row[column] === value); return api; },
    in(column, values) { filters.push(row => values.includes(row[column])); return api; },
    or() { return api; },
    order() { return api; },
    limit() { return api; },
    maybeSingle: async () => ({ data: null, error: null }),
    single: async () => {
      if (table === 'direct_messages' && api._insert) {
        if (mockState.sendError) return { data: null, error: mockState.sendError };
        const row = { ...api._insert[0] };
        mockState.messages.push(row);
        if (mockState.pairState === 'open') mockState.pairState = 'request_sent';
        if (mockState.pairState === 'request_received') mockState.pairState = 'open';
        return { data: row, error: null };
      }
      return { data: null, error: null };
    },
    then(resolve, reject) {
      return Promise.resolve(api._execute()).then(resolve, reject);
    },
    async _execute() {
      if (mockState.stateError && table === 'dm_requests') {
        return { data: null, error: { message: mockState.stateError }, count: 0 };
      }
      const rows = tableRows(table).filter(row => filters.every(fn => fn(row)));
      return { data: rows, error: null, count: rows.length };
    }
  };
  return api;
}

function tableRows(table) {
  if (table === 'dm_requests') return mockState.requests;
  if (table === 'direct_messages') return mockState.messages;
  if (table === 'profiles') {
    return [{ id: 'usr_other', handle: 'other', display_name: 'Other', photo_url: '' }];
  }
  return [];
}

export const supabase = {
  from: query,
  rpc: async (name, args = {}) => {
    if (name === 'rpc_dm_pair_state') {
      if (mockState.stateError) return { data: null, error: { message: mockState.stateError } };
      return { data: mockState.pairState, error: null };
    }
    if (name === 'rpc_respond_dm_request') {
      if (mockState.answerError) return { data: null, error: { message: mockState.answerError } };
      mockState.requests = mockState.requests.filter(row => row.id !== args.p_request_id);
      mockState.pairState = args.p_accept ? 'open' : 'declined_received';
      return { data: null, error: null };
    }
    return { data: null, error: { message: `unexpected rpc ${name}` } };
  },
  channel() { return { on() { return this; }, subscribe() { return this; } }; },
  auth: { getSession: async () => ({ data: { session: null } }) }
};

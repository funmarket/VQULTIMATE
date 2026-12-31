export const mockState = {
  me: 'usr_me',
  other: 'usr_other',
  pairState: 'open',
  requestId: undefined,
  requests: [],
  messages: [],
  notifications: [],
  follows: [],
  followError: null,
  sendError: null,
  answerError: null,
  stateError: null,
  guardianReviews: [],
  handshakes: [],
  files: new Map(),
  uploadError: null,
  dmListeners: new Set()
};

export function resetMockState() {
  mockState.me = 'usr_me';
  mockState.other = 'usr_other';
  mockState.pairState = 'open';
  mockState.requestId = undefined;
  mockState.requests = [];
  mockState.messages = [];
  mockState.notifications = [];
  mockState.follows = [];
  mockState.followError = null;
  mockState.sendError = null;
  mockState.answerError = null;
  mockState.stateError = null;
  mockState.guardianReviews = [];
  mockState.handshakes = [];
  mockState.files = new Map();
  mockState.uploadError = null;
  mockState.dmListeners.clear();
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
    update(patch) { api._update = patch; return api; },
    eq(column, value) { filters.push(row => row[column] === value); return api; },
    in(column, values) { filters.push(row => values.includes(row[column])); return api; },
    or() { return api; },
    order() { return api; },
    limit() { return api; },
    maybeSingle: async () => ({ data: tableRows(table).filter(row => filters.every(fn => fn(row)))[0] || null, error: null }),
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
      if (api._update) for (const row of rows) Object.assign(row, api._update);
      return { data: rows, error: null, count: rows.length };
    }
  };
  return api;
}

function tableRows(table) {
  if (table === 'dm_requests') return mockState.requests;
  if (table === 'direct_messages') return mockState.messages;
  if (table === 'notifications') return mockState.notifications;
  if (table === 'handshakes') return mockState.handshakes;
  if (table === 'guardian_reviews') return mockState.guardianReviews;
  if (table === 'profiles') {
    return [{ id: 'usr_other', handle: 'other', display_name: 'Other', photo_url: '' }];
  }
  return [];
}

export const supabase = {
  from: query,
  storage: { from: () => ({
    upload: async (path, file) => { if (mockState.uploadError) return {error: {message:mockState.uploadError}}; if (mockState.files.has(path)) return {error:{message:'Already exists'}}; mockState.files.set(path,file); return {error:null}; },
    download: async path => ({data:mockState.files.get(path)||null,error:mockState.files.has(path)?null:{message:'Not found'}}),
    remove: async paths => { for (const path of paths) mockState.files.delete(path); return {error:null}; }
  }) },
  rpc: async (name, args = {}) => {
    if (name === 'rpc_dm_attachment_path') return { data: 'mock/' + args.p_other + '/' + args.p_message_id, error:null };
    if (name === 'rpc_dm_inbox' || name === 'rpc_dm_thread_page') {
      const rows = mockState.messages.filter(row => row.sender_id === mockState.me || row.recipient_id === mockState.me)
        .map(row => ({...row, is_mine: row.sender_id === mockState.me, partner_id: row.sender_id === mockState.me ? row.recipient_id : row.sender_id}))
        .sort((a,b) => Date.parse(b.created_at)-Date.parse(a.created_at) || (a.id < b.id ? 1 : -1));
      const source = name === 'rpc_dm_thread_page' ? rows.filter(row => row.partner_id === args.p_other)
        : [...new Map(rows.slice().reverse().map(row => [row.partner_id,row])).values()].sort((a,b) => Date.parse(b.created_at)-Date.parse(a.created_at));
      const page = source.filter(row => !args.p_before_time || row.created_at < args.p_before_time || (row.created_at === args.p_before_time && row.id < args.p_before_id));
      return { data: page.slice(0,args.p_limit), error: null };
    }
    if (name === 'rpc_dm_pair_state') {
      if (mockState.stateError) return { data: null, error: { message: mockState.stateError } };
      const incoming = mockState.pairState === 'request_received';
      const requestId = mockState.requestId === undefined
        ? (incoming ? mockState.requests[0]?.id || null : null)
        : mockState.requestId;
      return {
        data: {
          state: mockState.pairState,
          request_id: requestId,
          direction: incoming ? 'incoming' : mockState.pairState === 'request_sent' || mockState.pairState === 'declined_sent' ? 'outgoing' : null
        },
        error: null
      };
    }
    if (name === 'rpc_incoming_dm_requests') {
      if (mockState.stateError) return { data: null, error: { message: mockState.stateError } };
      return { data: mockState.requests.filter(row => row.status === 'pending'), error: null };
    }
    if (name === 'rpc_count_incoming_dm_requests') {
      return { data: mockState.requests.filter(row => row.status === 'pending').length, error: null };
    }
    if (name === 'rpc_respond_dm_request') {
      if (mockState.answerError) return { data: null, error: { message: mockState.answerError } };
      mockState.requests = mockState.requests.filter(row => row.id !== args.p_request_id);
      mockState.pairState = args.p_accept ? 'open' : 'declined_received';
      return { data: null, error: null };
    }
    return { data: null, error: { message: `unexpected rpc ${name}` } };
  },
  channel() { return { callbacks: [], on(_event,_filter,callback) { this.callbacks.push(callback); return this; }, subscribe() { for (const callback of this.callbacks) mockState.dmListeners.add(callback); return this; } }; },
  removeChannel: async channel => { for (const callback of channel.callbacks || []) mockState.dmListeners.delete(callback); return "ok"; },
  auth: { getSession: async () => ({ data: { session: { user: { id: mockState.me } } } }) }
};

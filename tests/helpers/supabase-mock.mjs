export const mockState = {
  me: 'usr_me',
  authListeners: new Set(),
  notificationError: false,
  placeStats:null,
  validationResult:null,
  handshakeCountError: false,
  handshakePairError:false,
  handshakePairDelay:null,
  reviewStateError:false,
  reviewListDelay:null,
  dmCountError: false,
  notificationReads: 0,
  notificationDelay: null,
  notificationWriteDelay: null,
  notificationOwnerIds: null,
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
  mockState.authListeners.clear();
  mockState.notificationError=false;
  mockState.placeStats=null;mockState.validationResult=null;
  mockState.handshakeCountError=false;
  mockState.handshakePairError=false;mockState.handshakePairDelay=null;mockState.reviewStateError=false;mockState.reviewListDelay=null;
  mockState.dmCountError=false;
  mockState.notificationReads=0;
  mockState.notificationDelay=null;
  mockState.notificationWriteDelay=null;
  mockState.notificationOwnerIds=null;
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
    select(_columns, options) { api._head = options?.head === true; return api; },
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
      if (mockState.handshakeCountError && table === 'handshakes' && api._head) return { data:null,error:{message:'Handshake count unavailable'},count:null };
      if (mockState.stateError && table === 'dm_requests') {
        return { data: null, error: { message: mockState.stateError }, count: 0 };
      }
      const rows = tableRows(table).filter(row => filters.every(fn => fn(row)));
      if (api._update) for (const row of rows) Object.assign(row, api._update);
      if(table==='guardian_reviews' && mockState.reviewListDelay) await mockState.reviewListDelay;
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
    if(name==='vq_place_stats')return mockState.placeStats===null?{data:null,error:{message:'unavailable'}}:{data:mockState.placeStats.filter(p=>args.p_place_ids.includes(p.place_id)),error:null};
    if(name==='rpc_submit_checkin_and_validation')return args.p_actor===mockState.me&&mockState.validationResult?{data:mockState.validationResult,error:null}:{data:null,error:{message:'unavailable'}};
    if(name==='rpc_handshake_pair'){
      const ids=mockState.notificationOwnerIds||[mockState.me];
      if(mockState.handshakePairError||args.p_actor!==mockState.me||!ids.includes(args.p_profile))return {data:null,error:{message:'unavailable'}};
      const rows=mockState.handshakes.filter(r=>(ids.includes(r.user_id)&&r.guardian_id===args.p_other)||(ids.includes(r.guardian_id)&&r.user_id===args.p_other));
      const pending=rows.find(r=>r.status==='pending'),proof=rows.find(r=>['accepted','active'].includes(r.status)),row=proof||pending||rows[0];
      const data={status:proof?'accepted':pending?(ids.includes(pending.user_id)?'pending_sent':'pending_received'):row?.status||'none',eligible:!!proof,handshake:row?{...row}:null,pending:pending?{...pending}:null};
      if(mockState.handshakePairDelay)await mockState.handshakePairDelay;
      return {data,error:null};
    }
    if(name==='rpc_handshake_decide'){
      const ids=mockState.notificationOwnerIds||[mockState.me];
      const row=mockState.handshakes.find(r=>r.id===args.p_id&&r.guardian_id===args.p_recipient&&ids.includes(r.guardian_id));
      if(args.p_actor!==mockState.me||!row)return {data:null,error:null};
      const target=args.p_accept?'active':'declined';
      if(row.status!=='pending'&&row.status!==target)return {data:null,error:null};
      row.status=target;return {data:{...row},error:null};
    }
    if(name==='rpc_guardian_review_submit'){
      const ids=mockState.notificationOwnerIds||[mockState.me];
      if(args.p_actor!==mockState.me||!ids.includes(args.p_profile)||mockState.guardianReviews.some(r=>ids.includes(r.user_id)&&r.guardian_id===args.p_guardian))return {data:null,error:{message:'review refused'}};
      const proof=mockState.handshakes.find(h=>['active','accepted'].includes(h.status)&&((ids.includes(h.user_id)&&h.guardian_id===args.p_guardian)||(ids.includes(h.guardian_id)&&h.user_id===args.p_guardian)));
      if(!proof)return {data:null,error:{message:'Handshake required'}};
      const row={id:args.p_id,guardian_id:args.p_guardian,user_id:args.p_profile,user_name:'Me',handshake_id:proof.id,rating:args.p_rating,comment:args.p_comment,created_at:new Date().toISOString()};
      mockState.guardianReviews.push(row);return {data:{...row},error:null};
    }
    if(name==='rpc_guardian_reviewed'){
      const ids=mockState.notificationOwnerIds||[mockState.me];
      if(mockState.reviewStateError||args.p_actor!==mockState.me||!ids.includes(args.p_profile))return {data:null,error:{message:'unavailable'}};
      return {data:mockState.guardianReviews.some(r=>ids.includes(r.user_id)&&r.guardian_id===args.p_guardian),error:null};
    }
    if (name === 'rpc_notification_inbox') {
      mockState.notificationReads++;
      if (!mockState.me || args.p_actor !== mockState.me || mockState.notificationError) return {data:null,error:{message:'unavailable'}};
      const ids=mockState.notificationOwnerIds || [mockState.me];
      const rows=mockState.notifications.filter(n=>!n.user_id || ids.includes(n.user_id));
      const result={ owner_ids:ids, items:rows.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id)).slice(0,50), unread_count:rows.filter(n=>!n.read&&n.type!=='dm_request').length };
      const delay=mockState.notificationDelay;
      if(delay) await delay;
      return {data:result,error:null};
    }
    if (name === 'rpc_notification_mark_read') {
      if (!mockState.me || args.p_actor !== mockState.me) return {data:null,error:{message:'wrong actor'}};
      const ids=mockState.notificationOwnerIds || [mockState.me];
      const row=mockState.notifications.find(n=>n.id===args.p_id&&(!n.user_id||ids.includes(n.user_id)));
      if(!row)return {data:null,error:null};
      row.read=true;
      const saved={...row};
      if(mockState.notificationWriteDelay) await mockState.notificationWriteDelay;
      return {data:saved,error:null};
    }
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
      if(mockState.dmCountError) return {data:null,error:{message:'DM count unavailable'}};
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
  auth: {
    getSession: async () => ({data:{session: mockState.me ? {user:{id:mockState.me}} : null}}),
    onAuthStateChange: cb => {
      mockState.authListeners.add(cb);
      cb('INITIAL_SESSION',mockState.me ? {user:{id:mockState.me}} : null);
      return {data:{subscription:{unsubscribe(){mockState.authListeners.delete(cb)}}}};
    }
  }
};

export function switchMockActor(actor) {
  mockState.me=actor;
  for(const cb of mockState.authListeners) cb(actor?'SIGNED_IN':'SIGNED_OUT',actor?{user:{id:actor}}:null);
}

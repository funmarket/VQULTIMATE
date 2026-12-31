import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';

register('./helpers/mock-loader.mjs', import.meta.url);

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'navigator', 'Element', 'HTMLElement', 'HTMLInputElement', 'SVGElement', 'Node', 'MutationObserver', 'getComputedStyle', 'localStorage', 'Event']) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: dom.window[key] });
}
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
await import('../src/i18n/index.ts');
const { SecureChatModal } = await import('../src/components/vibe/SecureChatModal.tsx');
const { PulseDmModal } = await import('../src/components/PulseDmModal.tsx');
const { UserProfileCard } = await import('../src/components/UserProfileCard.tsx');
const { useBellCount } = await import('../src/components/useBellCount.ts');
const { useNotificationInbox } = await import('../src/domains/d23_notifications/useNotificationInbox.ts');
const { mockState, resetMockState } = await import('./helpers/supabase-mock.mjs');

const user = {
  id: 'usr_me', username: 'me', full_name: 'Me', avatar_url: '', reputation: 0, role: 'explorer', created_at: '2026-01-01T00:00:00.000Z'
};
const other = { id: 'usr_other', name: 'Other', handle: 'other', avatar: '' };
const profile = { ...user, id: 'usr_other', username: 'other', full_name: 'Other' };

function mount(element) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => { root.render(element); });
  return { unmount() { act(() => { root.unmount(); }); host.remove(); } };
}

async function waitFor(check, label) {
  const start = Date.now();
  while (Date.now() - start < 1500) {
    if (check()) return;
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  }
  throw new Error(`timed out waiting for ${label}: ${document.body.textContent}`);
}

function chatProps(overrides = {}) {
  return {
    activeChatUser: other,
    user,
    chatMessages: overrides.chatMessages || [],
    setChatMessages: () => {},
    setDmAuthError: () => {},
    setActiveChatUser: () => {},
    dmAuthError: null,
    ...overrides
  };
}

test.beforeEach(() => {
  resetMockState();
  document.body.innerHTML = '';
});

test('SecureChatModal shows request states and keeps history visible', async () => {
  mockState.messages = [];
  mockState.pairState = 'open';
  const open = mount(React.createElement(SecureChatModal, chatProps({
    chatMessages: [{ id: 'm1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'old hello', created_at: '2026-01-01T00:00:00.000Z', read: false }]
  })));
  await waitFor(() => document.querySelector('input[placeholder="Send a private vibe message..."]'), 'open composer');
  assert.match(document.body.textContent, /old hello/);
  open.unmount();

  resetMockState();
  mockState.pairState = 'request_sent';
  const sent = mount(React.createElement(SecureChatModal, chatProps({
    chatMessages: [{ id: 'm1', sender_id: 'usr_me', recipient_id: 'usr_other', content: 'first', created_at: '2026-01-01T00:00:00.000Z', read: false }]
  })));
  await waitFor(() => document.body.textContent.includes('Message request sent'), 'request sent');
  assert.equal(document.querySelector('input[placeholder="Send a private vibe message..."]'), null);
  assert.match(document.body.textContent, /first/);
  sent.unmount();

  resetMockState();
  mockState.pairState = 'declined_sent';
  const declined = mount(React.createElement(SecureChatModal, chatProps()));
  await waitFor(() => document.body.textContent.includes('Your message request was declined.'), 'declined');
  declined.unmount();
});

test('SecureChatModal recipient can accept or see an answer error', async () => {
  mockState.pairState = 'request_received';
  mockState.requests = [{ id: 'req1', requester_id: 'usr_other', recipient_id: 'usr_me', status: 'pending' }];
  function Harness() {
    const [error, setError] = React.useState(null);
    return React.createElement(SecureChatModal, chatProps({ dmAuthError: error, setDmAuthError: setError }));
  }
  const view = mount(React.createElement(Harness));
  await waitFor(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'Accept'), 'accept');
  mockState.answerError = 'Your answer could not be saved. Please try again.';
  await act(async () => {
    [...document.querySelectorAll('button')].find(button => button.textContent === 'Decline').click();
  });
  await waitFor(() => document.body.textContent.includes('Your answer could not be saved'), 'decline error');
  view.unmount();
});

test('PulseDmModal lists incoming requests and sender pending state', async () => {
  mockState.requests = [{ id: 'req1', requester_id: 'usr_other', recipient_id: 'usr_me', status: 'pending' }];
  mockState.messages = [{ id: 'p1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'please accept', created_at: '2026-01-01T00:00:00.000Z', read: false }];
  const view = mount(React.createElement(PulseDmModal, { user, onClose: () => {} }));
  await waitFor(() => document.body.textContent.includes('Direct Feed'), 'tabs');
  await act(async () => {
    [...document.querySelectorAll('button')].find(button => button.textContent === 'Requests').click();
  });
  await waitFor(() => document.body.textContent.includes('please accept') && document.body.textContent.includes('Accept'), 'requests tab');
  view.unmount();

  resetMockState();
  mockState.pairState = 'request_sent';
  mockState.messages = [{ id: 'p2', sender_id: 'usr_me', recipient_id: 'usr_other', content: 'hello', created_at: '2026-01-01T00:00:00.000Z', read: false }];
  const pending = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.body.textContent.includes('Message request sent'), 'pulse pending');
  assert.equal(document.querySelector('input[placeholder="Write a message"]'), null);
  pending.unmount();
});

test('PulseDmModal shows the declined sender state', async () => {
  mockState.pairState = 'declined_sent';
  mockState.messages = [{ id: 'p3', sender_id: 'usr_me', recipient_id: 'usr_other', content: 'hello', created_at: '2026-01-01T00:00:00.000Z', read: false }];
  const view = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.body.textContent.includes('Your message request was declined.'), 'pulse declined');
  assert.equal(document.querySelector('input[placeholder="Write a message"]'), null);
  assert.equal(document.querySelector('[role="alert"]'), null);
  view.unmount();
});

test('in-thread Accept stays enabled when the stored recipient id is a linked legacy id', async () => {
  mockState.pairState = 'request_received';
  mockState.requestId = 'req-legacy';
  mockState.requests = [{ id: 'req-legacy', requester_id: 'usr_other', recipient_id: 'old_me', status: 'pending' }];
  const view = mount(React.createElement(SecureChatModal, chatProps()));
  await waitFor(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'Accept' && !button.disabled), 'legacy accept');
  view.unmount();
});

test('bell count includes a pending request once', async () => {
  mockState.notifications = [{ id: 'n1', title: 'Message request', message: 'Someone sent you a message request.', type: 'dm_request', read: false, created_at: '2026-01-01T00:00:00.000Z' }];
  mockState.requests = [{ id: 'req1', requester_id: 'usr_other', recipient_id: 'usr_me', status: 'pending' }];
  function Bell() {
    const count = useBellCount(useNotificationInbox('usr_me', false));
    return React.createElement('span', null, String(count));
  }
  const view = mount(React.createElement(Bell));
  await waitFor(() => document.body.textContent === '1', 'single bell count');
  view.unmount();
});

test('a received request with no request id still shows the reply box', async () => {
  mockState.pairState = 'request_received';
  mockState.requestId = null;
  mockState.requests = [];
  const view = mount(React.createElement(SecureChatModal, chatProps()));
  await waitFor(() => document.querySelector('input[placeholder="Send a private vibe message..."]'), 'reply box without request id');
  assert.equal([...document.querySelectorAll('button')].some(button => button.textContent === 'Accept'), false);
  view.unmount();
});

function messageButton() {
  return document.querySelector('button[aria-label="Message @other"]');
}

test('UserProfileCard shows a name-adjacent message icon for any signed-in viewer', async () => {
  let opened = null;
  const view = mount(React.createElement(UserProfileCard, {
    profile,
    currentUser: user,
    onClose: () => {},
    onMessage: (item) => { opened = item.id; }
  }));
  await waitFor(() => messageButton(), 'message icon');
  const heading = [...document.querySelectorAll('h3')].find(node => node.textContent === 'Other');
  assert.ok(heading, 'display name heading');
  assert.equal(heading.nextElementSibling, messageButton());
  assert.equal([...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Message'), false);
  await act(async () => { messageButton().click(); });
  assert.equal(opened, 'usr_other');
  view.unmount();

  const self = mount(React.createElement(UserProfileCard, {
    profile: user,
    currentUser: user,
    onClose: () => {},
    onMessage: () => {}
  }));
  await waitFor(() => document.body.textContent.includes('Me'), 'own profile');
  assert.equal(document.querySelector('button[aria-label="Message @me"]'), null);
  self.unmount();
});

test('UserProfileCard message icon asks a guest to sign in', async () => {
  let opened = null;
  let asked = false;
  const onNeed = () => { asked = true; };
  window.addEventListener('vq:account-needed', onNeed);
  const view = mount(React.createElement(UserProfileCard, {
    profile,
    currentUser: null,
    onClose: () => {},
    onMessage: (item) => { opened = item.id; }
  }));
  await waitFor(() => messageButton(), 'guest message icon');
  await act(async () => { messageButton().click(); });
  window.removeEventListener('vq:account-needed', onNeed);
  assert.equal(asked, true);
  assert.equal(opened, null);
  view.unmount();
});

test('Pulse feed lists each conversation once in most-recent order', async () => {
  mockState.messages = [
    { id: 'm3', sender_id: 'usr_me', recipient_id: 'usr_other', content: 'latest other', created_at: '2026-12-29T21:43:00Z', read: false },
    { id: 'm2', sender_id: 'usr_third', recipient_id: 'usr_me', content: 'latest third', created_at: '2026-12-29T21:42:00Z', read: false },
    { id: 'm1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'old other', created_at: '2026-12-29T21:41:00Z', read: true }
  ];
  const view = mount(React.createElement(PulseDmModal, { user, onClose: () => {} }));
  await waitFor(() => document.body.textContent.includes('latest other'), 'inbox previews');
  const previews = [...document.querySelectorAll('p')].map(el => el.textContent).filter(text => ['latest other', 'latest third', 'old other'].includes(text));
  assert.deepEqual(previews, ['latest other', 'latest third']);
  view.unmount();
});

test('Pulse thread shows oldest to newest, independently of global feed order', async () => {
  mockState.messages = [
    { id: 'm3', sender_id: 'usr_me', recipient_id: 'usr_other', content: 'Newest bubble', created_at: '2026-12-29T21:43:00Z', read: false },
    { id: 'm2', sender_id: 'usr_third', recipient_id: 'usr_me', content: 'Different conversation', created_at: '2026-12-29T21:42:00Z', read: false },
    { id: 'm1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'Oldest bubble', created_at: '2026-12-29T21:41:00Z', read: true }
  ];
  const view = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.body.textContent.includes('Newest bubble'), 'selected thread');
  const content = document.body.textContent;
  assert.ok(content.indexOf('Oldest bubble') < content.indexOf('Newest bubble'));
  assert.ok(!content.includes('Different conversation'));
  view.unmount();
});

test('Pulse fetches earlier thread history using the cursor, without duplicating rows', async () => {
  mockState.messages = Array.from({ length: 101 }, (_, i) => ({
    id: 'page-' + String(i).padStart(3,'0'), sender_id: 'usr_me', recipient_id: 'usr_other',
    content: 'Page bubble ' + i, created_at: new Date(Date.UTC(2026, 11, 29, 20, 0, i)).toISOString(), read: false
  }));
  const view = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.body.textContent.includes('Page bubble 100'), 'latest page');
  assert.ok(!document.body.textContent.includes('Page bubble 0'));
  const older = [...document.querySelectorAll('button')].find(button => button.textContent === 'Load older messages');
  assert.ok(older);
  await act(async () => older.click());
  await waitFor(() => document.body.textContent.includes('Page bubble 0'), 'older page');
  const content = document.body.textContent;
  assert.ok(content.indexOf('Page bubble 0') < content.indexOf('Page bubble 100'));
  assert.equal([...document.querySelector('[role=log]').querySelectorAll('div')].filter(el => el.textContent === 'Page bubble 100').length, 1);
  view.unmount();
});

test('Pulse file picker saves the attachment through the existing DM writer', async () => {
  const view = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.querySelector('input[type=file]'), 'attachment picker');
  const input = document.querySelector('input[type=file]');
  const file = new File([new Uint8Array([1,2,3])], 'example.png', { type: 'image/png' });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  await act(async () => input.dispatchEvent(new Event('change', {bubbles: true})));
  await waitFor(() => document.body.textContent.includes('example.png'), 'attachment ready');
  await act(async () => document.querySelector('button[aria-label="Send"]').click());
  await waitFor(() => mockState.messages.length === 1, 'saved attachment');
  assert.equal(mockState.messages[0].attachment.mime,'image/png');
  assert.equal(mockState.messages[0].attachment.name,'example.png');
  assert.ok(mockState.files.has(mockState.messages[0].attachment.path));
  assert.equal(mockState.messages[0].recipient_id,'usr_other');
  assert.equal(mockState.pairState,'request_sent');
  view.unmount();
});

test('a failed private upload does not create a message or discard its visible draft', async () => {
  mockState.uploadError = 'Storage unavailable';
  const view = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.querySelector('input[type=file]'), 'attachment picker');
  const input = document.querySelector('input[type=file]');
  Object.defineProperty(input, 'files', { value: [new File(['document'], 'brief.pdf', {type:'application/pdf'})], configurable: true });
  await act(async () => input.dispatchEvent(new Event('change', {bubbles:true})));
  await act(async () => document.querySelector('button[aria-label="Send"]').click());
  await waitFor(() => document.body.textContent.includes('Storage unavailable'), 'honest upload refusal');
  assert.equal(mockState.messages.length,0);
  assert.ok(document.body.textContent.includes('brief.pdf'));
  view.unmount();
});

test('Pulse rereads persisted history on a realtime invalidation', async () => {
  mockState.messages = [{id:'live1',sender_id:'usr_other',recipient_id:'usr_me',content:'Before update',created_at:'2026-12-29T20:00:00Z',read:false}];
  const view = mount(React.createElement(PulseDmModal,{user,onClose:()=>{},initialRecipient:'usr_other'}));
  await waitFor(()=>document.body.textContent.includes('Before update'),'first page');
  mockState.messages.push({id:'live2',sender_id:'usr_other',recipient_id:'usr_me',content:'Actual saved update',created_at:'2026-12-29T20:01:00Z',read:false});
  await act(async()=>{ for(const invalidate of mockState.dmListeners) invalidate({new:{content:'Untrusted event payload'}}); });
  await waitFor(()=>document.body.textContent.includes('Actual saved update'),'authorized re-read');
  assert.ok(!document.body.textContent.includes('Untrusted event payload'));
  view.unmount();
  assert.equal(mockState.dmListeners.size,0);
});

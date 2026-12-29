import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';

register('./helpers/mock-loader.mjs', import.meta.url);

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'navigator', 'Element', 'HTMLElement', 'HTMLInputElement', 'SVGElement', 'Node', 'MutationObserver', 'getComputedStyle', 'localStorage']) {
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
const { mockState, resetMockState, setFollows } = await import('./helpers/supabase-mock.mjs');

const user = {
  id: 'usr_me',
  username: 'me',
  full_name: 'Me',
  avatar_url: '',
  reputation: 0,
  role: 'explorer',
  created_at: '2026-01-01T00:00:00.000Z'
};
const other = { id: 'usr_other', name: 'Other', handle: 'other', avatar: '' };

function mount(element) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => { root.render(element); });
  return {
    host,
    rerender(next) { act(() => { root.render(next); }); },
    unmount() { act(() => { root.unmount(); }); host.remove(); }
  };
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
    setDmAuthError: overrides.setDmAuthError || (() => {}),
    setActiveChatUser: () => {},
    dmAuthError: overrides.dmAuthError ?? null,
    ...overrides
  };
}

test.beforeEach(() => {
  resetMockState();
  document.body.innerHTML = '';
});

test('SecureChatModal locks each follow state and opens the composer on mutual ECHO', async () => {
  const cases = [
    { follows: [], expect: 'ECHO', composer: false },
    { follows: [['usr_me', 'usr_other']], expect: 'Waiting for their ECHO back', composer: false },
    { follows: [['usr_other', 'usr_me']], expect: 'ECHO Back', composer: false },
    { follows: [['usr_me', 'usr_other'], ['usr_other', 'usr_me']], expect: 'Send a private vibe message...', composer: true }
  ];

  for (const scenario of cases) {
    resetMockState();
    setFollows(scenario.follows);
    const view = mount(React.createElement(SecureChatModal, chatProps({
      chatMessages: [{ id: 'm1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'old hello', created_at: '2026-01-01T00:00:00.000Z', read: false }]
    })));
    await waitFor(() => document.body.textContent.includes('old hello'), 'history');
    await waitFor(() => document.body.textContent.includes(scenario.expect) || Boolean(document.querySelector('input[placeholder="Send a private vibe message..."]')), scenario.expect);
    assert.equal(Boolean(document.querySelector('input[placeholder="Send a private vibe message..."]')), scenario.composer);
    if (!scenario.composer) {
      assert.match(document.body.textContent, /old hello/);
      assert.doesNotMatch(document.body.textContent, /You both ECHO each other/);
      if (scenario.expect === 'ECHO') assert.ok([...document.querySelectorAll('button')].some(button => button.textContent === 'ECHO'));
      if (scenario.expect === 'ECHO Back') assert.ok([...document.querySelectorAll('button')].some(button => button.textContent === 'ECHO Back'));
    } else {
      assert.equal(document.querySelector('input[placeholder="Send a private vibe message..."]').placeholder, 'Send a private vibe message...');
    }
    view.unmount();
  }
});

test('SecureChatModal shows Couldn\'t check and Retry, then recovers', async () => {
  mockState.followError = 'network down';
  let authError = null;
  const view = mount(React.createElement(SecureChatModal, chatProps({
    dmAuthError: null,
    setDmAuthError: (value) => { authError = typeof value === 'function' ? value(authError) : value; }
  })));
  await waitFor(() => document.body.textContent.includes("Couldn't check"), 'load error');
  assert.ok([...document.querySelectorAll('button')].some(button => button.textContent === 'Retry'));
  mockState.followError = null;
  setFollows([['usr_me', 'usr_other'], ['usr_other', 'usr_me']]);
  await act(async () => {
    [...document.querySelectorAll('button')].find(button => button.textContent === 'Retry').click();
  });
  await waitFor(() => document.querySelector('input[placeholder="Send a private vibe message..."]'), 'composer after retry');
  view.unmount();
});

test('SecureChatModal shows a failed send and a failed ECHO tap', async () => {
  setFollows([['usr_me', 'usr_other'], ['usr_other', 'usr_me']]);
  mockState.sendError = { code: '42501', message: 'You cannot contact this person.' };
  let authError = null;
  function Harness() {
    const [error, setError] = React.useState(null);
    authError = error;
    return React.createElement(SecureChatModal, chatProps({ dmAuthError: error, setDmAuthError: setError }));
  }
  const view = mount(React.createElement(Harness));
  await waitFor(() => document.querySelector('input[placeholder="Send a private vibe message..."]'), 'open composer');
  const input = document.querySelector('input[placeholder="Send a private vibe message..."]');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, 'hello');
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await act(async () => {
    document.querySelector('button[aria-label="Send"]').closest('form').requestSubmit();
  });
  await waitFor(() => document.body.textContent.includes('You cannot contact this person.'), 'blocked send error');
  view.unmount();

  resetMockState();
  mockState.echoError = 'Failed to ECHO user.';
  function EchoHarness() {
    const [error, setError] = React.useState(null);
    return React.createElement(SecureChatModal, chatProps({ dmAuthError: error, setDmAuthError: setError }));
  }
  const locked = mount(React.createElement(EchoHarness));
  await waitFor(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'ECHO'), 'ECHO button');
  await act(async () => {
    [...document.querySelectorAll('button')].find(button => button.textContent === 'ECHO').click();
  });
  await waitFor(() => document.body.textContent.includes('Failed to ECHO user.'), 'echo error');
  locked.unmount();
});

test('PulseDmModal holds the locked panel until the follow check finishes, then shows each state', async () => {
  mockState.messages = [{
    id: 'p1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'pulse history', created_at: '2026-01-01T00:00:00.000Z', read: false
  }];
  const view = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  assert.doesNotMatch(document.body.textContent, /You cannot message yet/);
  await waitFor(() => document.body.textContent.includes('pulse history'), 'pulse history');
  await waitFor(() => document.body.textContent.includes('ECHO'), 'none state');
  assert.match(document.body.textContent, /You cannot message yet/);
  view.unmount();

  resetMockState();
  mockState.messages = [{
    id: 'p1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'pulse history', created_at: '2026-01-01T00:00:00.000Z', read: false
  }];
  setFollows([['usr_me', 'usr_other']]);
  const waiting = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.body.textContent.includes('Waiting for their ECHO back'), 'i_echo');
  waiting.unmount();

  resetMockState();
  mockState.messages = [{
    id: 'p1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'pulse history', created_at: '2026-01-01T00:00:00.000Z', read: false
  }];
  setFollows([['usr_other', 'usr_me']]);
  const back = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.body.textContent.includes('ECHO Back'), 'they_echo');
  back.unmount();

  resetMockState();
  mockState.messages = [{
    id: 'p1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'pulse history', created_at: '2026-01-01T00:00:00.000Z', read: false
  }];
  setFollows([['usr_me', 'usr_other'], ['usr_other', 'usr_me']]);
  const open = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.querySelector('input[placeholder="Write a message"]'), 'mutual composer');
  open.unmount();
});

test('PulseDmModal shows Retry after a load error and a failed ECHO tap while locked', async () => {
  mockState.messages = [{
    id: 'p1', sender_id: 'usr_other', recipient_id: 'usr_me', content: 'pulse history', created_at: '2026-01-01T00:00:00.000Z', read: false
  }];
  mockState.followError = 'network down';
  const view = mount(React.createElement(PulseDmModal, { user, onClose: () => {}, initialRecipient: 'usr_other' }));
  await waitFor(() => document.body.textContent.includes("Couldn't check"), 'pulse load error');
  mockState.followError = null;
  await act(async () => {
    [...document.querySelectorAll('button')].find(button => button.textContent === 'Retry').click();
  });
  await waitFor(() => document.body.textContent.includes('ECHO'), 'retry recovered');
  mockState.echoError = 'Failed to ECHO user.';
  await act(async () => {
    [...document.querySelectorAll('button')].find(button => button.textContent === 'ECHO').click();
  });
  await waitFor(() => document.body.textContent.includes('Failed to ECHO user.'), 'pulse echo error');
  view.unmount();
});

test('linked legacy ids count as mutual ECHO for the client check', async () => {
  const { checkFollowState } = await import('../src/domains/d03_social_graph/api.ts');
  mockState.me = 'old_me';
  mockState.ids.old_me = ['old_me', 'usr_me'];
  mockState.ids.usr_other = ['usr_other'];
  setFollows([['usr_me', 'usr_other'], ['usr_other', 'usr_me']]);
  const result = await checkFollowState('old_me', 'usr_other');
  assert.equal(result.state, 'mutual');
});

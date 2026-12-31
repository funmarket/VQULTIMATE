import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';

register('./helpers/mock-loader.mjs', import.meta.url);

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
for (const key of ['window', 'document', 'navigator', 'Element', 'HTMLElement', 'HTMLTextAreaElement', 'SVGElement', 'Node', 'MutationObserver', 'getComputedStyle', 'localStorage']) {
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: dom.window[key] });
}
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { act } = await import('react');
await import('../src/i18n/index.ts');
const { GuardianReviews } = await import('../src/components/guardianDetail/GuardianReviews.tsx');
const { mockState, resetMockState } = await import('./helpers/supabase-mock.mjs');

const guardian = { id: 'usr_guide', name: 'Guide', handle: 'guide', type: 'local' };
const user = {
  id: 'usr_me', username: 'me', full_name: 'Me', avatar_url: '', reputation: 0, role: 'explorer', created_at: '2026-01-01T00:00:00.000Z'
};

function mount(element) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => { root.render(element); });
  return {
    host,
    unmount() { act(() => { root.unmount(); }); host.remove(); }
  };
}

async function waitFor(check, label) {
  const start = Date.now();
  while (Date.now() - start < 1500) {
    if (check()) return;
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  }
  throw new Error(label);
}

test('Guardian reviews explain when a Handshake is still required', async () => {
  resetMockState();
  const view = mount(React.createElement(GuardianReviews, {
    guardian, currentUser: user, actor:'usr_me', eligible:true, handshakeStatus: 'none'
  }));
  await waitFor(() => view.host.textContent.includes('Handshake required before reviews can be posted.'), 'missing handshake gate');
  assert.equal(view.host.querySelector('form'), null);
  view.unmount();
});

test('Guardian reviews explain a pending Handshake', async () => {
  resetMockState();
  const view = mount(React.createElement(GuardianReviews, {
    guardian, currentUser: user, actor:'usr_me', eligible:true, handshakeStatus: 'pending_sent'
  }));
  await waitFor(() => view.host.textContent.includes('Your Handshake is still waiting.'), 'missing pending copy');
  assert.equal(view.host.querySelector('form'), null);
  view.unmount();
});

test('Guardian reviews show the form after an accepted Handshake', async () => {
  resetMockState();
  const view = mount(React.createElement(GuardianReviews, {
    guardian, currentUser: user, actor:'usr_me', eligible:true, handshakeStatus: 'accepted'
  }));
  await waitFor(() => view.host.querySelector('form'), 'review form missing');
  view.unmount();
});

test('Guardian reviews say when this person already reviewed', async () => {
  resetMockState();
  mockState.guardianReviews = [{
    id: 'rev_1', guardian_id: 'usr_guide', user_id: 'usr_me', user_name: 'Me', rating: 5, comment: 'Great walk', created_at: '2026-12-01T00:00:00.000Z'
  }];
  const view = mount(React.createElement(GuardianReviews, {
    guardian, currentUser: user, actor:'usr_me', eligible:true, handshakeStatus: 'accepted'
  }));
  await waitFor(() => view.host.textContent.includes('You already shared a review for this Guardian.'), 'missing already-reviewed state');
  assert.equal(view.host.querySelector('form'), null);
  view.unmount();
});

test('a successful empty remote Handshake read cannot resurrect global cached acceptance', async () => {
  resetMockState();
  localStorage.setItem('vq_handshakes_store',JSON.stringify([{id:'obsolete',user_id:user.id,guardian_id:guardian.id,status:'active'}]));
  try {
    const {getHandshakeStatus}=await import('../src/domains/d22_handshake/api.ts');
    const result=await getHandshakeStatus(user.id,guardian.id);
    assert.equal(result.status,'none');
  } finally { localStorage.removeItem('vq_handshakes_store'); }
});

test('review form does not become available when already-reviewed read fails',async()=>{
 resetMockState();mockState.reviewStateError=true;
 const view=mount(React.createElement(GuardianReviews,{guardian,currentUser:user,actor:'usr_me',eligible:true,handshakeStatus:'accepted'}));
 await waitFor(()=>view.host.textContent.includes('Review eligibility unavailable.'),'missing unknown eligibility');
 assert.equal(view.host.querySelector('form'),null);view.unmount();
});
test('stale accepted display is not review authority',async()=>{
 resetMockState();const view=mount(React.createElement(GuardianReviews,{guardian,currentUser:user,actor:'usr_me',eligible:false,handshakeStatus:'accepted'}));
 await waitFor(()=>view.host.textContent.includes('Review eligibility unavailable.'),'missing stale restriction');
 assert.equal(view.host.querySelector('form'),null);view.unmount();
});

test('a delayed pre-save review list cannot erase the saved review',async()=>{
 resetMockState();
 mockState.handshakes=[{id:'hs',user_id:user.id,guardian_id:guardian.id,status:'active'}];
 let release;mockState.reviewListDelay=new Promise(r=>release=r);
 const view=mount(React.createElement(GuardianReviews,{guardian,currentUser:user,actor:'usr_me',eligible:true,handshakeStatus:'accepted'}));
 try {
  await waitFor(()=>view.host.querySelector('form'),'review form missing while list is still loading');
  const textarea=view.host.querySelector('textarea');
  await act(async()=>{
   Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value').set.call(textarea,'Persisted review');
   textarea.dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  });
  const submit=view.host.querySelector('button[type="submit"]');
  assert.equal(submit.disabled,false,'review text did not reach input state');
  await act(async()=>submit.click());
  await waitFor(()=>mockState.guardianReviews.length===1,'review was not saved');
  mockState.reviewListDelay=null;
  await act(async()=>release());
  await waitFor(()=>view.host.textContent.includes('Persisted review'),'stale list erased the saved review');
  assert.equal(mockState.guardianReviews.length,1);
 } finally {release();view.unmount();}
});

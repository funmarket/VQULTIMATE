import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { ShareContributionSections } from '../src/components/share/ShareContributionSections.tsx';

test('Share contribution and Connect controls invoke the existing editor navigation exactly once', async () => {
  const dom = new JSDOM('<!doctype html><body><div id="app"></div></body>', { url: 'http://localhost/' });
  const bindings = { window: dom.window, document: dom.window.document, navigator: dom.window.navigator, IS_REACT_ACT_ENVIRONMENT: true };
  const previous = Object.fromEntries(Object.keys(bindings).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(bindings)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('app'));
  const calls = [];
  try {
    await act(async () => root.render(React.createElement(ShareContributionSections, {
      onOpenContribution: kind => calls.push(kind),
      onCreateActivity: () => calls.push('activity'),
      onHostEvent: () => calls.push('event'),
      onSuggestVibe: () => calls.push('suggestion'),
      onNavigateCircles: () => calls.push('circles')
    })));
    const expected = [
      ['Post a Vibe', 'post'],
      ['Add a Place', 'place'],
      ['+ Create Activity', 'activity'],
      ['+ Create Event', 'event'],
      ['Curate Trail', 'trail'],
      ['Suggest a Vibe', 'suggestion'],
      ['Circles & Communities', 'circles']
    ];
    const buttons = [...document.querySelectorAll('button')];
    assert.equal(buttons.length, expected.length);
    for (const [label, intent] of expected) {
      const button = buttons.find(node => node.getAttribute('aria-label') === label || node.textContent.includes(label));
      assert.ok(button, 'missing ' + label);
      await act(async () => button.click());
      assert.equal(calls.at(-1), intent);
    }
    assert.deepEqual(calls, expected.map(([, intent]) => intent));
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test('unavailable editor destinations and unauthorized host-event affordance are not presented', () => {
  const html = renderToStaticMarkup(React.createElement(ShareContributionSections, {
    onSuggestVibe: () => {}
  }));
  assert.match(html, /Suggest Vibe/);
  for (const forbidden of [/Post a Vibe/, /Add a Place/, /Create Activity/, /Host Event/, /Curate Trail/, /Circles &amp; Communities/, /Aesthetic Echo/]) {
    assert.doesNotMatch(html, forbidden);
  }
});


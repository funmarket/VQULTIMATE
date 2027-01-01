import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('D23 owns explicit reminder state and uses captured actor for both commands',()=>{
 const api=src('src/domains/d23_notifications/gatheringReminders.ts');
 assert.match(api,/toAuthId\(profileId\)/);
 assert.match(api,/beginProfileSession\(actor\)/);
 assert.match(api,/g02_get_reminder/);
 assert.match(api,/g02_set_reminder/);
 assert.match(api,/p_actor: guard\.actor/);
 assert.match(api,/p_enabled: desired/);
 assert.match(api,/typeof data\.enabled !== 'boolean' \|\| typeof data\.eligible !== 'boolean'/);
});

test('Reminder toggle is added to the existing exact detail surfaces, never automatically subscribed from feed RSVP or save',()=>{
 const activity=src('src/components/HomeActivitiesSection.tsx');
 const event=src('src/components/FlashEventDetailModal.tsx');
 const button=src('src/components/notifications/GatheringReminderButton.tsx');
 assert.match(activity,/detailOnly&&<GatheringReminderButton kind="activity" id=\{act\.id\}/);
 assert.match(event,/<GatheringReminderButton kind="event" id=\{event\.id\}/);
 assert.doesNotMatch(activity,/setGatheringReminder/);
 assert.doesNotMatch(event,/setGatheringReminder/);
 assert.match(button,/aria-pressed=\{value\.enabled\}/);
 assert.match(button,/!value\.enabled && !value\.eligible/);
 assert.match(button,/if \(!profileId\) return null/);
 assert.match(button,/Retry reminder/);
});

test('Reminder state is scoped to actor epoch, profile and gathering, and lost acknowledgement reconciles readback',()=>{
 const hook=src('src/domains/d23_notifications/useGatheringReminder.ts');
 assert.match(hook,/sessionRef\.current = next/);
 assert.match(hook,/\[profileId, session\.actor, session\.epoch, kind, id\]/);
 assert.match(hook,/keyRevision\.current\.revision \+ 1/);
 assert.match(hook,/view\?\.scope === scope/);
 assert.match(hook,/const desired = !visible\.value\.enabled/);
 assert.match(hook,/catch \{\n\s*\/\/ A lost acknowledgement may have committed\. Read the saved state/);
 assert.match(hook,/await fetchGatheringReminder\(profileId, actor, kind, id\)/);
});

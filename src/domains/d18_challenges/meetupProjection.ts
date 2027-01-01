import type { PlaceMeetup } from '../d10_activities';
import type { VibeFlashEvent } from './types';

/** Presentation only: the Meetup remains owned by D10. */
export function projectMeetupToFlash(m: PlaceMeetup): VibeFlashEvent {
      const photo = m.photo_url || m.photoUrl;
      const cleanName = m.creator_handle.replace(/^@/, '');
      return {
        id: `meetup_${m.id}`,
        source: 'meetup',
        kind: 'meetup_flash',
        place_id: m.place_id,
        place_name: m.place_name,
        venue_name: m.place_name,
        address: m.place_address || m.place_name,
        title: m.title,
        description: m.description,
        category: 'Meetup',
        vibe_type: 'Meetup',
        creator_id: m.creator_id,
        creator_handle: m.creator_handle,
        creator_name: cleanName,
        creator_avatar: m.creator_avatar || '👥',
        lat: m.lat,
        lng: m.lng,
        starts_at: m.starts_at,
        expires_at: m.expires_at,
        vq_bounty: 0,
        entry_type: 'Free',
        max_capacity: m.max_attendees,
        // Visitors get the numbers, not who.
    interested_ids: [],
        going_ids: m.attendee_ids,
        going_count: m.attendee_count ?? m.attendee_ids.length,
        claimed_ids: [],
        photo_url: photo,
        photoUrl: photo,
        photos: m.gallery_urls?.length ? m.gallery_urls : photo ? [photo] : [],
        created_at: m.created_at,
      };
}

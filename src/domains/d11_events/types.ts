export type SuggestionCategory='place'|'event'|'vibe';
export type D11Read<T>={status:'unavailable';reason:string;data?:T}|{status:'loading';data?:T}|{status:'ready';data:T};
export const EVENT_CATEGORIES=['MUSIC','ART & CULTURE','ELECTRONIC','ACOUSTIC','NIGHTLIFE','COMMUNITY','FESTIVAL','OTHER'] as const;
export type EventCategory=typeof EVENT_CATEGORIES[number];
export type AdmissionKind='free'|'paid'|'required_charges'|'unknown';
export interface OfficialEventCard {
 id:string;title:string;description:string;category:EventCategory;place_id:string;
 organizer_name:string;organizer_profile_id:string|null;business_id:string|null;
 venue_name:string;venue_address:string|null;lat:number|null;lng:number|null;
 starts_at:string;ends_at:string;max_capacity:number;attendee_count:number;
 admission_kind:AdmissionKind;admission_amount:number|null;admission_currency:string|null;admission_details:string|null;
 photo_url:string|null;gallery_urls:string[];featured_alert:boolean;cancelled_at:string|null;hidden_at:string|null;
 is_attending:boolean;is_saved:boolean;can_manage:boolean;can_edit:boolean;
}
export interface EventInput {
 title:string;description:string;category:EventCategory;place_id:string;business_id:string|null;
 starts_at:string;ends_at:string;max_capacity:number;admission_kind:AdmissionKind;
 admission_amount:number|null;admission_currency:string|null;admission_details:string;featured_alert:boolean;
}

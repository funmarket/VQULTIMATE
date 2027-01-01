export interface EventOrganizerBusiness {id:string;name:string;kind:'business'|'venue';place_id:string|null}
export interface OrganizerAuthority {pro:boolean;businesses:EventOrganizerBusiness[]}
export type OrganizerAuthorityRead={status:'loading'|'unavailable';data:null}|{status:'ready';data:OrganizerAuthority};
export interface VerifiedBusiness extends EventOrganizerBusiness {active:boolean;operators:{handle:string;active:boolean}[]}

import type {OfficialEventCard} from '../../domains/d11_events';
export function eventPhase(row:OfficialEventCard,now=Date.now()):'closed'|'live'|'upcoming'{
 if(row.cancelled_at||row.hidden_at||Date.parse(row.ends_at)<=now)return 'closed';
 return Date.parse(row.starts_at)>now?'upcoming':'live';
}
export function admissionLabel(row:OfficialEventCard){
 const cost=row.admission_amount!=null&&row.admission_currency?row.admission_amount+' '+row.admission_currency:null;
 switch(row.admission_kind){case 'free':return 'Free admission';case 'paid':return cost?'Paid admission · '+cost:'Paid admission, amount unavailable';case 'required_charges':return cost?'Required charges · '+cost:'Required charges, amount not specified';default:return 'Admission information not provided';}
}
export function eventDirections(row:OfficialEventCard):string|null{
 return typeof row.lat==='number'&&typeof row.lng==='number'&&Number.isFinite(row.lat)&&Number.isFinite(row.lng)?'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',destination:row.lat+','+row.lng}):null;
}

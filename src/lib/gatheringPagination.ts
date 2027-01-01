/** Shared, non-owning pagination contract for the two separate gathering domains. */
export const GATHERING_PAGE_SIZE=30;
export type GatheringPhase='live'|'upcoming';
export type GatheringCursor={starts_at:string;id:string};
export type GatheringPage<T>={rows:T[];next:GatheringCursor|null};
export function gatheringPage<T extends GatheringCursor>(rows:T[]):GatheringPage<T>{
 const page=rows.slice(0,GATHERING_PAGE_SIZE),last=page.at(-1);
 return {rows:page,next:rows.length>GATHERING_PAGE_SIZE&&last?{starts_at:last.starts_at,id:last.id}:null};
}
export function validGatheringCursor(cursor:GatheringCursor):boolean{
 // Preserve database timestamp precision; do not round cursor dates through Date.toISOString.
 return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cursor.id)&&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(cursor.starts_at)&&Number.isFinite(Date.parse(cursor.starts_at));
}
export function mergeGatheringRows<T extends GatheringCursor>(...pages:T[][]):T[]{
 const rows=new Map<string,T>();for(const page of pages)for(const row of page)rows.set(row.id,row);
 return [...rows.values()].sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)||a.id.localeCompare(b.id));
}

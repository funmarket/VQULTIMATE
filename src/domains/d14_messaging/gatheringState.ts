export type GatheringKind='activity'|'event';
export type GatheringIntent={id:string;content:string};
export function gatheringScope(actor:string,kind:GatheringKind,id:string){return JSON.stringify([actor,kind,id]);}
export function nextGatheringIntent(previous:GatheringIntent|null,content:string,makeId=()=>crypto.randomUUID()):GatheringIntent{
 const normalized=content.trim();
 return previous?.content===normalized?previous:{id:makeId(),content:normalized};
}

import React, { useEffect, useState } from 'react';
import type { CityPulse, PulseParticipation } from '../../domains/d04_geo_presence';

export function PulseParticipationControl({participation,cities,onChange}: {
  participation: PulseParticipation;
  cities: CityPulse[];
  onChange: (cityId:string|null)=>Promise<void>;
}) {
  const [selected,setSelected]=useState('');
  useEffect(()=>setSelected(participation.cityId||''),[participation.cityId,participation.status]);
  if(participation.status==='guest') return null;
  const choices=cities.filter(c=>c.type==='city');
  return <section aria-label="Pulse participation" className="rounded-2xl border border-[#DBDBDB] dark:border-neutral-800 bg-white dark:bg-neutral-900 px-4 py-3 space-y-2">
    <h3 className="text-sm font-bold">Your city in Pulse</h3>
    <p className="text-xs text-[#65676B] dark:text-neutral-300">Optional: confirm a city to count your recent signed-in app activity in its aggregate. This is your reported area, not GPS or verified physical presence. We retain only your latest interaction and chosen city, never location history. You can stop sharing at any time.</p>
    {participation.status==='loading' && <p role="status" className="text-xs">Loading your Pulse setting…</p>}
    {participation.status==='unavailable' && <button type="button" onClick={participation.retry} className="min-h-11 text-sm font-semibold text-[#075CE5] dark:text-cyan-400">Retry Pulse setting</button>}
    {participation.error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{participation.error}</p>}
    {participation.status==='ready' && <>
      <p className="text-xs font-semibold" role="status">{participation.cityId ? 'City activity sharing is on.':'City activity sharing is off.'}</p>
      <label className="block text-xs font-semibold">Confirm your reported city
        <select aria-label="Confirm your reported city" value={selected} onChange={e=>setSelected(e.target.value)} disabled={participation.pending}
          className="mt-1 block min-h-11 w-full rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-white dark:bg-neutral-950 px-3 text-sm">
          <option value="">Choose a city</option>
          {participation.cityId && !choices.some(c=>c.id===participation.cityId) && <option value={participation.cityId}>Your currently shared city (catalog unavailable)</option>}
          {choices.map(c=><option key={c.id} value={c.id}>{[c.city,c.country].filter(Boolean).join(', ')}</option>)}
        </select>
      </label>
      <button type="button" disabled={participation.pending||!selected||selected===participation.cityId}
        onClick={()=>void onChange(selected)} className="min-h-11 w-full rounded-xl bg-[#0866FF] text-white text-sm font-semibold disabled:opacity-50">
        {participation.pending?'Saving…':participation.cityId?'Update shared city':'Share selected city in Pulse'}
      </button>
      {participation.cityId && <button type="button" disabled={participation.pending} onClick={()=>void onChange(null)}
        className="min-h-11 w-full rounded-xl border border-[#DBDBDB] dark:border-neutral-700 text-sm font-semibold disabled:opacity-50">Stop sharing city activity</button>}
    </>}
  </section>;
}

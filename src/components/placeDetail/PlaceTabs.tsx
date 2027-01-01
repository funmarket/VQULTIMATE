export type PlaceTab = 'info' | 'mayor' | 'meetups' | 'events';

export function PlaceTabs({ activeTab, meetupCount, onChange,meetupHasMore }: { activeTab: PlaceTab; meetupCount: number;meetupHasMore?:boolean; onChange: (tab: PlaceTab) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1" role="tablist" aria-label="Spot tabs">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'info'}
        onClick={() => onChange('info')}
        className={`py-2 px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer ${
          activeTab === 'info'
            ? 'bg-[#0866FF] dark:bg-blue-600 text-white shadow-md shadow-[#0866FF]/20 dark:shadow-blue-600/30'
            : 'text-[#65676B] dark:text-neutral-400 hover:bg-[#EFEFEF] dark:hover:bg-transparent hover:text-[#050505] dark:hover:text-white'
        }`}
      >
        <span>ℹ️</span>
        <span>Info</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'mayor'}
        onClick={() => onChange('mayor')}
        className={`py-2 px-3 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer ${
          activeTab === 'mayor'
            ? 'bg-[#0866FF] dark:bg-blue-600 text-white shadow-md shadow-[#0866FF]/20 dark:shadow-blue-600/30'
            : 'text-[#65676B] dark:text-neutral-400 hover:bg-[#EFEFEF] dark:hover:bg-transparent hover:text-[#050505] dark:hover:text-white'
        }`}
      >
        <span>👑</span>
        <span>Mayor & Badges</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeTab === 'meetups'}
        onClick={() => onChange('meetups')}
        className={`py-2 px-3 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer ${
          activeTab === 'meetups'
            ? 'bg-[#0866FF] dark:bg-blue-600 text-white shadow-md shadow-[#0866FF]/20 dark:shadow-blue-600/30'
            : 'text-[#65676B] dark:text-neutral-400 hover:bg-[#EFEFEF] dark:hover:bg-transparent hover:text-[#050505] dark:hover:text-white'
        }`}
      >
        <span>👥</span>
        <span>{meetupCount === 0 ? 'Meetups (0)' : `Meetups (${meetupCount}${meetupHasMore?'+':''})`}</span>
      </button>
      <button type="button" role="tab" aria-selected={activeTab==='events'} onClick={()=>onChange('events')} className={`py-2 px-3 rounded-xl font-semibold text-xs whitespace-nowrap ${activeTab==='events'?'bg-[#0866FF] dark:bg-blue-600 text-white':'text-[#65676B] dark:text-neutral-400'}`}>Events</button>
    </div>
  );
}

export function CloseDetails({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      className="w-full py-3 px-4 rounded-full border border-[#DBDBDB] dark:border-neutral-800 bg-[#EFEFEF] dark:bg-neutral-900/60 hover:bg-[#E4E6EB] dark:hover:bg-neutral-800 text-[#050505] dark:text-white font-bold text-sm text-center transition cursor-pointer"
    >
      Close Spot Details
    </button>
  );
}

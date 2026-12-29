import { useLayoutEffect, useRef, useState } from 'react';

/** Track whether the reader chose to leave the bottom. Never move someone reading older messages. */
export function useDmTimelineScroll(threadKey: string, newestId: string | undefined, oldestId?: string) {
  const ref = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const prepend = useRef<{ height: number; top: number } | null>(null);
  const [away, setAway] = useState(false);
  const jumpToLatest = () => {
    const element = ref.current;
    if (element) element.scrollTop = element.scrollHeight;
    following.current = true;
    setAway(false);
  };
  useLayoutEffect(() => {
    prepend.current = null;
    following.current = true;
    jumpToLatest();
  }, [threadKey]);
  useLayoutEffect(() => {
    if (following.current) jumpToLatest();
  }, [threadKey, newestId]);
  useLayoutEffect(() => {
    if (prepend.current && ref.current) {
      ref.current.scrollTop = prepend.current.top + ref.current.scrollHeight - prepend.current.height;
      prepend.current = null;
    }
  }, [oldestId]);
  const preparePrepend = () => {
    if (ref.current) {
      following.current = false;
      prepend.current = { height: ref.current.scrollHeight, top: ref.current.scrollTop };
    }
  };
  const onScroll = () => {
    const element = ref.current;
    if (!element) return;
    following.current = element.scrollHeight - element.clientHeight - element.scrollTop <= 48;
    setAway(!following.current);
  };
  return { ref, onScroll, away, jumpToLatest, preparePrepend };
}

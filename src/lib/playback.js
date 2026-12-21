// The ruler has its own center. Freeze it with the cursor when paused, so
// even the earliest reachable instant stays put as the wall clock advances.
export const createPlayback = limit => {
  let mode = 'live', rate = 1;
  let center, cursor, last, replay;
  const reset = () => {
    mode = 'live';
    rate = 1;
    last = null;
  };
  return {
    reset,
    get live() { return mode === 'live'; },
    get paused() { return mode === 'paused'; },
    get fast() { return mode === 'playing' && rate > 1; },
    pause() { mode = 'paused'; },
    play(speed, now) {
      mode = 'playing';
      rate = speed;
      last = now;
    },
    seek(offset) {
      mode = 'paused';
      cursor = center + Math.max(-limit, Math.min(limit, offset));
    },
    read(base, isReplay, now) {
      if (replay !== isReplay) {
        replay = isReplay;
        reset();
      }
      if (last == null || (mode === 'live' && !replay)) {
        center = cursor = base;
      } else if (mode !== 'paused') {
        cursor += Math.max(0, now - last) * rate;
        center = Math.min(base, cursor + limit);
        if (cursor >= base + limit) {
          cursor = base + limit;
          mode = 'paused';
        }
      }
      last = now;
      return { center, cursor, offset: cursor - center };
    }
  };
};

// A wake lock belongs to one viewing session. In particular, a delayed
// grant must never light up the screen after the observer closes the view.
export const MAX_AWAKE_MS = 15 * 60 * 1000;

export const createWakeLock = (provider, change) => {
  let active = null;

  const release = (reason = 'off') => {
    if (!active) return;
    const { sentinel, timer } = active;
    active = null;
    clearTimeout(timer);
    if (sentinel && !sentinel.released) sentinel.release().catch(() => {});
    change(reason);
  };

  const toggle = async () => {
    if (active) return release();
    const session = {};
    active = session;
    change('pending');
    try {
      const lock = await provider.request('screen');
      if (session !== active) {
        await lock.release();
        return;
      }
      session.sentinel = lock;
      if (lock.released) return release('released');
      lock.addEventListener('release', () => {
        if (active === session) release('released');
      }, { once: true });
      session.timer = setTimeout(() => release('timeout'), MAX_AWAKE_MS);
      change('on');
    } catch {
      if (active === session) release('denied');
    }
  };

  return { release, toggle };
};

const $ = selector => document.querySelector(selector);

export const createTimeline = onChange => {
  const play = $('#play');
  const seek = $('#seek');
  const speed = $('#speed');
  const live = $('#live');
  const ticks = $('#ticks');
  const limit = Number(seek.max) * 1000;
  let offset = 0;
  let paused = false;
  let last = Date.now();
  let lastMinute;

  const renderTicks = now => {
    const minute = Math.floor(now / 60000);
    if (lastMinute === minute) return;
    lastMinute = minute;
    const marks = [];
    for (let i = -90; i <= 90; i += 3) {
      const tick = document.createElement('span');
      if (i % 15 === 0) {
        tick.textContent = new Date((minute + i) * 60000).toISOString().slice(11, 16);
      }
      marks.push(tick);
    }
    ticks.replaceChildren(...marks);
  };
  const isLive = () => !paused && offset === 0 && speed.value === '1';

  const sync = () => {
    last = Date.now();
    onChange();
  };
  play.onclick = () => {
    paused = !paused;
    sync();
  };
  speed.onchange = () => {
    paused = false;
    sync();
  };
  seek.oninput = () => {
    offset = Number(seek.value) * 1000;
    paused = true;
    sync();
  };
  live.onclick = () => {
    paused = false;
    offset = 0;
    speed.value = '1';
    sync();
  };
  return {
    get live() { return isLive(); },
    date: (base, replay) => {
      const now = Date.now();
      // Offset is relative to an advancing real-time clock or a fixed replay epoch.
      const rate = (paused ? 0 : Number(speed.value)) - (replay ? 0 : 1);
      offset += (now - last) * rate;
      last = now;
      if (offset > limit) {
        offset = limit;
        paused = true;
      }
      offset = Math.max(-limit, offset);
      const date = new Date(base + offset);
      renderTicks(base);
      seek.value = Math.round(offset / 1000);
      seek.setAttribute('aria-valuetext', date.toUTCString());
      $('.playhead').style.left = (50 + 50 * offset / limit) + '%';
      play.title = paused ? 'Play' : 'Pause';
      play.setAttribute('aria-label', play.title);
      play.classList.toggle('paused', paused);
      live.querySelector('span').textContent = replay ? 'Reset' : isLive() ? 'Live' : 'Go live';
      live.title = replay ? 'Restart replay' : 'Return to the current time';
      live.classList.toggle('active', isLive() && !replay);
      return date;
    }
  };
};

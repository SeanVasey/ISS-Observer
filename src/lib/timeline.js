import { createPlayback } from './playback.js';

const $ = selector => document.querySelector(selector);

export const createTimeline = onChange => {
  const play = $('#play');
  const seek = $('#seek');
  const speed = $('#speed');
  const live = $('#live');
  const ticks = $('#ticks');
  const limit = Number(seek.max) * 1000;
  const clock = createPlayback(limit);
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
  play.onclick = () => {
    if (clock.paused) clock.play(Number(speed.value), Date.now());
    else clock.pause();
    onChange();
  };
  speed.onchange = () => {
    clock.play(Number(speed.value), Date.now());
    onChange();
  };
  seek.oninput = () => {
    clock.seek(Number(seek.value) * 1000);
    onChange();
  };
  live.onclick = () => {
    clock.reset();
    speed.value = '1';
    onChange();
  };
  return {
    get live() { return clock.live; },
    get fast() { return clock.fast; },
    date: (base, replay) => {
      const { cursor, center, offset } = clock.read(base, replay, Date.now());
      const { paused } = clock;
      if (clock.live && speed.value !== '1') speed.value = '1';
      const date = new Date(cursor);
      renderTicks(center);
      seek.value = Math.round(offset / 1000);
      seek.setAttribute('aria-valuetext', date.toUTCString());
      $('.playhead').style.left = (50 + 50 * offset / limit) + '%';
      play.title = paused ? 'Play' : 'Pause';
      play.setAttribute('aria-label', play.title);
      play.classList.toggle('paused', paused);
      live.querySelector('span').textContent = replay ? 'Reset' : clock.live ? 'Live' : 'Go live';
      live.title = replay ? 'Restart replay' : 'Return to the current time';
      live.classList.toggle('active', clock.live && !replay);
      return date;
    }
  };
};

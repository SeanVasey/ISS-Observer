import cities from '../assets/cities.json' with { type: 'json' };
import {
  city, coordinatePair, distanceSquared, nearest, searchPlaces, unpackPlaces, validLocation
} from './gazetteer.js';
import { load, save } from './storage.js';
import { validZone } from './format.js';
import { createElement, MapPin, X } from 'lucide';

const $ = selector => document.querySelector(selector);
const SAVED_KEY = 'observer-favorites';
let fallback;
const localCities = () => fallback ??= cities.map(row => city(...row));
const placesUrl = new URL('../assets/places.json', import.meta.url);
let local = [], pending;

const loadPlaces = () => {
  if (!pending) {
    pending = fetch(placesUrl).then(response => response.json())
      .then(data => { local = unpackPlaces(data); })
      .catch(() => { pending = null; }); // Natural Earth remains searchable.
  }
  return pending;
};

export const nearbyName = point => {
  const near = nearest(point, local) || nearest(point, localCities());
  return near ? 'Near ' + near.name : '';
};

const coordinates = point => point.lat.toFixed(4) + ', ' + point.lon.toFixed(4);
const clean = ({ name, lat, lon, zone }) => ({
  name: String(name || 'Custom coordinates').slice(0, 120), lat, lon,
  ...(validZone(zone) ? { zone } : {})
});

export const setupLocation = (current, onSelect, pick) => {
  const dialog = $('#location');
  const feedback = $('#location-feedback');
  const search = $('#location-search');
  const results = $('#results');
  const lat = $('#location-lat'), lon = $('#location-lon'), title = $('#location-title-input');
  const online = $('#online-search'), saveButton = $('#save-place');
  const locate = $('#use-location'), openTracker = $('#open-tracker');
  const saved = load(SAVED_KEY);
  const favorites = Array.isArray(saved) ? saved.filter(validLocation).map(clean) : [];
  const duplicate = point => distanceSquared(current, point) < 0.0001 ** 2;
  const endpoint = window.VASEY_CONFIG?.geocoder;
  const queries = new Map();
  let searchId = 0, lastQuery = 0, suggestions = [], deadline;

  const finishLocation = (message = '') => {
    clearTimeout(deadline);
    deadline = null;
    locate.setAttribute('aria-busy', 'false');
    locate.querySelector('span').textContent = 'Use my location';
    openTracker.hidden = true;
    feedback.textContent = message;
  };

  const apply = (place, device = false) => {
    if (!validLocation(place)) {
      feedback.textContent = 'Choose a latitude from −90 to 90 and longitude from −180 to 180.';
      return;
    }
    current = clean(place);
    dialog.close();
    onSelect(current, device);
  };

  const display = places => {
    suggestions = places;
    results.replaceChildren(...places.map(place => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = place.name;
      button.onclick = () => apply(place);
      return button;
    }));
  };

  const showSaved = () => {
    saveButton.disabled = favorites.some(duplicate);
    saveButton.querySelector('span').textContent = saveButton.disabled ? 'Saved' : 'Save current';
    saveButton.title = current.name;
    $('#saved-list').replaceChildren(...favorites.map((place, index) => {
      const item = document.createElement('div');
      const select = document.createElement('button');
      const remove = document.createElement('button');
      select.append(createElement(MapPin), place.name === 'Custom coordinates' ? coordinates(place) : place.name);
      select.onclick = () => apply(place);
      remove.append(createElement(X));
      remove.setAttribute('aria-label', 'Remove ' + place.name);
      remove.onclick = () => {
        favorites.splice(index, 1);
        storeFavorites();
        $('#saved-list button, #use-location').focus();
      };
      item.append(select, remove);
      return item;
    }));
  };

  const storeFavorites = () => {
    if (deadline) {
      searchId++;
      finishLocation();
    }
    feedback.textContent = save(SAVED_KEY, favorites) ? '' : 'Storage unavailable. Changes last for this visit.';
    showSaved();
  };

  saveButton.onclick = () => {
    favorites.push(clean(current));
    storeFavorites();
  };

  const suggest = () => {
    const q = search.value.trim();
    const point = coordinatePair(q);
    online.hidden = !endpoint || q.length < 2 || !!point || !navigator.onLine;
    if (point) display([{ ...point, name: coordinates(point) }]);
    else display(searchPlaces(q, local, localCities()));
  };

  const prepare = (point, picked = false) => {
    dialog.toggleAttribute('data-picked', picked);
    $('#location-title').textContent = picked ? 'Set observing spot' : 'Observer location';
    dialog.scrollTop = 0;
    const id = ++searchId;
    lat.value = point.lat.toFixed(4);
    lon.value = point.lon.toFixed(4);
    title.value = '';
    search.value = '';
    online.hidden = true;
    finishLocation();
    display([]);
    showSaved();
    if (!local.length) loadPlaces().then(() => {
      if (id === searchId && dialog.open && search.value) suggest();
    });
  };

  for (const trigger of document.querySelectorAll('[data-open="location"]')) {
    trigger.addEventListener('click', () => prepare(current));
  }
  dialog.addEventListener('close', () => {
    searchId++;
    finishLocation();
  });
  $('#coords-form').oninput = () => {
    searchId++;
    finishLocation();
  };
  search.oninput = () => {
    searchId++;
    finishLocation();
    suggest();
    if (!local.length && pending) {
      const id = searchId;
      pending.then(() => { if (id === searchId) suggest(); });
    }
  };

  dialog.addEventListener('keydown', event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    const options = [search, ...results.querySelectorAll('button')];
    const index = options.indexOf(document.activeElement);
    if (index === -1 || options.length < 2) return;
    const next = index + (event.key === 'ArrowDown' ? 1 : -1);
    if (options[next]) {
      options[next].focus();
      event.preventDefault();
    }
  });

  $('#search-form').onsubmit = event => {
    event.preventDefault();
    if (suggestions.length) apply(suggestions[0]);
    else feedback.textContent = 'No local matches. Try another spelling or coordinates.';
  };

  // Only the explicitly labeled online action sends a query. Never send
  // typed suggestions, current position, saved places or the shared URL.
  online.onclick = async () => {
    const q = search.value.trim();
    if (!endpoint || !q || coordinatePair(q)) return;
    if (deadline) searchId++;
    finishLocation();
    if (queries.has(q)) return display(queries.get(q));
    if (Date.now() - Math.max(lastQuery, Number(load('last-place-request')) || 0) < 1100) {
      feedback.textContent = 'Wait a second before searching again.';
      return;
    }
    const id = ++searchId;
    lastQuery = Date.now();
    save('last-place-request', lastQuery);
    feedback.textContent = 'Searching online…';
    try {
      const url = new URL(endpoint, location.origin);
      url.searchParams.set('q', q);
      url.searchParams.set('format', 'json');
      url.searchParams.set('limit', '5');
      if (window.VASEY_CONFIG.nominatimEmail) url.searchParams.set('email', window.VASEY_CONFIG.nominatimEmail);
      const response = await fetch(url, { signal: AbortSignal.timeout(6500), referrerPolicy: 'origin' });
      if (!response.ok) throw new Error('Search unavailable');
      const matches = (await response.json()).map(item => ({
        name: item.display_name, lat: +item.lat, lon: +item.lon
      })).filter(validLocation).slice(0, 5);
      if (id !== searchId) return;
      if (matches.length) {
        queries.set(q, matches);
        display(matches);
        feedback.textContent = '';
      } else {
        feedback.textContent = 'No online matches. Try a different name or coordinates.';
      }
    } catch {
      if (id === searchId) feedback.textContent = 'Online search unavailable. Try a city suggestion or coordinates.';
    }
  };

  $('#coords-form').onsubmit = event => {
    event.preventDefault();
    apply({ lat: lat.valueAsNumber, lon: lon.valueAsNumber, name: title.value.trim() || 'Custom coordinates' });
  };
  locate.onclick = () => {
    const id = ++searchId;
    if (deadline) return finishLocation();
    const active = () => id === searchId && dialog.open;
    const unavailable = (code, message) => {
      if (!active()) return;
      searchId++;
      const embedded = window.self !== window.top && /^https?:$/.test(location.protocol);
      if (embedded && code === 1) {
        finishLocation('This view blocks location. Open the tracker in a browser and try again, or choose a city.');
        openTracker.href = location.origin + location.pathname + location.hash;
        openTracker.hidden = false;
      } else if (location.protocol === 'file:' && code === 1) {
        finishLocation('Location is blocked for this file. Try a city, pick a spot on Earth or open the hosted tracker.');
      } else {
        finishLocation(message || (code === 1 ? 'Allow location in your browser and device settings, or choose a city.' :
          code === 3 ? 'Location timed out. Keep the browser open and retry, or choose a city.' :
            'No position available. Turn on Location Services or choose a city.'));
      }
      feedback.scrollIntoView({ block: 'nearest' });
    };
    finishLocation('Finding your location… Allow access if your browser asks.');
    const policy = document.permissionsPolicy || document.featurePolicy;
    if (!window.isSecureContext) return unavailable(1, 'Location needs HTTPS. Open the secure site or choose a city.');
    if (policy?.allowsFeature?.('geolocation') === false) {
      return unavailable(1, 'This site blocks location. Choose a city or use Pick on Earth.');
    }
    if (!navigator.geolocation?.getCurrentPosition) {
      return unavailable(1, 'This browser does not support location. Try a city or coordinates.');
    }
    locate.setAttribute('aria-busy', 'true');
    locate.querySelector('span').textContent = 'Cancel';
    feedback.scrollIntoView({ block: 'nearest' });
    // Native timeouts may exclude the time spent waiting for permission.
    deadline = setTimeout(() => unavailable(3), 20000);
    try {
      navigator.geolocation.getCurrentPosition(({ coords }) => {
        if (!active()) return;
        const position = { lat: coords.latitude, lon: coords.longitude };
        if (!validLocation(position)) return unavailable(2);
        finishLocation();
        apply({ ...position, name: nearbyName(position) || 'My location' }, true);
      }, error => unavailable(error?.code), { maximumAge: 60000, timeout: 10000 });
    } catch {
      unavailable(1);
    }
  };
  $('#pick-location').onclick = () => {
    dialog.close();
    pick();
  };

  return point => {
    prepare(point, true);
    title.value = nearbyName(point);
    dialog.showModal();
    title.focus();
    title.select();
  };
};

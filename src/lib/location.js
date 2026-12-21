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
  const saved = load(SAVED_KEY);
  const favorites = Array.isArray(saved) ? saved.filter(validLocation).map(clean) : [];
  const duplicate = point => distanceSquared(current, point) < 0.0001 ** 2;
  const endpoint = window.VASEY_CONFIG?.geocoder;
  const queries = new Map();
  let searchId = 0, lastQuery = 0, suggestions = [];

  const apply = place => {
    if (!validLocation(place)) {
      feedback.textContent = 'Choose a latitude from −90 to 90 and longitude from −180 to 180.';
      return;
    }
    current = clean(place);
    dialog.close();
    onSelect(current);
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
    feedback.textContent = '';
    display([]);
    showSaved();
    if (!local.length) loadPlaces().then(() => {
      if (id === searchId && dialog.open && search.value) suggest();
    });
  };

  for (const trigger of document.querySelectorAll('[data-open="location"]')) {
    trigger.addEventListener('click', () => prepare(current));
  }
  dialog.addEventListener('close', () => searchId++);
  search.oninput = () => {
    searchId++;
    feedback.textContent = '';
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
  $('#use-location').onclick = () => {
    if (!navigator.geolocation) {
      feedback.textContent = 'Location unavailable. Try a city or coordinates.';
      return;
    }
    const id = ++searchId;
    feedback.textContent = 'Finding your location…';
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (id !== searchId) return;
        const position = { lat: coords.latitude, lon: coords.longitude };
        apply({ ...position, name: nearbyName(position) || 'My location' });
      },
      () => {
        if (id === searchId) feedback.textContent = 'Could not access your location. Try a city or coordinates.';
      },
      { timeout: 10000 }
    );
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

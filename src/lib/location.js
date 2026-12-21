import cities from '../assets/cities.json';

const $ = selector => document.querySelector(selector);

export const validLocation = place => Number.isFinite(place?.lat) && Math.abs(place.lat) <= 90 &&
  Number.isFinite(place?.lon) && Math.abs(place.lon) <= 180;

export const nearbyName = ({ lat, lon }) => {
  let nearest = 0.2 ** 2;
  let result = '';
  for (const [city, country, latitude, longitude] of cities) {
    const distance = (lat - latitude) ** 2 + ((lon - longitude) * Math.cos(lat * Math.PI / 180)) ** 2;
    if (distance < nearest) {
      nearest = distance;
      result = 'Near ' + city + ', ' + country;
    }
  }
  return result;
};

const normalize = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export const setupLocation = (current, onSelect) => {
  const dialog = $('#location');
  const feedback = $('#location-feedback');
  const search = $('#location-search');
  const results = $('#results');
  const lat = $('#location-lat');
  const lon = $('#location-lon');
  let searchId = 0;
  let lastQuery = 0;

  const apply = place => {
    if (!validLocation(place)) {
      feedback.textContent = 'Choose a latitude from −90 to 90 and longitude from −180 to 180.';
      return;
    }
    current = place;
    dialog.close();
    onSelect(place);
  };

  const display = places => {
    results.replaceChildren();
    for (const place of places) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = place.name;
      button.addEventListener('click', () => apply(place));
      results.append(button);
    }
  };

  for (const trigger of document.querySelectorAll('[data-open="location"]')) {
    trigger.addEventListener('click', () => {
      lat.value = current.lat.toFixed(4);
      lon.value = current.lon.toFixed(4);
      feedback.textContent = '';
      search.value = '';
      display([]);
    });
  }
  dialog.addEventListener('close', () => searchId++);
  search.addEventListener('input', () => {
    searchId++;
    const q = normalize(search.value.trim());
    feedback.textContent = '';
    display(q.length < 2 ? [] : cities
      .filter(([city]) => normalize(city).startsWith(q))
      .sort((a, b) => Number(normalize(b[0]) === q) - Number(normalize(a[0]) === q))
      .slice(0, 5)
      .map(([city, country, lat, lon]) => ({ name: city + ', ' + country, lat, lon })));
  });

  $('#search-form').onsubmit = async event => {
    event.preventDefault();
    const q = search.value.trim();
    if (!q) return;
    if (Date.now() - lastQuery < 1000) {
      feedback.textContent = 'Wait a second before searching again.';
      return;
    }
    // Only explicit submissions contact Nominatim. Suggestions are local.
    const id = ++searchId;
    lastQuery = Date.now();
    const params = new URLSearchParams({ q, format: 'json', limit: 5 });
    if (window.VASEY_CONFIG?.nominatimEmail) params.set('email', window.VASEY_CONFIG.nominatimEmail);
    feedback.textContent = 'Searching…';
    try {
      const response = await fetch('https://nominatim.openstreetmap.org/search?' + params, {
        signal: AbortSignal.timeout(6500)
      });
      if (!response.ok) throw new Error('Search unavailable');
      const matches = await response.json();
      if (id !== searchId) return;
      if (matches.length) {
        display(matches.map(item => ({ name: item.display_name, lat: +item.lat, lon: +item.lon })));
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
    apply({ lat: lat.valueAsNumber, lon: lon.valueAsNumber, name: 'Custom coordinates' });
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
};

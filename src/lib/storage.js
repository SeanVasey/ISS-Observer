export const load = key => {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};

export const save = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

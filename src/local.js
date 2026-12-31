// This browser's own storage. Reading or writing never throws, since a page inside another can be refused it.
export const local = {
  get(k, d) { try { const v = localStorage.getItem('swn-play/' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('swn-play/' + k, JSON.stringify(v)); return true; } catch { return false; } },
};

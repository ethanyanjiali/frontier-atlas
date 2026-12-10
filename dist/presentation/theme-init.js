// Runs before paint; no data access. Native windows default to Electron's OS appearance.
try { const mode=localStorage.getItem('atlas.appearance'); if(['light','dark'].includes(mode))document.documentElement.dataset.appearance=mode; } catch {}

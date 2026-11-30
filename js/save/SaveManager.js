const STORAGE_KEY = 'farm-automation-3d-save-v1';

export class SaveManager {
  save(payload) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 1,
        savedAt: new Date().toISOString(),
        payload
      }));
      return true;
    } catch (error) {
      console.warn('Save failed', error);
      return false;
    }
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && parsed.version === 1 ? parsed.payload : null;
    } catch (error) {
      console.warn('Save could not be read', error);
      return null;
    }
  }

  clear() {
    localStorage.removeItem(STORAGE_KEY);
  }
}

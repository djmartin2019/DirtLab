// Saved worlds in the browser's own database, IndexedDB. A world is about 5 MB, too big for localStorage.
const NAME = 'dirt-lab', WORLDS = 'worlds';

const done = request => new Promise((yes, no) => { request.onsuccess = () => yes(request.result); request.onerror = () => no(request.error); });

export class BrowserStore {
  open() {
    return this.db ??= new Promise((yes, no) => {
      const request = indexedDB.open(NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(WORLDS);
      request.onsuccess = () => yes(request.result); request.onerror = () => no(request.error);
    });
  }
  async worlds(mode) { return (await this.open()).transaction(WORLDS, mode).objectStore(WORLDS); }
  async read(id) { return done((await this.worlds('readonly')).get(id)); }
  async write(id, record) { await done((await this.worlds('readwrite')).put(record, id)); }
  async remove(id) { await done((await this.worlds('readwrite')).delete(id)); }
}

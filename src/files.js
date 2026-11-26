const database = () =>
  new Promise((resolve, reject) => {
    const r = indexedDB.open("vtb-smart-deal-files", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
export async function storeFile(file) {
  return (await storeFiles([file]))[0];
}

async function writeFiles(write) {
  const db = await database();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
      write(tx.objectStore("files"));
    });
  } finally {
    db.close();
  }
}

export async function storeFiles(files) {
  if (!files.length) return [];
  const entries = files.map(file => ({ id: crypto.randomUUID(), name: file.name, size: file.size, type: file.type }));
  await writeFiles(store => files.forEach((file, index) => store.put(file, entries[index].id)));
  return entries;
}

export async function removeFiles(ids) {
  if (ids.length) await writeFiles(store => ids.forEach(id => store.delete(id)));
}
export async function readFile(id) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const r = db.transaction("files").objectStore("files").get(id);
    r.onsuccess = () => {
      db.close();
      resolve(r.result);
    };
    r.onerror = () => {
      db.close();
      reject(r.error);
    };
  });
}
export async function downloadFile(file) {
  if (!file.id) return;
  const blob = await readFile(file.id);
  if (!blob) return;
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

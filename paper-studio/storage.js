let db;
const doRequest = request => new Promise((resolve,reject)=>{
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
export async function openDB() {
  const req = indexedDB.open('soyeon-paper-studio-v1',1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('projects',{keyPath:'id'});
    req.result.createObjectStore('assets',{keyPath:['projectId','paperId']});
  };
  db = await doRequest(req);
  db.onversionchange = () => db.close();
}
export const listProjects = () => doRequest(db.transaction('projects').objectStore('projects').getAll());
export const getProject = id => doRequest(db.transaction('projects').objectStore('projects').get(id));
export const getAssets = id => doRequest(db.transaction('assets').objectStore('assets').getAll(IDBKeyRange.bound([id],[id,[]])));
export function commit(snapshot, expectedRev, assets = []) {
  return new Promise((resolve,reject)=>{
    let failure;
    const tx = db.transaction(assets.length ? ['projects','assets'] : ['projects'],'readwrite');
    const store = tx.objectStore('projects');
    const req = store.get(snapshot.id);
    req.onsuccess = () => {
      if ((req.result?.rev ?? 0) !== expectedRev || (!expectedRev && req.result)) {
        failure = Error('다른 탭에서 프로젝트가 변경되었습니다. 현재 내용을 백업한 뒤 프로젝트를 다시 여세요.');
        failure.name = 'ConflictError';
        tx.abort(); return;
      }
      store.put({...snapshot,rev:expectedRev + 1});
      for (const a of assets) tx.objectStore('assets').add(a);
    };
    tx.oncomplete = () => resolve(expectedRev + 1);
    tx.onabort = () => reject(failure || tx.error || Error('저장 중단'));
    tx.onerror = () => {};
  });
}

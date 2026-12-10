export function studyArtifact(url){try{const u=new URL(url);return u.pathname==='/study.html'?u.searchParams.get('artifact'):null;}catch{return null;}}
export function focusStudyWindow({windows,sessions,pending,url,runtime}){
 const artifact=studyArtifact(url);if(!artifact||!runtime)return false;
 for(const window of windows){if(window.isDestroyed()||sessions.get(window)?.key!==runtime.key)continue;
  if(studyArtifact(pending.get(window)||window.webContents.getURL())!==artifact)continue;
  if(window.isMinimized())window.restore();window.show();window.focus();return true;
 }return false;
}

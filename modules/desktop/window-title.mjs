/** Native titles retain the surface even when graph metadata is refreshed. */
export function windowTitle({url='',graph='',pageTitle='',debug=false}={}) {
 let path='';try{path=new URL(url).pathname;}catch{}
 const surface=path==='/projects.html'||pageTitle==='Atlas Projects'?'Projects':path==='/planning.html'||pageTitle==='Atlas Planning'?'Planning':path==='/study.html'?'Study':path==='/dashboard.html'||pageTitle==='Atlas Dashboard'?'Dashboard':path.endsWith('/desktop-settings.html')?'Settings':'Main';
 const subject=surface==='Study'?pageTitle.replace(/\s*—\s*Study$/,'').trim():'';
 return ['Atlas',surface,subject&&subject!=='Atlas Study'?subject:'',graph,debug?'Debug · temporary library · models disabled':''].filter(Boolean).join(' — ');
}

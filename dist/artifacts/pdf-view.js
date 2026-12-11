function closePreview(){if(document.fullscreenElement){void document.exitFullscreen();return;}window.close();setTimeout(()=>location.assign(document.querySelector('#back').href),100);}
document.querySelector('#close').onclick=closePreview;
const escape=e=>{if(e.key==='Escape'){e.preventDefault();closePreview();}};
document.addEventListener('keydown',escape);
// Error documents are same-origin; PDF plugin frames may not forward keys, so
// the persistent toolbar remains the reliable exit regardless of frame focus.
document.querySelector('iframe').addEventListener('load',e=>{try{e.target.contentWindow.addEventListener('keydown',escape);}catch{}});

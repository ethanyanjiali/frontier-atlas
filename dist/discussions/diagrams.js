let renderer;
export async function renderDiagrams(root){
  const figures=[...root.querySelectorAll('[data-diagram]')];if(!figures.length)return;
  try{
    renderer??=import('./vendor/diagrams.js');const {renderDiagram}=await renderer;
    for(const figure of figures){if(!figure.isConnected)continue;
      try{const svg=await renderDiagram('atlas-diagram-'+crypto.randomUUID(),figure.dataset.diagram);if(figure.isConnected)figure.innerHTML=svg;}
      catch{if(figure.isConnected)figure.querySelector('figcaption').textContent='Diagram could not render; source shown above.';}
    }
  }catch{for(const f of figures)if(f.isConnected)f.querySelector('figcaption').textContent='Diagram renderer unavailable; source shown above.';}
}

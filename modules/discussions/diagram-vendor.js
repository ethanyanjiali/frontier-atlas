import mermaid from 'mermaid';
import DOMPurify from 'dompurify';
mermaid.initialize({startOnLoad:false,securityLevel:'strict',suppressErrorRendering:true,theme:'neutral',layout:'dagre',htmlLabels:false,flowchart:{htmlLabels:false},maxTextSize:20000,maxEdges:200});
export async function renderDiagram(id,source){
  if(/%%\s*\{|^\s*---|@import|\burl\s*\(/im.test(source))throw Error('Diagram configuration and external resources are not supported.');
  const {svg}=await mermaid.render(id,source);
  return DOMPurify.sanitize(svg,{USE_PROFILES:{svg:true,svgFilters:true},FORBID_TAGS:['foreignObject','script','iframe','a','image'],FORBID_ATTR:['onload','onclick','onerror']});
}

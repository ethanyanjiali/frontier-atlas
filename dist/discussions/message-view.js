import {htmlFigure} from '../html-visual.js';
export const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
import {renderMarkdown} from './vendor/markdown.js';
export const messageHtml=value=>renderMarkdown(value);
export function toolLabel(raw){
  try{const call=JSON.parse(raw);if(call.result?.error)return 'Action could not complete: '+call.result.error;
    if(call.tool==='codebase')return call.result?.status==='running'?'Asking Codeviz…':call.result?.status==='pending'?'Codeviz is still working · follow up to check':(call.arguments?.action==='ask'||call.arguments?.action==='status')?'Codeviz answered'+(call.result?.revision?' · '+String(call.result.revision).slice(0,10):''):'Read Codeviz context';
    if(call.tool==='notes')return ({list:'Listed journal entries',read:'Read a journal entry',create:'Created a journal entry',update:'Updated a journal entry'})[call.arguments?.action]||'Used journal entries';
    if(call.tool==='artifact_capture')return call.arguments?.action==='collect'?'Collected linked pages and rebuilt reading PDF':'Inspected linked pages';
    if(call.tool==='artifact_supplement')return 'Saved supplemental text';
    if(call.tool==='understanding')return call.arguments?.action==='propose'?'Proposed Understanding changes — awaiting approval':'Read Understanding';
    if(call.tool==='web_search'&&call.result?.status==='running'&&!call.arguments?.query)return 'Browsing the web…';
    if(call.tool==='web_search')return (call.result?.status==='running'?'Searching the web':'Searched the web')+(call.arguments?.query?': '+call.arguments.query:'');
    if(call.tool==='internal_search')return (call.result?.status==='running'?'Searching internal sources':'Searched internal sources')+(call.arguments?.query?': '+call.arguments.query:'');
    if(call.tool==='internal_read')return (call.result?.status==='running'?'Reading internal source':'Read internal source');
    if(['web_read','open_page'].includes(call.tool))return (call.result?.status==='running'?'Reading web page':'Read web page')+(call.arguments?.url?': '+call.arguments.url:'');
    return ({artifact_update:'Updated artifact details and topic links',search:'Searched the workspace',read:'Read a source',context:'Updated conversation sources',question:'Updated node questions',thread:'Updated discussions',note:'Saved an artifact note'})[call.tool]||'Completed an action';
  }catch{return 'Completed an action';}
}

export function toolActivityHtml(raw){
 let call;try{call=JSON.parse(raw);}catch{return escape(toolLabel(raw));}
 if(call.tool==='understanding'&&call.result?.proposalId&&call.result?.nodeId)return `<button class="chat-source-badge" data-review-understanding="${escape(call.result.nodeId)}">Review changes · ${escape(call.result.title||'Understanding')}</button>`;
 const sources=[...(Array.isArray(call.result?.sources)?call.result.sources:[]),...(call.arguments?.url?[{title:'Open source',url:call.arguments.url}]:[])],seen=new Set();
 const links=sources.flatMap(s=>{try{const u=new URL(s.url);if(!['http:','https:'].includes(u.protocol)||u.username||u.password||seen.has(u.href))return [];seen.add(u.href);return [`<a class="chat-source-badge" href="${escape(u.href)}" target="_blank" rel="noopener noreferrer">${escape(s.title||u.hostname)}</a>`];}catch{return [];}}).slice(0,12);
 return links.length?'<details class="discussion-web-sources"><summary>'+escape(toolLabel(raw))+' · '+links.length+' sources</summary><div>'+links.join(' ')+'</div></details>':escape(toolLabel(raw));
}

// All providers persist the same source shape; presentation never branches by provider.
export function sourceBadgesHtml(sources=[]){
 const seen=new Set();return (Array.isArray(sources)?sources:[]).flatMap(s=>{try{const u=new URL(s.url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||seen.has(u.href))return [];seen.add(u.href);
 const title=String(s.title||u.hostname).replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim()||u.hostname;
 return [`<a class="chat-source-badge" href="${escape(u.href)}" title="${escape(title)}" target="_blank" rel="noopener noreferrer">${escape(title.length>120?title.slice(0,117)+'…':title)} ↗</a>`];}catch{return [];}}).join(' ');
}
export function storedMessageHtml(message){const links=sourceBadgesHtml(message.sources);return (message.mentions||[]).map(r=>`<span class="discussion-chip">${r.type==='codebase'?'Codeviz · ':'@'}${escape(r.title)}</span>`).join('')+messageHtml(message.text)+(message.figure?htmlFigure({...message.figure,autoHeight:true}):'')+(links?'<div class="discussion-sources">'+links+'</div>':'');}

export function studyQuoteHtml(thread){const quote=thread.study?.quote;return typeof quote==='string'&&quote.trim()?`<aside class="discussion-study-quote" aria-label="Highlighted source passage"><small>Highlighted passage</small><blockquote>${escape(quote)}</blockquote></aside>`:'';}

import {browserSource} from './source-pages.js';
import {downloadMedia} from './media-download.js';
import {saveMode,saveCustom} from './modes.js';
const active=new Set();
async function menus(){await chrome.contextMenus.removeAll();for(const [id,title] of [['auto','Save automatically'],['print','Print to PDF'],['screenshot','Save visible screenshot'],['scroll-screenshot','Save scrolling screenshot'],['media','Download video / audio…'],['custom','Custom capture…'],['updates','Check for updates…']])chrome.contextMenus.create({id,title,contexts:['action']});chrome.contextMenus.create({id:'selection',title:'Save selected text to Atlas',contexts:['selection']});chrome.contextMenus.create({id:'defaults',title:'Default for this website',contexts:['action']});for(const [mode,title] of [['auto','Automatic'],['print','Print to PDF'],['screenshot','Visible screenshot']])chrome.contextMenus.create({id:'default-'+mode,parentId:'defaults',title,contexts:['action']});}
chrome.runtime.onInstalled.addListener(menus);chrome.runtime.onStartup.addListener(menus);
async function run(tab,mode,selection){if(mode==='updates'){await chrome.tabs.create({url:chrome.runtime.getURL('updates.html')});return;}if(!tab?.id||active.has(tab.id))return;active.add(tab.id);const badge=text=>chrome.action.setBadgeText({tabId:tab.id,text}).catch(()=>{});try{
 // Request access on the user's capture gesture, before native messaging.
 if(['auto','print'].includes(mode)&&tab.url&&browserSource(tab.url)==='claude-artifact'){
  const allowed=await chrome.permissions.request({origins:['https://*.frame.claudeusercontent.com/*']});
  if(!allowed)throw Error('Allow access to Claude artifact frames to save the report, or use Save visible screenshot.');
 }
 await badge('…');await chrome.action.setTitle({tabId:tab.id,title:'Saving to Atlas… Large documents may take a while. Keep the source tab open.'}).catch(()=>{});
 if(tab.url?.startsWith('file:')&&!['auto','print'].includes(mode))throw Error('Use Save automatically or Print to PDF for local HTML reports.');
 if(mode==='media'){await downloadMedia(chrome,tab);await badge('↓');await chrome.action.setTitle({tabId:tab.id,title:'Media download started. Check Chrome Downloads for completion.'});return;}
 if(mode==='custom'){const id=crypto.randomUUID();await chrome.storage.session.set({[id]:{url:tab.url,title:tab.title||'',text:selection||''}});await chrome.tabs.create({url:chrome.runtime.getURL('custom.html')+'#'+id});await badge('');return;}
 if(mode==='selection')await saveCustom(chrome,{url:tab.url,title:tab.title||'',text:selection,mode:'selection',files:[]});else await saveMode(chrome,tab,mode);
 await badge('✓');await chrome.action.setTitle({tabId:tab.id,title:'Saved to Atlas. Choose topics in the opened artifact.'});
 }catch(error){
  if(error.message==='Capture canceled.'){
   await badge('');await chrome.action.setTitle({tabId:tab.id,title:'Save to Atlas'}).catch(()=>{});return;
  }
  if(error.code==='ALREADY_SAVED'){await badge('!');await chrome.action.setTitle({tabId:tab.id,title:'Already saved in Atlas.'}).catch(()=>{});return;}await badge('!');await chrome.action.setTitle({tabId:tab.id,title:'Save failed: '+error.message}).catch(()=>{});await chrome.tabs.create({url:chrome.runtime.getURL('error.html')+'#'+new URLSearchParams({message:error.message})}).catch(()=>{});}finally{active.delete(tab.id);}}
chrome.action.onClicked.addListener(async tab=>{let mode='auto';try{const defaults=(await chrome.storage.local.get('siteModes')).siteModes||{};mode=defaults[new URL(tab.url).hostname]||'auto';}catch{}await run(tab,mode);});
chrome.contextMenus.onClicked.addListener(async(info,tab)=>{if(info.menuItemId.startsWith('default-')){try{const host=new URL(tab.url).hostname,siteModes=(await chrome.storage.local.get('siteModes')).siteModes||{};if(!host)return;siteModes[host]=info.menuItemId.slice(8);await chrome.storage.local.set({siteModes});await chrome.action.setTitle({tabId:tab.id,title:'Save to Atlas · '+siteModes[host]+' for '+host});}catch{}return;}await run(tab,info.menuItemId,info.selectionText);});

async function reloadWhenIdle(){if(active.size)return {error:'Wait for the current capture to finish.'};const tabs=await chrome.tabs.query({url:chrome.runtime.getURL('custom.html')+'*'});if(tabs.length)return {error:'Save or close Custom capture tabs before reloading.'};setTimeout(()=>chrome.runtime.reload(),100);return {ok:true};}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{if(sender.id===chrome.runtime.id&&message.type==='atlas:reload-extension'){reloadWhenIdle().then(reply);return true;}});
chrome.runtime.onUpdateAvailable.addListener(()=>{reloadWhenIdle().catch(()=>{});});

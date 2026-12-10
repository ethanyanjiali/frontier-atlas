// Browser-session export; Google enforces the current account's download rights.
export function googlePdfUrl(source){
 const u=new URL(source);if(u.protocol!=='https:'||u.hostname!=='docs.google.com')return null;
 const m=u.pathname.match(/^\/(document|presentation|spreadsheets)\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/|$)/);if(!m||m[2]==='e')return null;
 const [,kind,id]=m,base=`https://docs.google.com/${kind}/d/${id}/export`;
 const out=new URL(kind==='presentation'?base+'/pdf':base);
 if(kind!=='presentation')out.searchParams.set('format','pdf');
 if(kind==='spreadsheets'){out.searchParams.set('fitw','true');out.searchParams.set('portrait','false');out.searchParams.set('sheetnames','true');}
 const account=u.pathname.match(/\/u\/(\d+)\//)?.[1];if(account)out.searchParams.set('authuser',account);
 for(const key of ['authuser','resourcekey'])if(u.searchParams.has(key))out.searchParams.set(key,u.searchParams.get(key));
 return out.href;
}
export async function googlePdf(chrome,tab,url,limit,download){
 let result;try{result=await chrome.scripting.executeScript({target:{tabId:tab.id},func:download,args:[url,limit]});}catch{throw Object.assign(Error('Google PDF export is unavailable in this browser session. Use scrolling screenshot for the rendered document, or Custom capture for selected content.'),{code:'GOOGLE_EXPORT_UNAVAILABLE'});}
 if(!result[0]?.result?.data)throw Object.assign(Error('Google PDF export failed. File → Download → PDF may be restricted, or the network may block the export endpoint. Use scrolling screenshot or Custom capture.'),{code:'GOOGLE_EXPORT_UNAVAILABLE'});
 return result[0].result;
}

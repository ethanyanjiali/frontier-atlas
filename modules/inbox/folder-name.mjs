// Stable identifier suffix disambiguates names; configured paths remain pinned.
export function inboxFolderName(name,id){
 const slug=String(name||'Graph').normalize('NFKD').replace(/[^a-zA-Z0-9 -]/g,'').trim().replace(/ +/g,'-').slice(0,60)||'Graph';
 return slug+'--'+id.slice(0,8);
}

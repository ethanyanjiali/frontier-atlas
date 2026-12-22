// Authenticated sources are captured in Chrome, never fetched by a public proxy.
export function browserSource(url){
 const u=new URL(url),host=u.hostname.toLowerCase();
 if(u.protocol!=='https:')return null;
 if(host==='openai.com'&&/^\/index\/voyager\/?$/.test(u.pathname))return 'voyager';
 if(host==='claude.ai'&&!u.port&&!u.username&&!u.password&&/^\/artifact\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname))return 'claude-artifact';
 if(host.endsWith('.chatgpt.site'))return 'chatgpt-site';
 if(host==='slack.com'||host.endsWith('.slack.com'))return 'slack';
 if(host==='chat.google.com'||host==='mail.google.com'&&u.pathname.startsWith('/chat'))return 'google-chat';
 if(host==='mail.google.com')return 'gmail';
 if(host==='github.com'&&/^\/[^/]+\/[^/]+(?:\/|$)/.test(u.pathname))return /\/pull\/\d+/.test(u.pathname)?'github-pr':/\/commit\/[\da-f]+/i.test(u.pathname)?'github-commit':'github-repository';
 return null;
}

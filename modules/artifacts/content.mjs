import {articleContent} from './article.mjs';
import {decodeEntities} from '../../lib/text-entities.mjs';
import {youtubeTranscript} from './youtube-chapters.mjs';
export {decodeEntities} from '../../lib/text-entities.mjs';
export function htmlText(html){return decodeEntities(html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<(?:br\b[^>]*|\/(?:p|div|h[1-6]|li|section|article))>/gi,'\n').replace(/<[^>]+>/g,' ')).replace(/[ \t]+/g,' ').trim();}
// X Article exports put tables in ordered code entities and leave a single
// space on its own line in plain_text. Never guess between ambiguous slots.
function articleLayout(article,body,start){
 const slots=[...body.matchAll(/^ (?=\r?$)/gm)];
 const code=article.entities?.code;
 const tables=[];
 if(Array.isArray(code)&&slots.length===code.length){
  code.forEach((entry,i)=>{
   const value=entry?.content;
   if(typeof value==='string'&&/^[^\n]*\|[^\n]*\n[ |:-]+\r?$/m.test(value))
    tables.push({at:start+slots[i].index,text:value.trim()});
  });
 }
 const bold=[],tags=article.richtext?.richtext_tags;
 if(Array.isArray(tags)){
  const offset=article.plain_text.length-article.plain_text.trimStart().length;
  for(const tag of tags){
   const a=tag?.from_index,b=tag?.to_index;
   if(Array.isArray(tag?.richtext_types)&&tag.richtext_types.includes('Bold')&&Number.isInteger(a)&&Number.isInteger(b)&&a>=offset&&a<b&&b<=offset+body.length)
    bold.push({start:start+a-offset,end:start+b-offset});
  }
 }
 return {start,end:start+body.length,tables,bold};
}
export function sourceContent(raw,mimeType,plan){
  if(mimeType==='text/html'){
    return articleContent(raw,{plan});
  }
  if(mimeType==='application/json'){
    try{
      const value=JSON.parse(raw);
      if(value.schema==='atlas.x.v1'){
        const post=value.data,author=value.includes?.users?.find(u=>u.id===post.author_id);
        const comments=Array.isArray(value.comments)&&value.comments.length?[value.commentOrder==='oldest-first'?'Earliest available direct replies (oldest first, separate from the original post)':'Recent direct replies (separate from the original post)',...value.comments.map(c=>[c.username?'@'+c.username:'Reply',c.created_at,'https://x.com/i/web/status/'+c.id,c.text].filter(Boolean).join('\n'))]:[];
        if(Array.isArray(value.thread)&&value.thread.length){
          const rows=[post,...value.thread].map(p=>[p.created_at,'https://x.com/i/web/status/'+p.id,p.article?.plain_text||p.note_tweet?.text||p.text].filter(Boolean).join('\n'));
          return {title:(post.note_tweet?.text||post.text).split('\n')[0].slice(0,120),text:[author?'@'+author.username:'',...rows,...comments].filter(Boolean).join('\n\n'),basis:'thread',partial:false};
        }
        const teaser=post.note_tweet?.text||post.text||'',article=post.article;
        const body=typeof article?.plain_text==='string'?article.plain_text.trim():'';
        const articleLink=post.entities?.urls?.some(link=>{try{const u=new URL(link.expanded_url);return ['x.com','twitter.com'].includes(u.hostname)&&/^\/i\/article\/\d+/.test(u.pathname);}catch{return false;}});
        const hasArticle=!!article||!!articleLink;
        const prefix=[author?`${author.name} (@${author.username})`:'',post.created_at,article?.title].filter(Boolean).join('\n\n');
        return {title:(article?.title||teaser.split('\n')[0]).slice(0,120),
          text:[prefix,body||teaser,...comments].filter(Boolean).join('\n\n'),
          ...(body?{xArticle:articleLayout(article,body,prefix?prefix.length+2:0)}:{}),
          basis:hasArticle?(body?'article':'article-preview'):'post',partial:hasArticle&&!body};
      }
      if(value.schema==='atlas.youtube.v1'){
        const transcript=youtubeTranscript(value);
        return {...transcript,title:value.metadata?.title||'',text:transcript.text||value.metadata?.description||'',basis:transcript.text?'transcript':'metadata-only',...(transcript.text?{textFormat:'youtube-captions-v2'}:{}),partial:!!value.transcript?.partial};
      }
    }catch{}
    try{const value=JSON.parse(raw);if(value.html&&typeof value.html==='string'&&value.provider_name){const text=htmlText(value.html);return {title:text.split('\n')[0].slice(0,120),text:`${value.author_name||''}\n${text}`,basis:value.provider_name==='X'||value.provider_name==='Twitter'?'embed-preview':'text',partial:value.provider_name==='X'||value.provider_name==='Twitter'};}}catch{}
  }
  if(mimeType==='application/pdf'){
    const title=raw.match(/\/Title\s*\(((?:\\.|[^\\)])*)\)/)?.[1]?.replace(/\\([()\\])/g,'$1')||'';
    return {title,text:''};
  }
  return {title:'',text:/^(text\/|application\/(json|xml|javascript))/.test(mimeType)?raw:''};
}

// Allowlisted SVG paths only: model output can select a key, never supply markup.
export const ICONS={
 chip:'M7 7h10v10H7ZM9 1v4m6-4v4M9 19v4m6-4v4M1 9h4m-4 6h4m14-6h4m-4 6h4',
 cube:'m12 2 9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5M12 12v10',
 chart:'M3 3v18h18M7 16l4-5 4 2 6-8',
 people:'M8 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6M2 21v-5a6 6 0 0 1 12 0v5M17 4a3 3 0 0 1 0 6m0 3a5 5 0 0 1 5 5v3',
 government:'m2 8 10-6 10 6H2ZM3 21h18M5 10v8m7-8v8m7-8v8',
 economy:'M3 7c0-5 18-5 18 0s-18 5-18 0Zm0 0v5c0 5 18 5 18 0V7M3 12v5c0 5 18 5 18 0v-5',
 briefcase:'M3 7h18v14H3ZM8 7V3h8v4M3 12h18M10 11v3h4v-3',
 compass:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m5 5-3 7-7 3 3-7Z',
 book:'M2 4h7l3 2 3-2h7v15h-7l-3 2-3-2H2ZM12 6v15',
 globe:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M2 12h20M12 2c-6 5-6 15 0 20m0-20c6 5 6 15 0 20',
 science:'M8 2h8m-6 0v7L3 20h18L14 9V2M7 15h10',
 heart:'M12 21 3 12C-3 5 7-2 12 6c5-8 15-1 9 6Z'
};
export function defaultIcon(title){const s=title.toLowerCase();return /technolog|^ai$|comput/.test(s)?'chip':/product/.test(s)?'cube':/invest|financ/.test(s)?'chart':/people|person/.test(s)?'people':/politic|govern/.test(s)?'government':/econom/.test(s)?'economy':/business/.test(s)?'briefcase':/career/.test(s)?'compass':/educat|learn/.test(s)?'book':/science|research/.test(s)?'science':/health/.test(s)?'heart':'globe';}
export function branchIcon(node,layout){let n=node;while(n.parent&&layout.index.get(n.parent)?.parent)n=layout.index.get(n.parent);return Object.hasOwn(ICONS,n.icon)?n.icon:defaultIcon(n.title);}
export function cityTitleLines(title,width){const max=Math.max(6,Math.floor(width/8.4)),lines=[];for(const word of title.split(/\s+/)){if(lines.length&&(lines.at(-1)+' '+word).length<=max)lines[lines.length-1]+=' '+word;else for(let i=0;i<word.length;i+=max)lines.push(word.slice(i,i+max));}const result=lines.slice(0,2);if(lines.length>2)result[1]=result[1].slice(0,max-1)+'…';return result;}

export const dashboardIcons=Object.freeze({
 bookmark:'M6 3h12v18l-6-4-6 4Z',
 chart:'M4 3v17h17M7 14l4-5 4 3 5-7',
 briefcase:'M3 7h18v14H3ZM8 7V3h8v4M3 12h18M10 12v3h4v-3',
 book:'M12 5C8 3 5 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3-1-7-1-10 1v16',
 code:'m8 6-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
 globe:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z',
 heart:'M12 21 3 12C-2 4 7 0 12 7c5-7 14-3 9 5Z',
 calendar:'M4 5h16v16H4ZM8 2v6m8-6v6M4 10h16',
 compass:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM16 8l-3 5-5 3 3-5Z',
 flask:'M9 3h6m-5 0v7L4 20h16l-6-10V3M7 15h10',
 home:'m2 11 10-8 10 8M5 9v12h14V9M10 21v-7h4v7',
 target:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 10v4m-2-2h4'
});
export function dashboardIcon(key){return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${Object.hasOwn(dashboardIcons,key)?dashboardIcons[key]:dashboardIcons.bookmark}"/></svg>`;}

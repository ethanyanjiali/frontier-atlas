// Settings save restarts the graph session. Share one discovery request per page.
export const integrations=fetch('/api/integrations').then(r=>r.ok?r.json():{}).catch(()=>({}));

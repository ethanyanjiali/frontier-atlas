import test from 'node:test';import assert from 'node:assert/strict';
import {htmlFigure} from '../../dist/html-visual.js';
const figure={title:'Fixture',html:'<a href="https://example.com">Source</a>',height:300};
test('external navigation permission is opt-in to trusted auto-height dashboard frames',()=>{
 const ordinary=htmlFigure(figure),measured=htmlFigure({...figure,autoHeight:true}),dashboard=htmlFigure({...figure,autoHeight:true,externalLinks:true});
 assert.match(ordinary,/sandbox=""/);assert.doesNotMatch(measured,/allow-popups/);assert.match(dashboard,/sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"/);
 assert.doesNotMatch(dashboard,/allow-same-origin|allow-top-navigation/);assert.match(dashboard,/nonce-/);assert.match(dashboard,/connect-src/);
 assert.match(htmlFigure({...figure,externalLinks:true}),/sandbox=""/);
});

import test from 'node:test';import assert from 'node:assert/strict';import {svgPreview} from './svg-preview.mjs';
test('SVG preview keeps labels and geometry, excludes active and remote content',()=>{
 const raw='<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><title>Example</title><script>alert(2)</script><foreignObject><div>secret</div></foreignObject><image href="https://example.com/x"/><style>@import "https://example.com/style";</style><path d="M0 0L10 10" stroke="blue"/><text x="1" y="2" style="fill:red">Router</text><rect fill="url(https://example.com/x)"/></svg>';
 const result=svgPreview(raw);assert.equal(result.text,'Example\nRouter');assert.match(result.svg,/stroke="blue"/);assert.doesNotMatch(result.svg,/onload|script|foreignObject|image|style|example.com/);assert.match(raw,/onload/);
 assert.throws(()=>svgPreview('not an SVG'));
});

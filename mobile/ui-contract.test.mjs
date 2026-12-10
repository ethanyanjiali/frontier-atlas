import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=name=>readFile(new URL(`App/${name}.swift`,import.meta.url),'utf8');
// These guard the native composition constraints behind the reported regressions.
// They are not substitutes for device layout testing.
test('main navigation has one native tab bar and no custom bottom overlay',async()=>{
 const root=await source('AtlasReaderApp');
 assert.equal((root.match(/TabView\(selection:/g)||[]).length,1);
 assert.equal((root.match(/\.tabItem\s*\{/g)||[]).length,4);
 assert.doesNotMatch(root,/navigationPill|safeAreaInset\(edge:\s*\.bottom|\.toolbar\(\.hidden,\s*for:\s*\.tabBar/);
});
test('tree disclosure rotates inside fixed geometry instead of swapping glyph widths',async()=>{
 const topics=await source('TopicsView');
 assert.match(topics,/Image\(systemName: "chevron.right"\)\.rotationEffect\([\s\S]*?\.frame\(width: 20, height: 20\)/);
 assert.doesNotMatch(topics,/systemName:\s*expanded\s*\?/);
 assert.match(topics,/Image\(systemName: "arrow.right.circle"\)\.frame\(width: 44, height: 44\)/);
});
test('journals and Understanding share the native empty-state component',async()=>{
 const topics=await source('TopicsView');
 assert.match(topics,/ContentUnavailableView\("No journals yet", systemImage: "note.text"/);
 assert.match(topics,/ContentUnavailableView\("No Understanding yet", systemImage: "book"/);
 assert.doesNotMatch(topics,/Text\("No journals saved for this topic\."\)/);
});

test('Planning is a native read-only tab with graph-reset navigation and adaptive detail',async()=>{
 const root=await source('AtlasReaderApp'),planning=await source('PlanningView');
 assert.match(root,/PlanningView\(onSettings:/);assert.match(root,/\.id\(model.navigationIdentity\)/);
 assert.match(planning,/NavigationSplitView/);assert.match(planning,/NavigationStack/);
 assert.doesNotMatch(planning,/TextEditor|data-close|URLSession|httpMethod|generateText/);
 assert.match(planning,/loadToken == ticket/);assert.match(planning,/source.graphId == model.snapshot\?\.graph.id/);
});

test('Planning overview has one scrolling list and no duplicate refresh overlay or nested priority scroller',async()=>{
 const planning=await source('PlanningView'),overview=planning.split('private struct PlanningList: View {')[1].split('private struct PlanningRow: View {')[0];
 assert.equal((overview.match(/\bList \{/g)||[]).length,1);
 assert.doesNotMatch(overview,/ScrollView|TextField|ProgressView|frame\(maxHeight:/);
 assert.match(overview,/\.searchable\(text: \$search/);
 assert.doesNotMatch(planning,/\.overlay\(alignment: \.topTrailing\)/);
 assert.equal((planning.match(/\.refreshable/g)||[]).length,1);
});

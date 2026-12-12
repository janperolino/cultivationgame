const {chromium}=require('playwright');
(async()=>{
const b=await chromium.launch({channel:'chrome'});try{
const failures=[];
const p=await b.newPage({viewport:{width:1100,height:620}});
p.on('pageerror',e=>failures.push(e.message));

await p.route("https://**",r=>r.abort());
await p.goto(new URL('/docs/mockups/place-scale-study.html?mode=pano&place=city&d=0',process.argv[2]||'http://localhost:5180').href);
await p.waitForFunction(()=>window.studyReady,null,{timeout:16000});
const assert=require('node:assert/strict');
await p.evaluate(()=>study.pano({place:'tomb',d:0,focus:true,stand:3}));
for(let i=0;i<4;i++){
 console.log("site",i);if(i)await p.evaluate(i=>study.pano({place:'tomb',d:i,focus:true}),i);
 await p.locator('[data-find]').click({timeout:20000});
 assert(await p.locator('[data-find]').isDisabled());
 assert.equal(await p.locator('[data-d]').count(),i+2);
}
await p.evaluate(()=>study.pano({place:'tomb',d:4,focus:true,stand:3}));
assert.equal(await p.locator('[data-find]').count(),0);
await p.locator('[data-break]').click({timeout:20000});
await p.locator('[data-find]').waitFor({timeout:30000});
await p.locator('[data-find]').click();
console.log('unsealed',await p.locator('.atlasLog').innerText());

await p.locator('[data-seed="1"]').click();
await p.waitForTimeout(1250);
assert.equal(await p.locator('[data-d]').count(),1);
await p.locator('[data-seed="-1"]').click();
await p.waitForTimeout(1250);
assert.equal(await p.locator('[data-d]').count(),5);
await p.reload();await p.waitForFunction(()=>window.studyReady);
await p.evaluate(()=>study.pano({place:'tomb',d:4,focus:true}));
assert(await p.locator('[data-find]').isDisabled());
console.log('seed isolation and session reload passed');
for(const opt of await p.locator('#atlasPick option').allTextContents())console.log(opt);
const ids=await p.locator('#atlasPick option').evaluateAll(nodes=>nodes.map(o=>o.value));
assert.equal(ids.length,17);
for(const id of ids){
 await p.evaluate(place=>study.pano({place,d:0,stand:3}),id);
 await p.waitForTimeout(170);
 assert(await p.locator('[data-d]').count()>0);
}
await p.evaluate(()=>study.pano({place:'city',d:21,focus:true}));
await p.locator('[data-find]').click({timeout:20000});
assert.equal(await p.locator('[data-d="22"]').count(),1);
console.log("all presets and city reveal passed");
assert.deepEqual(failures,[]);
}finally{await b.close()}
})();

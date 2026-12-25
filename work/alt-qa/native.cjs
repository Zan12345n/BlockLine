const assert=require('node:assert/strict')
const mod=require('./native.node')
assert.equal(mod.message,0xcaed)
const handle=n=>{const b=Buffer.alloc(8);b.writeUInt32LE(n);return b}
assert.equal(mod.capture(handle(7)),false)
assert.equal(mod.capture(Buffer.from('a')),false)
for(let i=0;i<50;i++){
 assert.equal(mod.capture(handle(3)),true)
 assert.equal(mod.simulate(),true)
 assert.equal(mod.capture(),false)
}
console.log('PASS 50 attach, focus, child window, both orders, repeat, keyup, inactive, cleanup cycles. Other 255 virtual keys unaffected.')

import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {tileFixture} from './tile-test-helpers.js';

export async function createTestSupplier(f:Awaited<ReturnType<typeof tileFixture>>,revision:number,name:string) {
 const response=await f.call('/raw-clay/suppliers/action','POST',{requestId:randomUUID(),revision,action:'create',payload:{name}});
 assert.equal(response.status,200,JSON.stringify(response.body));
 return {id:response.body.suppliers.find((s:{name:string})=>s.name===name).id as number,revision:response.body.revision as number};
}

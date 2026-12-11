import type {Request,Response} from 'express';
import type {SessionRouteAccess} from '../app.js';
import {one} from '../database.js';
import {fail} from '../auth.js';
import {state,detail,action,duplicates,correctionPreview} from './store.js';
import {mergePreview,supplierAction,supplierHistory} from './suppliers.js';
import {millingAction,millingDetail,millingPreview,millingState} from './milling-store.js';
export async function handleRawClayRoute(req:Request,res:Response,access:SessionRouteAccess):Promise<boolean>{
 if(req.method==='GET'&&req.path==='/raw-clay/state'){access.require('raw_clay.read');res.json(await state(access.db,req.query));return true;}
 if(req.method==='GET'&&req.path==='/raw-clay/duplicates'){access.require('raw_clay.read');res.json(await duplicates(access.db,req.query));return true;}
 const supplierLog=req.path.match(/^\/raw-clay\/suppliers\/([1-9]\d*)\/history$/);
 if(req.method==='GET'&&supplierLog){access.require('raw_clay.read');res.json(await supplierHistory(access.db,Number(supplierLog[1])));return true;}
 if(req.method==='GET'&&req.path==='/raw-clay/suppliers/merge-preview'){
  access.require('raw_clay.read');access.require('raw_clay.suppliers.manage');
  res.json(await mergePreview(access.db,Number(req.query.id),Number(req.query.targetId)));return true;
 }
 if(req.method==='POST'&&req.path==='/raw-clay/suppliers/action'){
  res.json(await access.mutate('raw_clay.read',(db,actor)=>supplierAction(db,req.body,actor)));return true;
 }
 if(req.method==='POST'&&req.path==='/raw-clay/preview'){
  access.require('raw_clay.read');access.require('raw_clay.correct');
  res.json(await correctionPreview(access.db,req.body,()=>access.require('raw_clay.adjust')));return true;
 }
 const doc=req.path.match(/^\/raw-clay\/documents\/([1-9]\d*)$/);if(req.method==='GET'&&doc){access.require('raw_clay.read');res.json(await detail(access.db,Number(doc[1])));return true;}
 const image=req.path.match(/^\/raw-clay\/images\/([1-9]\d*)$/);if(req.method==='GET'&&image){access.require('raw_clay.read');const row=await one(access.db,'SELECT bytes FROM raw_clay_images WHERE id=$1',[Number(image[1])]);if(!row)fail('ไม่พบภาพ',404);res.type('image/webp').send(row.bytes);return true;}
 if(req.method==='POST'&&req.path==='/raw-clay/action'){res.json(await access.mutate('raw_clay.read',async(db,actor)=>action(db,req.body,actor)));return true;}
 if(req.method==='GET'&&req.path==='/raw-clay/milling/state'){access.require('raw_clay.read');res.json(await millingState(access.db,req.query));return true;}
 const mDoc=req.path.match(/^\/raw-clay\/milling\/documents\/([1-9]\d*)$/);
 if(req.method==='GET'&&mDoc){access.require('raw_clay.read');res.json(await millingDetail(access.db,Number(mDoc[1])));return true;}
 if(req.method==='POST'&&req.path==='/raw-clay/milling/preview'){
  access.require('raw_clay.read');access.require('raw_clay.correct');
  res.json(await millingPreview(access.db,req.body,()=>access.require('raw_clay.adjust')));return true;
 }
 if(req.method==='POST'&&req.path==='/raw-clay/milling/action'){
  res.json(await access.mutate('raw_clay.read',async(db,actor)=>millingAction(db,req.body,actor)));return true;
 }
 return false;
}

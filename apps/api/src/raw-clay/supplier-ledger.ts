import {one,type Db} from '../database.js';
import {type Document,type Merge} from './model.js';

export interface Supplier {id:number;name:string;accepting:boolean;mergedInto:number|null;version:number;}
export interface Alias {supplierId:number;name:string;key:string;}
export interface LedgerSnapshot {revision:number;historyWatermark:number;documents:Document[];suppliers:Supplier[];aliases:Alias[];merges:Merge[];}

// One statement keeps the balances, aliases and global revision on one MVCC snapshot.
export async function readLedger(db:Db,receiptDate?:string):Promise<LedgerSnapshot>{
 const row=await one(db,`SELECT revision,(SELECT coalesce(max(id),0) FROM raw_clay_revisions) AS "historyWatermark",
  coalesce((SELECT jsonb_agg(CASE WHEN a.document_id IS NULL THEN d.document
   ELSE jsonb_set(d.document,'{data,openingAllocations}',a.allocations) END ORDER BY d.id)
   FROM raw_clay_documents d LEFT JOIN raw_clay_opening_allocations a ON a.document_id=d.id
   WHERE $1::text IS NULL OR (d.document->>'kind'='receipt' AND d.document->>'status'<>'cancelled'
     AND d.document->'data'->>'documentDate'=$1)),'[]') documents,
  coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'accepting',accepting,'mergedInto',merged_into,'version',version) ORDER BY id)
   FROM raw_clay_suppliers),'[]') suppliers,
  coalesce((SELECT jsonb_agg(jsonb_build_object('supplierId',supplier_id,'name',name,'key',name_key)) FROM raw_clay_supplier_aliases),'[]') aliases,
  coalesce((SELECT jsonb_agg(jsonb_build_object('sourceId',source_id,'targetId',target_id,'occurredAt',occurred_at,'sequence',sequence) ORDER BY sequence)
   FROM raw_clay_supplier_merges),'[]') merges FROM raw_clay_state WHERE id=1`,[receiptDate??null]);
 return row as LedgerSnapshot;
}
export const normalizeName=(value:string)=>value.normalize('NFKC').replace(/\s+/gu,'').toLowerCase();
export function supplierFamily(id:number,merges:Merge[]):number{
 let result=id;
 for(const merge of merges)if(result===merge.sourceId)result=merge.targetId;
 return result;
}
export function belongsTo(document:Document,id:number,merges:Merge[]){
 const ids:number[]=document.data.openingAllocations?.map((a:{supplierId:number})=>a.supplierId)??[document.data.supplierId];
 return ids.some(origin=>origin===id||supplierFamily(origin,merges)===id);
}

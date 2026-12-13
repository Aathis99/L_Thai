import pg from 'pg';
import {databaseUrl} from './config.js';
import {migrate} from './database.js';
import {createApplication} from './app.js';
import {installPrototype,assertQa} from './kiln-prototype/store.js';
const pool=new pg.Pool({
  connectionString:databaseUrl(),
  max:Number(process.env.PG_POOL_MAX||20),
  idleTimeoutMillis:30_000,
  connectionTimeoutMillis:10_000,
  statement_timeout:Number(process.env.PG_STATEMENT_TIMEOUT_MS||25_000),
});
if(process.env.KILN_QA_MODE==='true')await assertQa(pool);
await migrate(pool);
if(process.env.KILN_QA_MODE==='true')await installPrototype(pool);
const origins=(process.env.APP_ORIGINS||'http://127.0.0.1:3000,http://localhost:3000').split(',').map(s=>s.trim()).filter(Boolean);
const {server}=createApplication(pool,{origins,secureCookies:process.env.COOKIE_SECURE==='true',trustProxy:process.env.TRUST_PROXY==='true',cookieSameSite:process.env.COOKIE_SAMESITE==='lax'?'lax':'strict',internalHosts:(process.env.API_INTERNAL_HOSTS||'').split(',').map(s=>s.trim()).filter(Boolean),cookieName:process.env.KILN_QA_MODE==='true'?'kiln_qa_session':'session',demoMode:process.env.DEMO_MODE==='true'});
const port=Number(process.env.API_PORT||4000),host=process.env.API_HOST||'127.0.0.1';
server.listen(port,host,()=>console.log(`LThai Express API: http://${host}:${port} (PostgreSQL)`));
server.on('error',async(error:NodeJS.ErrnoException)=>{console.error(error.code==='EADDRINUSE'?`พอร์ต ${port} ถูกใช้แล้ว`:error.code);await pool.end();process.exitCode=1;});
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{server.close(async()=>{await pool.end();process.exit(0);});server.closeIdleConnections();});

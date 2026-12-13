import "server-only";
export function offseasonPreviewEnabled(){
  return process.env.NODE_ENV==="development"&&process.env.VERCEL_ENV!=="production"&&process.env.FSHQ_OFFSEASON_PREVIEW==="1";
}
export function offseasonLocalStorageEnabled(){
  if(!offseasonPreviewEnabled()||process.env.FSHQ_OFFSEASON_LOCAL_STORAGE!=="1"||!process.env.SUPABASE_SERVICE_ROLE_KEY)return false;
  try{
    const url=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL??"");
    return url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname);
  }catch{return false;}
}

"use client";
import { createContext,useContext,useState,type ReactNode } from "react";
import type { DevelopmentRecord, DevelopmentRound } from "../../lib/offseason/model";

type ContextValue={rows:DevelopmentRecord[];add:(round:DevelopmentRound,name:string)=>void};
const Context=createContext<ContextValue|null>(null);
export function OffseasonDraftProvider({children}:{children:ReactNode}){
  const [rows,setRows]=useState<DevelopmentRecord[]>([]);
  return <Context.Provider value={{rows,add:(round,name)=>setRows(current=>[{...structuredClone(round),id:crypto.randomUUID(),playerName:name,temporary:true},...current].slice(0,100))}}>{children}</Context.Provider>;
}
export function useOffseasonDrafts(){return useContext(Context);}

import type {CourseScorecard} from "./model";
import {libraryReference} from "./records";
export async function manageLibraryRecord(input:{teamId:string;id:string;kind:"event"|"round"|"offseason";action:"update"|"delete";patch?:unknown;card?:CourseScorecard}):Promise<{success:boolean;message:string}>{
 const {card,...body}=input;
 const response=await fetch("/api/library-management",{method:"POST",mode:"same-origin",credentials:"same-origin",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify({...body,library:card?libraryReference(card):null})});
 const result=await response.json();
 return {success:response.ok&&result.success===true,message:typeof result.message==="string"?result.message:"Unable to update library record."};
}

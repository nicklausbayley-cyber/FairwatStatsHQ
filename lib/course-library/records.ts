import type {CourseScorecard} from "./model";
export type SavedLibraryEvent={id:string;name:string;eventDate:string;card:CourseScorecard};
export function libraryReference(card:CourseScorecard){
  return {providerCourseId:card.providerCourseId,versionId:card.versionId,teeKey:card.teeKey,selection:card.selection};
}

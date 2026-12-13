"use client";

import { useState } from "react";
import { ScoreForm, type ScoreFormProps } from "../../app/enter-score/score-form";
import { CourseLibraryBrowser } from "../courses/course-library-browser";
import type { SavedLibraryEvent } from "../../lib/course-library/records";
import type { CourseScorecard } from "../../lib/course-library/model";
import { inputClassName, secondaryButtonClassName } from "../ui/primitives";

export function CourseLibraryScoreEntry({fixtureMode,storageMode,...props}: ScoreFormProps & {fixtureMode:boolean;storageMode:boolean}) {
  const [choosing,setChoosing]=useState(false);
  const [card,setCard]=useState<CourseScorecard>();
  const [savedEvent,setSavedEvent]=useState<SavedLibraryEvent>();
  // Remount the score form after every explicit course change: do not carry
  // scores from one set of tees/holes to another. No production save path.
  const [revision,setRevision]=useState(0);
  if(!props.previewReadOnly&&!props.libraryProductionWrites)return <ScoreForm {...props}/>;
  function reset(next?:CourseScorecard){
    setCard(next);setSavedEvent(undefined);setChoosing(false);setRevision(v=>v+1);
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={secondaryButtonClassName} onClick={()=>{setChoosing(v=>!v);}}>{choosing?"Close course search":card?(props.libraryProductionWrites?"Change course (clears draft)":"Change library course (clears draft)"):props.libraryProductionWrites?"Find a course":"Find a course in the library (preview)"}</button>
      {card||savedEvent ? <button type="button" className={secondaryButtonClassName} onClick={()=>reset()}>Return to team course (clears draft)</button> : null}
      <p className="text-xs text-slate-500">Choose an independent round's course, rated tee and holes. Selecting a new scorecard resets unsaved scores.</p>
    </div>
    {props.libraryLocalWrites&&props.libraryEvents?.length?<label className="block space-y-1"><span className="text-sm font-semibold">{props.libraryProductionWrites?"Scheduled Event":"Saved library event (local test)"}</span><select aria-label={props.libraryProductionWrites?"Scheduled Event":"Saved library event (local test)"} className={inputClassName} value={savedEvent?.id??""} onChange={e=>{const event=props.libraryEvents?.find(item=>item.id===e.target.value);setCard(undefined);setSavedEvent(event);setChoosing(false);setRevision(v=>v+1);}}><option value="">Independent round / team course</option>{props.libraryEvents.map(e=><option key={e.id} value={e.id}>{e.name} ({e.eventDate})</option>)}</select></label>:null}
    {choosing ? <CourseLibraryBrowser productionMode={props.libraryProductionWrites} fixtureMode={fixtureMode} storageMode={storageMode} savedCourses={props.savedLibraryCourses} onUseScorecard={reset}/> : null}
    <ScoreForm key={revision} {...props} libraryScorecard={card} libraryEvent={savedEvent}/>
  </div>;
}

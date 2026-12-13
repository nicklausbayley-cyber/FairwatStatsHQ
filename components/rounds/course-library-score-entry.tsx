"use client";

import { useState } from "react";
import { ScoreForm, type ScoreFormProps } from "../../app/enter-score/score-form";
import { CourseLibraryBrowser } from "../courses/course-library-browser";
import type { CourseScorecard } from "../../lib/course-library/model";
import { secondaryButtonClassName } from "../ui/primitives";

export function CourseLibraryScoreEntry({fixtureMode,storageMode,...props}: ScoreFormProps & {fixtureMode:boolean;storageMode:boolean}) {
  const [choosing,setChoosing]=useState(false);
  const [card,setCard]=useState<CourseScorecard>();
  // Remount the score form after every explicit course change: do not carry
  // scores from one set of tees/holes to another.
  const [revision,setRevision]=useState(0);
  if(!props.previewReadOnly&&!props.libraryProductionWrites)return <ScoreForm {...props}/>;
  function reset(next?:CourseScorecard){
    setCard(next);setChoosing(false);setRevision(v=>v+1);
  }
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={secondaryButtonClassName} onClick={()=>{setChoosing(v=>!v);}}>{choosing?"Close course search":card?(props.libraryProductionWrites?"Change course (clears draft)":"Change library course (clears draft)"):props.libraryProductionWrites?"Find a course":"Find a course in the library (preview)"}</button>
      {card ? <button type="button" className={secondaryButtonClassName} onClick={()=>reset()}>Return to team course (clears draft)</button> : null}
      <p className="text-xs text-slate-500">Choose an independent round's course, rated tee and holes. Selecting a new scorecard resets unsaved scores.</p>
    </div>
    {choosing ? <CourseLibraryBrowser productionMode={props.libraryProductionWrites} fixtureMode={fixtureMode} storageMode={storageMode} savedCourses={props.savedLibraryCourses} onUseScorecard={reset}/> : null}
    <ScoreForm key={revision} {...props} libraryScorecard={card} onSelectEvent={()=>{setCard(undefined);setChoosing(false);}}/>
  </div>;
}

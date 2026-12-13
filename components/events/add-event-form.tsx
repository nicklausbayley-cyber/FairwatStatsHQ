"use client";

import {mergeSavedAndDraftCourses,type TeamLibraryCourse} from "../../lib/course-library/favorites";
import { libraryReference } from "../../lib/course-library/records";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { EventCourseOption } from "../../lib/events/events";
import type { EventHoleSelection } from "../../lib/events/hole-selection";
import { EventCourseFields } from "./event-course-fields";
import { DraftEventCourseFields } from "./draft-event-course-fields";
import { useCourseDrafts } from "../courses/course-draft-context";
import { draftScorecard, emptyDraftChoice, type DraftChoice } from "../../lib/course-library/drafts";
import {
  FormSection,
  Message,
  inputClassName,
  primaryButtonClassName
} from "../ui/primitives";

type EventType = "practice" | "match" | "invitational" | "qualifier" | "tournament";

type FormState = {
  name: string;
  eventType: EventType | "";
  eventDate: string;
  courseName: string;
  courseId: string;
  holeSelection: EventHoleSelection | "";
  location: string;
};

type FormMessage = {
  type: "success" | "error";
  text: string;
};

type CreateEventResult = {
  success: boolean;
  message: string;
};

const eventTypeOptions: Array<{ value: EventType; label: string }> = [
  { value: "practice", label: "Practice" },
  { value: "match", label: "Match" },
  { value: "invitational", label: "Invitational" },
  { value: "qualifier", label: "Qualifier" },
  { value: "tournament", label: "Tournament" }
];

const initialFormState: FormState = {
  name: "",
  eventType: "",
  eventDate: "",
  courseName: "",
  courseId: "",
  holeSelection: "",
  location: ""
};

function validateForm(form: FormState) {
  if (!form.name.trim()) {
    return "Event name is required.";
  }

  if (!form.eventType) {
    return "Event type is required.";
  }

  if (!form.eventDate) {
    return "Event date is required.";
  }

  if (form.courseId && !form.holeSelection) {
    return "Choose Front 9, Back 9, or Full 18 for this course.";
  }

  return null;
}

export function AddEventForm({
  activeSeasonName,
  courses,
  previewReadOnly = false,
  libraryLocalWrites=false,
  libraryProductionWrites=false,
  teamId,
  savedLibraryCourses=[]
}: {
  activeSeasonName: string | null;
  courses: EventCourseOption[];
  previewReadOnly?: boolean;
  libraryLocalWrites?: boolean;
  libraryProductionWrites?:boolean;
  teamId?: string;
  savedLibraryCourses?:TeamLibraryCourse[];
}) {
  const router = useRouter();
  const drafts = useCourseDrafts();
  const availableLibraryCourses=mergeSavedAndDraftCourses(savedLibraryCourses,drafts?.courses??[]);
  const [saveLocal,setSaveLocal]=useState(false);
  const [draftChoice, setDraftChoice] = useState<DraftChoice>(emptyDraftChoice);
  const usingLibrary = (previewReadOnly||libraryProductionWrites) && Boolean(draftChoice.courseKey);
  const [form, setForm] = useState<FormState>(initialFormState);
  const [message, setMessage] = useState<FormMessage | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateField<Field extends keyof FormState>(
    field: Field,
    value: FormState[Field]
  ) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    const validationError = validateForm(usingLibrary ? {...form,courseId:"",holeSelection:""} : form);

    if (validationError) {
      setMessage({ type: "error", text: validationError });
      return;
    }
    if (usingLibrary) {
      const card = draftScorecard(availableLibraryCourses, draftChoice);
      if (!card) { setMessage({type:"error",text:"Choose a staged course, rated tee and valid hole selection."}); return; }
      if(libraryLocalWrites&&(saveLocal||libraryProductionWrites)){
        setIsSubmitting(true);
        try {
          const response=await fetch("/api/library-records",{method:"POST",mode:"same-origin",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"event",teamId,name:form.name,eventType:form.eventType,eventDate:form.eventDate,library:libraryReference(card)})});
          const result=await response.json() as CreateEventResult;
          setMessage({type:response.ok&&result.success?"success":"error",text:result.message});
          if(response.ok&&result.success){setForm(initialFormState);setDraftChoice(emptyDraftChoice);setSaveLocal(false);router.refresh();}
        }catch{setMessage({type:"error",text:"Could not save library event."});}
        finally{setIsSubmitting(false);}
        return;
      }
      setMessage({type:"success",text:`Draft looks valid: ${form.name.trim()} · ${card.courseName} · ${card.teeName} (${card.category === "male" ? "men’s" : "women’s"}) · ${card.holes.length} holes, par ${card.par}. Preview mode did not save this event.`});
      return;
    }
    if (previewReadOnly) {
      setMessage({ type: "success", text: "Draft looks valid. Preview mode did not save this event." });
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch("/api/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          name: form.name.trim(),
          eventType: form.eventType,
          eventDate: form.eventDate,
          courseId: form.courseId || null,
          holeSelection: form.holeSelection || null,
          courseName: form.courseName.trim() || null,
          location: form.location.trim() || null
        })
      });
      const result = (await response.json()) as CreateEventResult;

      if (!response.ok || !result.success) {
        setMessage({
          type: "error",
          text: result.message || "Could not add event. Please try again."
        });
        return;
      }

      setForm(initialFormState);
      setMessage({ type: "success", text: result.message });
      router.refresh();
    } catch (error) {
      setMessage({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Could not add event. Please try again."
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-0"
    >
      <FormSection
        eyebrow="Event Management"
        title="Add Event"
        description={
          activeSeasonName
            ? `New events will be attached to ${activeSeasonName}.`
            : "No active season is set, so new events will not be season-specific yet."
        }
        footer={
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className={primaryButtonClassName}
            >
              {isSubmitting ? "Adding..." : previewReadOnly ? libraryLocalWrites&&usingLibrary&&saveLocal ? "Save Library Event (Local Test)" : "Validate Draft (No Save)" : usingLibrary ? "Save Library Event" : "Add Event"}
            </button>
          </div>
        }
      >
        <div className="space-y-5">
          {libraryLocalWrites&&!libraryProductionWrites&&usingLibrary?<label className="flex items-center gap-2 rounded border border-amber-200 bg-amber-50 p-3 text-sm"><input type="checkbox" checked={saveLocal} onChange={e=>setSaveLocal(e.target.checked)}/>Save library event to disposable local test database</label>:null}
          {message ? <Message type={message.type}>{message.text}</Message> : null}

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            <label className="space-y-2 xl:col-span-2">
              <span className="text-sm font-semibold text-slate-700">Event name</span>
              <input
                type="text"
                value={form.name}
                onChange={(event) => updateField("name", event.target.value)}
                required
                className={inputClassName}
              />
            </label>

            <label className="space-y-2">
              <span className="text-sm font-semibold text-slate-700">Event type</span>
              <select
                aria-label="Event type"
                value={form.eventType}
                onChange={(event) =>
                  updateField("eventType", event.target.value as FormState["eventType"])
                }
                required
                className={inputClassName}
              >
                <option value="">Choose type</option>
                {eventTypeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-2">
              <span className="text-sm font-semibold text-slate-700">Event date</span>
              <input
                type="date"
                value={form.eventDate}
                onChange={(event) => updateField("eventDate", event.target.value)}
                required
                className={inputClassName}
              />
            </label>

            {((previewReadOnly&&drafts)||libraryProductionWrites) ? <DraftEventCourseFields localWrites={libraryLocalWrites} productionWrites={libraryProductionWrites} courses={availableLibraryCourses} value={draftChoice} onChange={setDraftChoice} /> : null}
            {!usingLibrary ? <EventCourseFields
              courses={courses}
              value={form}
              onChange={changes => setForm(current => ({ ...current, ...changes }))}
            /> : null}
          </div>
        </div>
      </FormSection>
    </form>
  );
}

import Link from "next/link";
import {libraryRecordWritesEnabled} from "../../lib/course-library/persistence";
import {redirect} from "next/navigation";
import {requireCurrentTeam,isTeamStaff} from "../../lib/auth/get-current-team";
import {offseasonPreviewEnabled,offseasonReadsEnabled,offseasonWritesEnabled} from "../../lib/offseason/server";
import type {DevelopmentRound,DevelopmentRecord} from "../../lib/offseason/model";
import {DevelopmentOverview} from "../../components/offseason/development-overview";
import {PageHeader,secondaryButtonClassName} from "../../components/ui/primitives";

export const dynamic="force-dynamic";
export default async function OffSeasonPage(){
  const current=await requireCurrentTeam();
  if(!offseasonPreviewEnabled(current.team.id)&&!offseasonReadsEnabled())redirect(isTeamStaff(current.role)?"/dashboard":"/enter-score");
  const localStorageEnabled=offseasonReadsEnabled();
  const production=process.env.VERCEL_ENV==="production";
  const records:DevelopmentRecord[]=[];
  let loadError:string|undefined;
  if(localStorageEnabled){
    const {supabase,team}=current;
    const {data:players,error:playerError}=await supabase.from("players").select("id,first_name,last_name").eq("team_id",team.id);
    const names=new Map((players??[]).map(p=>[p.id,p.first_name+" "+p.last_name]));
    if(playerError)loadError="Unable to load player names.";
    // User-scoped client and RLS; never use the privileged service client for this view.
    for(let offset=0;offset<10000;offset+=500){
      const {data,error}=await supabase.from("offseason_rounds").select("id,player_id,payload").eq("team_id",team.id).order("played_on",{ascending:false}).order("id").range(offset,offset+499);
      if(error){loadError="Unable to load off-season rounds.";break;}
      for(const row of data??[]){
        const payload=row.payload as unknown as DevelopmentRound;
        records.push({...payload,id:row.id,playerName:names.get(row.player_id)??"Player"});
      }
      if((data??[]).length<500)break;
      if(offset===9500)loadError="Showing the most recent 10,000 development rounds.";
    }
  }
  return <section className="space-y-6">
    <PageHeader eyebrow="Player Development" title="Off-Season Development" description={current.team.name+" · Individual development rounds only. Official team season and lineup statistics are not affected."}
      action={<Link href={isTeamStaff(current.role)?"/dashboard":"/enter-score"} className={secondaryButtonClassName}>{isTeamStaff(current.role)?"Team Season":"Back to Enter Score"}</Link>}/>
    <DevelopmentOverview records={records} localStorageEnabled={localStorageEnabled} production={production} loadError={loadError} managementTeamId={offseasonWritesEnabled(current.team.id)&&libraryRecordWritesEnabled(current.team.id)&&isTeamStaff(current.role)?current.team.id:undefined}/>
  </section>;
}

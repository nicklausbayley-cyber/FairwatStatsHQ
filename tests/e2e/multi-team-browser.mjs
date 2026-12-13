/**
 * Real Chromium browser test of Supabase sign-in and the React team picker.
 * Browser, app, and Supabase Auth all run on disposable CI localhost ports.
 * No screenshots, real user data, or live credentials are captured.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const fixture=JSON.parse(readFileSync("tests/e2e/.local-multi-team-fixture.json","utf8"));
const api=process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(new URL(api).hostname,"127.0.0.1", "Browser QA must use disposable local Supabase");
const modulePath=process.env.PLAYWRIGHT_PACKAGE_PATH;
assert.ok(modulePath, "Set PLAYWRIGHT_PACKAGE_PATH to installed Playwright package");
const require=createRequire(import.meta.url);
const {chromium}=require(modulePath);
const root="http://127.0.0.1:3000";
const browser=await chromium.launch({headless:true, args:["--no-sandbox"]});
let context=await browser.newContext({viewport:{width:1280,height:900}});
let page=await context.newPage();
page.setDefaultTimeout(30000);

async function login(person) {
  await page.goto(root+"/login",{waitUntil:"domcontentloaded"});
  // Disabled until hydrated, so Playwright cannot submit the server-rendered form.
  await page.getByPlaceholder("coach@example.com").fill(fixture.subjects[person].email);
  await page.getByPlaceholder("Enter your password").fill(fixture.password);
  await page.getByRole("button",{name:"Sign In",exact:true}).click();
  try {
    await page.waitForURL(url=>!url.pathname.startsWith("/login"),{timeout:45000});
  } catch (error) {
    // Do not print browser storage, response bodies, passwords or credentials.
    const loginError = await page.locator("form .bg-red-50").count();
    console.error(`Login navigation failed for fictional subject ${person}; visible error banner: ${loginError > 0}`);
    throw error;
  }
}
async function assertRoster(teamName,expectedFirstName,absentFirstName) {
  await page.goto(root+"/roster",{waitUntil:"domcontentloaded"});
  await page.getByText(teamName,{exact:true}).first().waitFor({state:"visible"});
  await page.locator("main").getByText(expectedFirstName,{exact:true}).waitFor({state:"visible"});
  assert.equal(await page.locator("main").getByText(absentFirstName,{exact:true}).count(),0,
    `Unexpected ${absentFirstName} roster visible in ${teamName}`);
}

try {
  await login("dual");
  await page.goto(root+"/dashboard",{waitUntil:"domcontentloaded"});
  assert.equal(await page.getByRole("region",{name:"Shot Tendencies"}).count(),0);
  await page.goto(root+"/statistics",{waitUntil:"domcontentloaded"});
  const teamPanel=page.getByRole("region",{name:"Shot Tendencies"});
  await teamPanel.waitFor({state:"visible"});
  await teamPanel.locator('[aria-label="Short: 9 recorded misses"]').first().waitFor({state:"visible"});
  await page.goto(root+"/players/"+fixture.players.Bradley,{waitUntil:"domcontentloaded"});
  const playerPanel=page.getByRole("region",{name:"Shot Tendencies"});
  await playerPanel.waitFor({state:"visible"});
  assert.match(await playerPanel.innerText(),/This player only/);
  assert.equal(await playerPanel.getByText("Individual player tendencies",{exact:true}).count(),0);
  await playerPanel.locator('[aria-label="Short: 9 recorded misses"]').waitFor({state:"visible"});
  await page.setViewportSize({width:390,height:844});
  const fits=await playerPanel.evaluate(el=>el.scrollWidth<=el.clientWidth+1);
  assert.equal(fits,true,"Individual Shot Tendencies panel must fit mobile viewport");
  await page.setViewportSize({width:1280,height:900});
  console.log("PASS: real browser verifies relocated team panel and individual profile panel, including mobile fit");
  await assertRoster("CI Boys Varsity Golf","Bradley","Gemma");
  // Stage a fictional course through the actual authenticated UI, then
  // configure an event via client-side navigation. No real provider key or quota.
  let libraryRequests=0, eventWrites=0;
  const countRequests=request=>{
    const path=new URL(request.url()).pathname;
    if(path==="/api/course-library") libraryRequests++;
    if(path==="/api/events" && request.method()!=="GET") eventWrites++;
  };
  page.on("request",countRequests);
  await page.goto(root+"/course-library",{waitUntil:"domcontentloaded"});
  await page.getByLabel("Search course or club name").fill("Fairway Demo");
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await page.getByRole("button",{name:/Fairway Demo Championship/}).filter({hasText:"Example City"}).click();
  await page.getByRole("button",{name:"Add to working library (preview)",exact:true}).click();
  await page.getByRole("link",{name:"Configure event draft",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/events");
  const eventForm=page.locator("form").filter({has:page.getByRole("button",{name:"Validate Draft (No Save)",exact:true})});
  await eventForm.getByLabel("Event name",{exact:true}).fill("CI fictional library event");
  await eventForm.getByRole("combobox",{name:"Event type",exact:true}).selectOption("match");
  await eventForm.getByLabel("Event date",{exact:true}).fill("2027-04-15");
  await eventForm.getByRole("combobox",{name:"Course source",exact:true}).selectOption("fixture:demo0018");
  await eventForm.getByRole("combobox",{name:"Rated tees",exact:true}).selectOption("female:0");
  await eventForm.getByRole("combobox",{name:"Holes played",exact:true}).selectOption("back_9");
  const card=page.getByRole("table",{name:"Event draft scorecard"});
  await card.waitFor({state:"visible"});
  assert.equal(await card.locator("tbody tr").count(),9);
  assert.equal(await card.locator("tbody tr").first().locator("td").first().innerText(),"10");
  assert.equal(await card.locator("tbody tr").last().locator("td").first().innerText(),"18");
  await page.getByRole("button",{name:"Validate Draft (No Save)",exact:true}).click();
  await page.getByText(/Draft looks valid: CI fictional library event/).waitFor({state:"visible"});
  assert.equal(libraryRequests,2,"Search and detail only; no calls for staging or event selection");
  assert.equal(eventWrites,0,"Event drafts must never write");
  page.off("request",countRequests);
  console.log("PASS: fictional library course, all rated tees, back-nine scorecard, no event write and exactly two offline lookups");
  await page.getByLabel("Save library event to disposable local test database",{exact:true}).check();
  await page.getByRole("button",{name:"Save Library Event (Local Test)",exact:true}).click();
  await page.getByText("Library event saved in the local test database.",{exact:true}).waitFor({state:"visible"});
  await page.getByText("CI fictional library event",{exact:true}).waitFor({state:"visible"});
  console.log("PASS: coach saved an actual event with a fictional immutable rated scorecard");
  await page.goto(root+"/enter-score",{waitUntil:"domcontentloaded"});
  const coachPlayer=page.getByRole("combobox",{name:"Player",exact:true});
  await coachPlayer.selectOption(fixture.players.Bradley);
  const coachEvent=page.getByRole("combobox",{name:"Event (optional)",exact:true});
  await coachEvent.selectOption({label:"CI fictional library event (2027-04-15)"});
  await page.getByLabel("Hole 10 score",{exact:true}).waitFor({state:"visible"});
  assert.equal(await coachPlayer.inputValue(),fixture.players.Bradley,"Event selection retains the coach's chosen player");
  await coachEvent.selectOption({label:"CI Bradley Match (2026-04-20)"});
  await page.getByLabel("Hole 1 score",{exact:true}).waitFor({state:"visible"});
  assert.equal(await coachPlayer.inputValue(),fixture.players.Bradley);
  await page.goto(root+"/events",{waitUntil:"domcontentloaded"});
  console.log("PASS: unified event selector retains coach player selection and switches original layouts");
  const selector=page.getByRole("combobox",{name:"Active golf team"});
  await selector.waitFor({state:"visible"});
  assert.equal(await selector.inputValue(),fixture.teams.boys,
    "Boys is expected to be the initial assigned team");
  await selector.selectOption(fixture.teams.girls);
  await page.waitForURL(url=>url.pathname==="/dashboard",{timeout:45000});
  await page.getByText("CI Girls Varsity Golf",{exact:true}).first().waitFor({state:"visible"});
  await page.getByRole("link",{name:"Courses",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/courses");
  await page.getByText("No courses staged.",{exact:false}).waitFor({state:"visible"});
  console.log("PASS: changing teams cleared the temporary course library");
  await page.getByRole("link",{name:"Find a course",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/course-library");
  await page.getByLabel("Search course or club name").fill("Fairway Demo");
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await page.getByText("Found in the shared library · no live provider request.",{exact:true}).waitFor({state:"visible"});
  await page.getByRole("button",{name:/Fairway Demo Championship/}).filter({hasText:"Example City"}).click();
  await page.getByRole("button",{name:"Add to working library (preview)",exact:true}).waitFor({state:"visible"});
  await page.getByRole("button",{name:"Search for more courses with this name",exact:true}).click();
  await page.getByRole("button",{name:/Fairway Demo Championship/}).filter({hasText:"Other City"}).waitFor({state:"visible"});
  console.log("PASS: another team reused shared reference data and can discover other same-name courses");
  await assertRoster("CI Girls Varsity Golf","Gemma","Bradley");
  assert.equal(await page.getByRole("combobox",{name:"Active golf team"}).inputValue(),
    fixture.teams.girls);
  console.log("PASS: Chromium coach sign-in and boys-to-girls switch updated active roster.");

  await page.getByRole("combobox",{name:"Active golf team"}).selectOption(fixture.teams.boys);
  await page.waitForURL(url=>url.pathname==="/dashboard",{timeout:45000});
  await assertRoster("CI Boys Varsity Golf","Bradley","Gemma");
  console.log("PASS: Chromium girls-to-boys switch restored correct roster.");

  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  await login("girlsOnly");
  await assertRoster("CI Girls Varsity Golf","Gemma","Bradley");
  assert.equal(await page.getByRole("combobox",{name:"Active golf team"}).count(),0,
    "Single-team coach should not see selector");
  console.log("PASS: Chromium sign-out and single-team coach login hid team selector.");
  const coachSupportStatus=await page.evaluate(async teamId=>{
    const response=await fetch("/api/support/course-library",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({teamId,type:"search",query:"Fairway Demo"})});
    return response.status;
  },fixture.teams.boys);
  assert.equal(coachSupportStatus,403,"Normal coach cannot access support lookup");

  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  // Ordinary school coach cannot use the separate platform support route.
  const denied=await page.evaluate(async teamId=>{
    const response=await fetch("/api/support/course-library",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({teamId,type:"search",query:"Fairway Demo"})});
    return response.status;
  },fixture.teams.boys);
  // After sign-out the endpoint must also deny access; no provider request.
  assert.ok([401,403].includes(denied));
  await login("platform");
  const supportPath="/support/teams/"+fixture.teams.boys+"/courses";
  await page.goto(root+supportPath,{waitUntil:"domcontentloaded"});
  const support=page.getByRole("region",{name:"Support universal course library",exact:true});
  await support.getByRole("heading",{name:"Universal Course Library",exact:true}).waitFor({state:"visible"});
  await support.getByLabel("Search course or club name").fill("Fairway Demo");
  await support.getByRole("button",{name:"Search",exact:true}).click();
  await support.getByRole("button",{name:/Fairway Demo Championship/}).filter({hasText:"Example City"}).click();
  await support.getByRole("button",{name:"Save for CI Boys Varsity Golf",exact:true}).click();
  await support.getByRole("button",{name:"Saved for CI Boys Varsity Golf",exact:true}).waitFor({state:"visible"});
  await support.getByRole("combobox",{name:/Link existing manual course to/}).selectOption({label:"CI Existing Manual Course"});
  await support.getByRole("button",{name:"Save course link",exact:true}).click();
  await support.getByText("Linked to existing course: CI Existing Manual Course",{exact:true}).waitFor({state:"visible"});
  await page.reload({waitUntil:"domcontentloaded"});
  await support.getByText("Linked to existing course: CI Existing Manual Course",{exact:true}).waitFor({state:"visible"});
  await page.goto(root+"/support/teams/"+fixture.teams.girls+"/courses",{waitUntil:"domcontentloaded"});
  await support.getByText("No saved library courses yet.",{exact:true}).waitFor({state:"visible"});
  await page.goto(root+supportPath,{waitUntil:"domcontentloaded"});
  await support.getByText("Linked to existing course: CI Existing Manual Course",{exact:true}).waitFor({state:"visible"});
  page.once("dialog",dialog=>dialog.accept());
  await support.getByRole("button",{name:"Remove saved course",exact:true}).click();
  await support.getByText("No saved library courses yet.",{exact:true}).waitFor({state:"visible"});
  await page.getByRole("button",{name:/CI Existing Manual Course/}).waitFor({state:"visible"});
  console.log("PASS: support owner without team membership searches, saves, links and removes a course for the selected team; no other-team leak; manual course retained");
  await page.goto(root+"/onboarding",{waitUntil:"domcontentloaded"});
  const girlsRow=page.locator("tbody tr")
    .filter({hasText:"Demo Dual Coach"})
    .filter({hasText:"CI Girls Varsity Golf"});
  await girlsRow.getByRole("button",{name:"Remove Access"}).waitFor({state:"visible"});
  await girlsRow.getByRole("button",{name:"Remove Access"}).click();
  await girlsRow.getByText("Their other teams will remain accessible.").waitFor({state:"visible"});
  await girlsRow.getByRole("button",{name:"Confirm Removal"}).click();
  await girlsRow.waitFor({state:"detached",timeout:45000});
  const boysRow=page.locator("tbody tr")
    .filter({hasText:"Demo Dual Coach"})
    .filter({hasText:"CI Boys Varsity Golf"});
  await boysRow.waitFor({state:"visible"});
  assert.equal(await boysRow.getByRole("button",{name:"Remove Access"}).isDisabled(),true,
    "Last team removal control must be disabled");
  console.log("PASS: Chromium admin removed girls assignment after confirmation; boys remains.");

  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  // The removed coach is a different person from the platform administrator.
  // Verify their next login in a fresh browser profile rather than retaining
  // any cross-user localStorage/cookies from the admin's test session.
  await context.close();
  context=await browser.newContext({viewport:{width:1280,height:900}});
  page=await context.newPage();
  page.setDefaultTimeout(30000);
  await login("dual");
  await assertRoster("CI Boys Varsity Golf","Bradley","Gemma");
  assert.equal(await page.getByRole("combobox",{name:"Active golf team"}).count(),0,
    "Removed girls team must disappear from coach team selector");
  console.log("PASS: Chromium removed coach sees only remaining boys team.");
  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  await login("boysPlayer");
  await page.goto(root+"/enter-score",{waitUntil:"domcontentloaded"});
  let roundWrites=0;
  page.on("request",request=>{if(new URL(request.url()).pathname==="/api/rounds"&&request.method()!=="GET")roundWrites++;});
  await page.getByRole("button",{name:"Find a course in the library (preview)",exact:true}).click();
  await page.getByLabel("Search course or club name").fill("Fairway Demo");
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await page.getByText("Found in the shared library · no live provider request.",{exact:true}).waitFor({state:"visible"});
  await page.getByRole("button",{name:/Fairway Demo Championship/}).filter({hasText:"Example City"}).click();
  await page.getByLabel("Select rated tees").selectOption("female:0");
  await page.getByRole("button",{name:"Back 9",exact:true}).click();
  await page.getByRole("button",{name:"Use this scorecard (preview)",exact:true}).click();
  await page.getByText("Independent round · library preview",{exact:true}).waitFor({state:"visible"});
  assert.equal(await page.getByLabel("Hole 1 score",{exact:true}).count(),0);
  for(let n=10;n<=18;n++)await page.getByLabel("Hole "+n+" score",{exact:true}).fill("4");
  await page.getByRole("combobox",{name:"Round classification",exact:true}).selectOption("in_season");
  await page.getByRole("button",{name:"Validate Scorecard (No Save)",exact:true}).click();
  await page.getByText(/Library scorecard validated:.*36 strokes/).waitFor({state:"visible"});
  assert.equal(roundWrites,0);
  console.log("PASS: signed-in player reused a stored rated tee and entered back-nine scores without a round write");
  await page.getByRole("combobox",{name:"Round classification",exact:true}).selectOption("off_season");
  await page.getByRole("button",{name:"Save Off-Season Round (Local Test)",exact:true}).click();
  await page.getByText("Off-season round saved in the local test database. Official statistics are unchanged.",{exact:true}).waitFor({state:"visible"});
  assert.equal(roundWrites,0);
  await page.getByRole("link",{name:"View off-season development",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/off-season");
  const row=page.getByRole("table",{name:"Off-season development rounds"}).getByRole("row").filter({hasText:"Bradley BoysOnly"});
  await row.waitFor({state:"visible"});
  assert.match(await row.innerText(),/36/);
  assert.match(await row.innerText(),/White/);
  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  await login("dual");
  await page.goto(root+"/off-season",{waitUntil:"domcontentloaded"});
  await page.getByRole("table",{name:"Off-season development rounds"}).getByRole("row").filter({hasText:"Bradley BoysOnly"}).waitFor({state:"visible"});
  await page.getByRole("link",{name:"Team Season",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/dashboard");
  await page.getByRole("link",{name:"Off-Season Development",exact:true}).waitFor({state:"visible"});
  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  await login("girlsOnly");
  await page.goto(root+"/off-season",{waitUntil:"domcontentloaded"});
  await page.getByText(/No off-season rounds match these filters/).waitFor({state:"visible"});
  assert.equal(await page.getByText("Bradley BoysOnly",{exact:true}).count(),0);
  console.log("PASS: off-season local save, player own view, coach view, unrelated school isolation");
  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  await login("boysPlayer");
  await page.goto(root+"/enter-score",{waitUntil:"domcontentloaded"});
  const savedSelector=page.getByRole("combobox",{name:"Event (optional)",exact:true});
  assert.equal(await savedSelector.count(),1,"Exactly one event selector");
  assert.equal(await page.getByRole("combobox",{name:/Saved library event|Scheduled Event/}).count(),0,"No separate library event selector");
  assert.ok((await savedSelector.innerText()).includes("CI Bradley Match (2026-04-20)"),"Traditional and rated events share the same list");
  await savedSelector.selectOption({label:"CI fictional library event (2027-04-15)"});
  await page.getByLabel("Hole 10 score",{exact:true}).fill("7");
  await savedSelector.selectOption({label:"CI Bradley Match (2026-04-20)"});
  await page.getByLabel("Hole 1 score",{exact:true}).waitFor({state:"visible"});
  assert.equal(await page.getByLabel("Hole 10 score",{exact:true}).count(),0,"Legacy event uses its original layout");
  await savedSelector.selectOption("");
  assert.equal(await savedSelector.inputValue(),"");

  await savedSelector.selectOption({label:"CI fictional library event (2027-04-15)"});
  await page.getByText("Saved library event · CI fictional library event",{exact:true}).waitFor({state:"visible"});
  assert.equal(await page.getByLabel("Hole 10 score",{exact:true}).inputValue(),"","Switching events clears the previous scores");
  assert.equal(await page.getByRole("combobox",{name:"Round classification"}).isDisabled(),true);
  assert.equal(await page.getByLabel("Hole 1 score",{exact:true}).count(),0);
  for(let n=10;n<=18;n++)await page.getByLabel("Hole "+n+" score",{exact:true}).fill("4");
  await page.getByRole("button",{name:"Save Library Round (Local Test)",exact:true}).click();
  await page.getByText("Library round saved in the local test database.",{exact:true}).waitFor({state:"visible"});
  console.log("PASS: player saved the coach's event scorecard with locked classification and exact holes");
  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  await login("dual");
  await page.goto(root+"/course-library",{waitUntil:"domcontentloaded"});
  await page.getByLabel("Search course or club name").fill("Fairway Demo");
  await page.getByRole("button",{name:"Search",exact:true}).click();
  await page.getByRole("button",{name:/Fairway Demo Championship/}).filter({hasText:"Example City"}).click();
  await page.getByRole("button",{name:"Save to My Team's Courses",exact:true}).click();
  await page.getByRole("button",{name:"Saved to My Team's Courses",exact:true}).waitFor({state:"visible"});
  await page.getByRole("link",{name:"Back to Courses",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/courses");
  await page.getByRole("heading",{name:"My Team's Courses — saved library",exact:true}).waitFor({state:"visible"});
  await page.getByRole("combobox",{name:/Link existing manual course to/}).selectOption({label:"CI Existing Manual Course"});
  await page.getByRole("button",{name:"Save course link",exact:true}).click();
  await page.getByText("Linked to existing course: CI Existing Manual Course",{exact:true}).waitFor({state:"visible"});
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByText("Linked to existing course: CI Existing Manual Course",{exact:true}).waitFor({state:"visible"});
  await page.getByText("9 holes configured",{exact:true}).waitFor({state:"visible"});
  await page.getByRole("link",{name:"Browse library",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/course-library");
  let savedLookupRequests=0;
  const countSaved=request=>{if(new URL(request.url()).pathname==="/api/course-library")savedLookupRequests++;};
  page.on("request",countSaved);
  await page.getByRole("button",{name:/Fairway Demo Championship.*Example City/}).click();
  await page.getByLabel("Select rated tees").waitFor({state:"visible"});
  assert.equal(savedLookupRequests,0);
  page.off("request",countSaved);
  await page.goto(root+"/events",{waitUntil:"domcontentloaded"});
  await page.getByRole("combobox",{name:"Course source",exact:true}).selectOption("fixture:demo0018");
  await page.getByRole("combobox",{name:"Rated tees",exact:true}).selectOption("female:0");
  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  await login("girlsOnly");
  await page.goto(root+"/courses",{waitUntil:"domcontentloaded"});
  await page.getByText("No saved library courses yet.",{exact:true}).waitFor({state:"visible"});
  assert.equal(await page.getByText("Linked to existing course: CI Existing Manual Course",{exact:true}).count(),0);
  console.log("PASS: persistent favorites, manual link retained, saved event selection without staging, zero-request open, team isolation");
  await page.getByRole("button",{name:"Sign Out"}).click();
  await page.waitForURL(url=>url.pathname==="/login",{timeout:45000});
  await login("dual");
  await page.goto(root+"/events",{waitUntil:"domcontentloaded"});
  const eventRow=page.locator("[data-event-id]").filter({hasText:"CI fictional library event"});
  await eventRow.getByRole("button",{name:"Edit",exact:true}).click();
  await eventRow.getByLabel("Event date",{exact:true}).fill("2027-04-16");
  await eventRow.getByRole("button",{name:"Save Library Event Changes (Local Test)",exact:true}).click();
  await eventRow.getByText(/This record is linked to submitted scores/).waitFor({state:"visible"});
  await eventRow.getByLabel("Event date",{exact:true}).fill("2027-04-15");
  await eventRow.getByLabel("Event name",{exact:true}).fill("CI corrected library event");
  await eventRow.getByRole("button",{name:"Save Library Event Changes (Local Test)",exact:true}).click();
  await page.getByText("Library event updated.",{exact:true}).waitFor({state:"visible"});
  const correctedEvent=page.locator("[data-event-id]").filter({hasText:"CI corrected library event"});
  page.once("dialog",d=>d.accept());
  await correctedEvent.getByRole("button",{name:"Delete",exact:true}).click();
  await page.getByText(/This record is linked to submitted scores/).waitFor({state:"visible"});
  await correctedEvent.getByRole("link",{name:"View Report",exact:true}).click();
  await page.getByText(/Saved rated scorecard — Fairway Demo Championship/).waitFor({state:"visible"});
  await page.getByRole("link",{name:"View Round",exact:true}).click();
  await page.getByRole("button",{name:"Correct Library Scores",exact:true}).click();
  await page.getByLabel("Hole 10 score",{exact:true}).fill("5");
  await page.getByLabel("Hole 10 GIR",{exact:true}).selectOption("unknown");
  await page.getByRole("button",{name:"Save Library Score Corrections (Local Test)",exact:true}).click();
  await page.getByText("Library round corrected. Original scorecard retained.",{exact:true}).waitFor({state:"visible"});
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"Correct Library Scores",exact:true}).click();
  assert.equal(await page.getByLabel("Hole 10 score",{exact:true}).inputValue(),"5");
  assert.equal(await page.getByLabel("Hole 10 GIR",{exact:true}).inputValue(),"unknown");
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"Delete Library Round",exact:true}).click();
  await page.waitForURL(url=>url.pathname.startsWith("/players/"));
  await page.goto(root+"/events",{waitUntil:"domcontentloaded"});
  page.once("dialog",d=>d.accept());
  await page.locator("[data-event-id]").filter({hasText:"CI corrected library event"}).getByRole("button",{name:"Delete",exact:true}).click();
  await page.getByText("Library event deleted.",{exact:true}).waitFor({state:"visible"});
  await page.goto(root+"/off-season",{waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:"Manage",exact:true}).click();
  await page.getByRole("button",{name:"Correct Library Scores",exact:true}).click();
  await page.getByLabel("Hole 10 score",{exact:true}).fill("5");
  await page.getByRole("button",{name:"Save Library Score Corrections (Local Test)",exact:true}).click();
  const devRow=page.getByRole("table",{name:"Off-season development rounds"}).getByRole("row").filter({hasText:"Bradley BoysOnly"});
  await devRow.getByText("37",{exact:true}).waitFor({state:"visible"});
  await devRow.getByRole("button",{name:"Manage",exact:true}).click();
  page.once("dialog",d=>d.accept());
  await page.getByRole("button",{name:"Delete Library Round",exact:true}).click();
  await page.getByText(/No off-season rounds match these filters/).waitFor({state:"visible"});
  console.log("PASS: coach corrects and deletes saved library records; scored event changes denied; historical snapshot retained");
  console.log("ALL real-browser Supabase Auth and team-access revocation checks PASSED.");
} finally {
  await browser.close();
}

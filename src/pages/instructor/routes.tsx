import ClassroomPage from "../student/ClassroomPage";
// The pages of this area, and the title of each in the browser tab.
import type { AppRoute } from "../../lib/appRoute";
import InstructorPage from "./InstructorPages";

const route=(path:string,mode:string,title:string):AppRoute=>({pattern:path,component:()=> <InstructorPage mode={mode}/>,title});
export const INSTRUCTOR_ROUTES:AppRoute[]=[
 {pattern:"/instructor/classroom/:id",component:({id})=><ClassroomPage id={id} area="instructor"/>,title:"Live classroom"},
 route("/instructor","root","My cohorts"),route("/instructor/grading","grading","Gradebook"),route("/instructor/sessions","sessions","Live sessions"),route("/instructor/mentorship","mentorship","Mentorship"),route("/instructor/guidance","guidance","Student guidance"),route("/instructor/discussions","discussions","Moderate discussions"),route("/instructor/market-data","market-data","Market data"),route("/instructor/profile","profile","My profile"),
];


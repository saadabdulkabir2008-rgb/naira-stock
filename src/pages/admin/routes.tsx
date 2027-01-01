import {ReviewLabs} from "../../components/Labs"
import {Studio} from "../../components/Studio";import {ManageArchive} from "../../components/Archive";
import Guide from "../../components/Guide";
// The pages of this area, and the title of each in the browser tab.
import type { AppRoute } from "../../lib/appRoute";
import AdminPage from "./AdminPages";

const route=(path:string,mode:string,title:string):AppRoute=>({pattern:path,component:()=> <AdminPage mode={mode}/>,title});
export const ADMIN_ROUTES: AppRoute[]=[
 {pattern:"/admin/research",component:()=> <ReviewLabs/>,title:"Review analysis"},
 {pattern:"/admin/studio",component:()=> <Studio/>,title:"Personalized Branding Studio"},
 {pattern:"/admin/originals",component:()=> <ManageArchive/>,title:"Certificate archive"},
 {pattern:"/admin/guide",component:()=> <Guide/>,title:"Portal guide"},
 route("/admin","overview","Command centre"),route("/admin/students","students","Students"),route("/admin/staff","staff","Staff"),
 route("/admin/cohorts","cohorts","Cohorts"),route("/admin/curriculum","curriculum","Curriculum"),route("/admin/videos","videos","Lesson content"),
 route("/admin/packages","packages","Packages & offers"),route("/admin/history","history","Cohort 1 & history"),route("/admin/website","website","Website content"),route("/admin/market-data","market","Market data"),
 route("/admin/certificates","certificates","Certificates"),route("/admin/internships","internships","Internships"),route("/admin/audit","audit","Audit log"),
 route("/admin/settings","settings","Confirmations & settings"),route("/admin/profile","profile","My profile"),
];

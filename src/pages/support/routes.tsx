// The pages of this area, and the title of each in the browser tab.
import type { AppRoute } from "../../lib/appRoute";
import SupportPage from "./SupportPages";

const route=(path:string,mode:string,title:string):AppRoute=>({pattern:path,component:()=> <SupportPage mode={mode}/>,title});
export const SUPPORT_ROUTES:AppRoute[]=[
 route("/support","overview","Support overview"),route("/support/requests","requests","Student requests"),route("/support/messages","messages","Website messages"),route("/support/profile","profile","My profile"),
];

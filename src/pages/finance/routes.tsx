// The pages of this area, and the title of each in the browser tab.
import type { AppRoute } from "../../lib/appRoute";
import FinancePage from "./FinancePages";

const route=(path:string,mode:string,title:string):AppRoute=>({pattern:path,component:()=> <FinancePage mode={mode}/>,title});
export const FINANCE_ROUTES:AppRoute[]=[
 route("/finance","pending","Payments to verify"),route("/finance/history","history","Payment history"),route("/finance/summary","summary","Financial summary"),route("/finance/profile","profile","My profile"),
];

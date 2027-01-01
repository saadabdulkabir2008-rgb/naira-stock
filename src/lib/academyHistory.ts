export const historySections = {
  "academy:milestone":"Academy milestones",
  "cohort1:overview":"Cohort 1 highlights",
  "cohort1:speaker":"Speakers and mentors",
  "cohort1:session":"Sessions and workshops",
  "cohort1:project":"Student projects and achievements",
  "cohort1:participant":"Participants",
  "cohort1:certificate":"Certificates",
  "cohort1:gallery":"Photos and recordings"
};
export function isHistory(category:string|null): category is keyof typeof historySections {
  return !!category && Object.hasOwn(historySections,category);
}
export function publicURL(raw:string|null){
  if (!raw) return "";
  try {
    const url=new URL(raw);
    return url.protocol==="https:" && !url.username && !url.password ? url.href : "";
  } catch {return "";}
}
export function packageBenefits(value:string){
  const items=value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if(!items.length) throw Error("Enter at least one package benefit.");
  return items;
}

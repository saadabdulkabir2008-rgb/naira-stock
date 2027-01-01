import {it,expect} from "vitest";
import {isHistory,publicURL,packageBenefits} from "../../src/lib/academyHistory";
it("keeps ordinary notes separate and rejects unsafe file links",()=>{
 expect(isHistory("cohort1:certificate")).toBe(true);
 expect(isHistory("toString")).toBe(false);
 expect(publicURL("javascript:alert(1)")).toBe("");
 expect(publicURL("https://example.org/file.pdf")).toBe("https://example.org/file.pdf");
});
it("converts edited package benefits to ordered strings",()=>{
 expect(packageBenefits(" A \r\n\n B ")).toEqual(["A","B"]);
 expect(()=>packageBenefits("  ")).toThrow();
});

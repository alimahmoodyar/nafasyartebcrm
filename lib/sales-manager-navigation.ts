export const salesManagerProfileId='sales-manager';
export const salesEventTargets={
 directory:'sales-events:directory',
 visits:'sales-events:visits',
 materials:'sales-events:materials',
} as const;
export type SalesEventEntry=keyof typeof salesEventTargets;

export function salesEventEntry(target:string):SalesEventEntry|undefined{
 return (Object.keys(salesEventTargets) as SalesEventEntry[]).find(key=>salesEventTargets[key]===target);
}

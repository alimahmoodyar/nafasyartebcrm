export const categories={
 fuel:'سوخت', toll:'عوارض', parking:'پارکینگ', wash:'کارواش', travel:'هزینه سفر',
 other:'سایر هزینه‌ها', third:'بیمه شخص ثالث', body:'بیمه بدنه', inspection:'معاینه فنی',
 service:'سرویس و قطعات', resolve:'تعمیرات', fine:'خلافی'
};
export type Category=keyof typeof categories;
export type CostSource={id:string;category:Category;amount?:number;ref?:string;photo?:boolean;day:string;km?:number;description?:string};

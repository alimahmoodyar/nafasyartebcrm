const assert=require('node:assert/strict');
exports.servePhoto=(route,url)=>{
 const key=url.pathname==='/api/product-photos'?'productId':'materialId';
 if(url.searchParams.has('view'))return route.fulfill({json:{photos:url.searchParams.getAll(key).filter(id=>id!=='material:102').map(id=>({[key]:id,photoId:'photo-'+id}))}});
 const id=url.searchParams.get(key);
 assert.equal(url.searchParams.get(key==='productId'?'v':'id'),'photo-'+id);
 return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="100%" height="100%" fill="#edf4f7"/><rect x="108" y="58" width="264" height="240" rx="50" fill="#204866"/><circle cx="240" cy="176" r="80" fill="#9dbccb"/><circle cx="240" cy="176" r="54" fill="#267260"/></svg>'});
};
exports.zoom=async(page,name,id,escape=false)=>{
 const button=page.getByRole('button',{name:'بزرگ‌نمایی عکس '+name,exact:true}).first();
 await button.click();
 const dialog=page.getByRole('dialog',{name:'عکس '+name,exact:true});
 await dialog.waitFor();
 const img=dialog.getByRole('img');
 await img.evaluate(i=>i.decode());
 const url=new URL(await img.getAttribute('src'),'http://localhost');
 assert.equal(url.searchParams.get('materialId')||url.searchParams.get('productId'),id);
 assert(!url.searchParams.has('thumb'));
 if(escape)await page.keyboard.press('Escape');
 else await dialog.getByRole('button',{name:'بستن عکس'}).click();
 await dialog.waitFor({state:'hidden'});
};

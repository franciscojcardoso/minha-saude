import type {TextPage} from './suggestions';
import type {Worker} from 'tesseract.js';

/** Recognition is local; worker, core and Portuguese language files are served from this app. */
export async function extractDocument(file:Blob,mime:string,progress:(text:string)=>void):Promise<{pages:TextPage[];truncated:boolean}> {
 let ocr:Worker|undefined;
 const recognize=async(image:HTMLCanvasElement|string)=>{
   if(!ocr){const {createWorker}=await import('tesseract.js');const base=new URL(import.meta.env.BASE_URL,window.location.href);const root=new URL('ocr/',base);ocr=await createWorker('por',1,{workerPath:new URL('worker.min.js',root).href,corePath:new URL('core/',root).href,langPath:root.href,workerBlobURL:false,cacheMethod:'none',logger:({status,progress:part})=>progress(`OCR: ${status==='recognizing text'?'reconhecendo texto':'preparando recursos'} ${Math.round(part*100)}%`)});}
   const {data}=await ocr.recognize(image);return data.text;
 };
 try {
   if(mime!=='application/pdf') {
     const imageUrl=URL.createObjectURL(file);
     try{return {pages:[{page:1,text:await recognize(imageUrl)}],truncated:false}}finally{URL.revokeObjectURL(imageUrl)}
   }
   const pdf=await import('pdfjs-dist');const workerUrl=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
   pdf.GlobalWorkerOptions.workerSrc=workerUrl;
   const task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer())});
   try {
     const document=await task.promise,pages:TextPage[]=[],count=Math.min(document.numPages,10);
     for(let i=1;i<=count;i++) {
       progress(`Lendo página ${i} de ${count}…`);const page=await document.getPage(i);
       try {
         const content=await page.getTextContent();let text=content.items.map(item=>'str' in item ? item.str + (item.hasEOL?'\n':' ') : '').join('');
         if(text.replace(/\s/g,'').length<30) {
           const view=page.getViewport({scale:1.8}),factor=Math.min(1,Math.sqrt(16000000/(view.width*view.height)));
           const viewport=page.getViewport({scale:1.8*factor}),canvas=window.document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
           try {const context=canvas.getContext('2d');if(!context)throw new Error('Não foi possível preparar a página.');await page.render({canvas,canvasContext:context,viewport}).promise;text=await recognize(canvas)}finally{canvas.width=0;canvas.height=0}
         }
         pages.push({page:i,text});
       } finally {page.cleanup()}
     }
     return {pages,truncated:document.numPages>10};
   } finally {await task.destroy()}
 } finally {if(ocr)await ocr.terminate()}
}

import {copyFile,mkdir} from 'node:fs/promises';
const root='public/ocr';
await mkdir(`${root}/core`,{recursive:true});
await copyFile('node_modules/tesseract.js/dist/worker.min.js',`${root}/worker.min.js`);
await copyFile('node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz',`${root}/por.traineddata.gz`);
for(const name of ['tesseract-core-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js','tesseract-core-relaxedsimd-lstm.wasm.js']) await copyFile(`node_modules/tesseract.js-core/${name}`,`${root}/core/${name}`);

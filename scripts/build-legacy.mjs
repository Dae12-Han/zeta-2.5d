import path from 'node:path';
import {publishExtension,root} from './extension-output.mjs';
import {buildLegacy} from './legacy-files.mjs';

const args=process.argv.slice(2);
const destination=args.find(arg=>arg!=='--legacy-id')||path.join(root,'dist/legacy');
await publishExtension(destination,dir=>buildLegacy(dir,{preKey:args.includes('--legacy-id')}));

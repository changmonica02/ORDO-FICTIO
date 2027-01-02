// Compatibility entry point; implementation lives in the product natural core.
export * from '../../src/features/worldMap/natural/grid/grid.mjs';
import {bench} from '../../src/features/worldMap/natural/grid/grid.mjs';
if(typeof process!=="undefined"&&process.argv?.[1]&&import.meta.url===new URL("file://"+process.argv[1]).href)for(const f of [55,60,64])console.log(JSON.stringify(bench(f)));

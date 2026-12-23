// No incoming or test binary is authorized for production. A release must have
// passed the ST-LINK readback test and be tied to the exact product and board.
export type StationRelease={label?:string;adminOnly?:boolean;versionId:string,sha256:string,productId:string,deviceModel:string,board:string,protocol?:'HN-SWD-1'|'HN-SWD-2'};
import approved from './board-station-approved.json';
import lab from './board-station-lab.json';
export const stationProtocol='HN-SWD-2';
function labEntry({protocol,...entry}:Omit<StationRelease,'protocol'>&{protocol:string}):StationRelease{
 if(protocol!==stationProtocol)throw new Error('Unsupported lab firmware protocol');
 return {...entry,protocol};
}
export const labReleases:readonly StationRelease[]=lab.map(labEntry);
function productionEntry({protocol,...entry}:Omit<StationRelease,'protocol'>&{protocol?:string}):StationRelease{
 if(protocol!==undefined&&protocol!=='HN-SWD-1'&&protocol!==stationProtocol)throw new Error('Unsupported production firmware protocol');
 return {...entry,protocol};
}
export const testedReleases:readonly StationRelease[]=approved.map(productionEntry);
export {matchesBoard} from './board-match';
